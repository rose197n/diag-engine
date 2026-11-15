import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { CandidateBreak, CandidateBreakStatus } from "../domain/diagnosis/CandidateBreak.js";
import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type { MoveOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { ContainedElement, IntelligenceSection, MaterialLine, SectionIntelligenceResult, SectionElementType } from "./SectionIntelligence.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { tagPageDocument } from "./SectionTagger.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { generateRuleOneCAfterOneA, generateSequenceOperations } from "./OperationTable.js";

function element(id: string, type: ContainedElement["type"], quote = id): ContainedElement {
  return { id, type, quote };
}

function section(
  id: string,
  position: number,
  stageTags: StageCode[],
  elementTypes: SectionElementType[],
  elements: ContainedElement[] = [],
): IntelligenceSection {
  const explicitTypes = new Set(elements.map((item) => item.type));
  return {
    id,
    position,
    label: id,
    stage_tags: stageTags,
    element_type: elementTypes[0] ?? "outcome",
    elements_inside: [...elementTypes.filter((type) => !explicitTypes.has(type)).map((type) => element(`${id}:${type}`, type)), ...elements],
    material_line_ids: [],
    read_status: "read",
    mixed: new Set(elementTypes).size > 1,
  };
}

function intel(sections: IntelligenceSection[], materialLines: MaterialLine[] = []): SectionIntelligenceResult {
  const ordered = [...sections].sort((a, b) => a.position - b.position);
  const find = (predicate: (item: IntelligenceSection) => boolean) => ordered.find(predicate)?.id ?? null;
  return {
    sections: ordered,
    material_lines: materialLines,
    page_facts: {
      hero: ordered[0].id,
      first_commit: find((item) => item.elements_inside.some((child) => child.type === "commit_button")),
      first_price: find((item) => item.elements_inside.some((child) => child.type === "price")),
      first_solution: find((item) => item.position > 1 && (item.elements_inside.some((child) => child.type === "product" || child.type === "mechanism"))),
      last_recognition: [...ordered].reverse().find((item) => item.stage_tags.includes("R"))?.id ?? null,
      first_mechanism: find((item) => item.stage_tags.includes("M")),
      has_price: ordered.some((item) => item.elements_inside.some((child) => child.type === "price")),
    },
  };
}

function candidate(
  ruleId: RuleId,
  stage: CandidateBreak["stage"],
  position: number,
  status: CandidateBreakStatus = "confirmed",
  root = "Root break",
): CandidateBreak {
  return {
    rule_id: ruleId,
    name: `Rule ${ruleId}`,
    stage,
    quote: `Quote ${ruleId}`,
    position: `Section ${position} (${stage})`,
    they_think_now: "Existing thought",
    they_need_to_think: "Existing target thought",
    missing: "Existing missing element",
    priority: 8,
    root_or_caused_by: root,
    status,
  };
}

function baseSections(): IntelligenceSection[] {
  return [
    section("hero", 1, [], ["hero", "outcome"], [element("hero:button", "commit_button", "Book a call")]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("pain", 3, ["P"], ["outcome"]),
    section("cost", 4, ["C"], ["outcome"]),
    section("consequence", 5, ["Q"], ["outcome"]),
    section("mechanism", 6, ["M"], ["mechanism"]),
    section("proof", 7, ["F"], ["proof"]),
    section("result", 8, ["D"], ["price"], [element("result:price", "price", "Program $1,497")]),
    section("ask", 9, ["A"], ["commit_button"], [element("ask:button", "commit_button", "Book call")]),
  ];
}

function t2Input() {
  const sections = [
    section("hero", 1, [], ["hero", "outcome"], [element("hero:button", "commit_button", "Book a call")]),
    section("story", 2, [], ["positioning"]),
    section("product", 3, [], ["product"]),
    section("mechanism", 4, ["M"], ["mechanism"]),
    section("proof", 5, ["F"], ["proof"]),
    section("result", 6, ["D"], ["price"], [element("result:price", "price")]),
    section("ask", 7, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ];
  const breaks = [
    candidate("1A", "Recognition", 2),
    candidate("3A", "Cost", 3),
    candidate("4A", "Consequence", 3, "confirmed", "Caused by 3A (Rule 3A)"),
    candidate("8A", "Ask", 1, "confirmed", "Caused by 1A (Rule 1A)"),
  ];
  return { page: intel(sections), breaks };
}

const costLine: MaterialLine = {
  id: "faq:cost:0",
  type: "cost",
  quote: "Another month costs 12 hours.",
  source_section_id: "faq",
  position: 8,
  line_index: 0,
};
const laterCostLine: MaterialLine = {
  id: "faq:cost:1",
  type: "cost",
  quote: "A second month costs 8 hours.",
  source_section_id: "faq",
  position: 8,
  line_index: 1,
};

function pricedPageWithLateCost(): SectionIntelligenceResult {
  const sections = [
    section("hero", 1, ["R"], ["hero", "outcome"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("product", 3, [], ["product"]),
    section("mechanism", 4, ["M"], ["mechanism"]),
    section("proof", 5, ["F"], ["proof"]),
    section("price", 6, ["D"], ["price"], [element("price:amount", "price", "$497")]),
    section("ask", 7, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
    section("faq", 8, [], ["faq"]),
  ];
  return intel(sections, [costLine, laterCostLine]);
}

test("T2 generates traceable operations for 1A, 3A, 4A, and 8A", () => {
  const { page, breaks } = t2Input();
  const result = generateSequenceOperations(page, breaks);
  const ids = result.operations.flatMap((operation) => operation.rule_ids);

  assert.ok(ids.includes("1A"));
  assert.ok(ids.includes("3A"));
  assert.ok(ids.includes("4A"));
  assert.ok(ids.includes("8A"));
  const recognitionInsert = result.operations.find((operation) => operation.op === "INSERT" && operation.rule_ids.includes("1A"));
  assert.equal(recognitionInsert?.op, "INSERT");
  if (recognitionInsert?.op === "INSERT") {
    assert.deepEqual(recognitionInsert.block.stage_tags, ["R"]);
    assert.equal(recognitionInsert.block.source.kind, "needs_input");
    assert.equal(recognitionInsert.anchor.section_id, "hero");
  }
  assert.ok(result.operations.some((operation) => operation.op === "DEMOTE" && operation.rule_ids.includes("8A")));
  const heroDemotion = result.operations.find((operation) => operation.op === "DEMOTE" && operation.rule_ids.includes("8A"));
  if (heroDemotion?.op === "DEMOTE") assert.equal(heroDemotion.anchor.section_id, "block:3A:cost-consequence");
  assert.ok(result.operations.every((operation) => operation.rule_ids.length > 0));
});

test("T3 chooses 3B from the price boundary and extracts the earliest late cost line", () => {
  const page = pricedPageWithLateCost();
  const result = generateSequenceOperations(page, [candidate("3A", "Cost", 8)]);
  const extract = result.operations.find((operation) => operation.op === "EXTRACT");

  assert.equal(extract?.op, "EXTRACT");
  if (extract?.op === "EXTRACT") {
    assert.equal(extract.rule_ids[0], "3B");
    assert.equal(extract.material_line_id, costLine.id);
    assert.equal(extract.from_section_id, "faq");
    assert.equal(extract.anchor.section_id, "recognition");
    assert.deepEqual(extract.block.source, { kind: "material_lines", ids: [costLine.id] });
  }
});

test("3A selector overrides a reported 3B when there is no price and moves a dedicated cost section", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("cost", 3, ["C"], ["outcome"]),
    section("product", 4, [], ["product"]),
  ], [{ ...costLine, source_section_id: "cost", position: 3, id: "cost:cost:0" }]);
  const result = generateSequenceOperations(page, [candidate("3B", "Cost", 3)]);
  const move = result.operations.find((operation) => operation.op === "MOVE");

  assert.equal(move?.op, "MOVE");
  if (move?.op === "MOVE") {
    assert.equal(move.rule_ids[0], "3A");
    assert.equal(move.section_id, "cost");
    assert.equal(move.anchor.section_id, "recognition");
  }
  assert.equal(result.operations.some((operation) => operation.op === "EXTRACT"), false);
});

function costRepairPage(contents: string[]): PageDocument {
  const text = contents.join("\n");
  return {
    title: "Cost repair ordering regression",
    text,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full",
    wordCount: text.split(/\s+/).length,
    errors: [],
  };
}

test("3A repairs mixed Recognition/Cost before the solution through the full engine", () => {
  const page = costRepairPage([
    "You post. Nobody buys.",
    "Our platform filters messages.",
    "You are losing deals every month.",
  ]);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  const result = generateSequenceOperations(intelligence, [candidate("3A", "Cost", 2)]);
  const extract = result.operations.find((operation) => operation.op === "EXTRACT");
  assert.equal(extract?.op, "EXTRACT");
  if (extract?.op !== "EXTRACT") return;
  assert.deepEqual(extract.anchor, { name: "LAST_R", section_id: "section-1" });
  assert.equal(extract.placement, "after");
  assert.equal(extract.material_line_id, "section-3:cost:0");
  const applied = applySequenceOperations(intelligence, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), [
    "section-1", extract.block.id, "section-2", "section-3",
  ]);
  assert.equal(applied.nodes[1].quote, "You are losing deals every month.");

  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.deepEqual(output.changes.map((change) => change.id), [
    "3A:EXTRACT:section-3:cost:0:section-1:LAST_R",
  ]);
  assert.ok(output.changes[0].applied);
  assert.equal(output.changes[0].verification_status, "verified");
  assert.deepEqual(output.verification.findings, [{ rule_id: "3A", outcome: "resolved" }]);
  assert.equal(output.status, "ok");
  assert.ok(!output.breaks.some((item) => item.rule_id === "3B"));
});

test("current Cost between Recognition and solution does not require a 3A repair", () => {
  for (const recognition of [
    ["You post. Nobody buys."],
    ["You post. Nobody buys.", "You keep posting but nobody buys."],
  ]) {
    const page = costRepairPage([
      ...recognition,
      "Another month costs 12 hours.",
      "Our platform filters messages.",
    ]);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(!output.breaks.some((item) => item.rule_id === "3A"));
    assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A")));
    assert.ok(!output.verification.violations_remaining.includes("3A"));
  }
});

test("3A uses the latest R/P before the solution, excluding solution and later R tags", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("pain", 3, ["P"], ["outcome"]),
    section("solution", 4, ["R", "M"], ["mechanism"]),
    section("later-recognition", 5, ["R"], ["outcome"]),
    section("cost", 6, ["R", "C"], ["outcome"]),
  ], [{ ...costLine, id: "cost:cost:0", source_section_id: "cost", position: 6 }]);
  const result = generateSequenceOperations(page, [candidate("3A", "Cost", 4)]);
  const extract = result.operations.find((operation) => operation.op === "EXTRACT");
  assert.equal(extract?.op, "EXTRACT");
  if (extract?.op !== "EXTRACT") return;
  assert.deepEqual(extract.anchor, { name: "LAST_R", section_id: "pain" });
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), [
    "hero", "recognition", "pain", extract.block.id, "solution", "later-recognition", "cost",
  ]);
});

test("3A uses its detected solution boundary when earlier Recognition merely mentions a product", () => {
  const page = costRepairPage([
    "You post. Nobody buys.",
    "You keep using a platform that leaves you stuck.",
    "Our platform filters messages.",
    "You are losing deals every month.",
  ]);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.equal(intelligence.page_facts.first_solution, "section-2");
  assert.ok(intelligence.sections[1].stage_tags.includes("R"));
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const extract = output.changes.find((change) => change.op === "EXTRACT" && change.rule_ids.includes("3A"));
  assert.equal(extract?.id, "3A:EXTRACT:section-4:cost:0:section-2:LAST_R");
  assert.equal(extract?.verification_status, "verified");
  assert.ok(output.verification.findings.some((finding) => finding.rule_id === "3A" && finding.outcome === "resolved"));
});

test("3A retains dedicated Cost MOVE semantics with Recognition after the solution", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("solution", 3, ["M"], ["mechanism"]),
    section("later-recognition", 4, ["R"], ["outcome"]),
    section("cost", 5, ["C"], ["outcome"]),
  ], [{ ...costLine, id: "cost:cost:0", source_section_id: "cost", position: 5 }]);
  const result = generateSequenceOperations(page, [candidate("3A", "Cost", 3)]);
  assert.equal(result.operations.length, 1);
  const move = result.operations[0];
  assert.equal(move.op, "MOVE");
  if (move.op !== "MOVE") return;
  assert.equal(move.section_id, "cost");
  assert.deepEqual(move.anchor, { name: "LAST_R", section_id: "recognition" });
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), [
    "hero", "recognition", "cost", "solution", "later-recognition",
  ]);
});

test("3A keeps missing Cost INSERT/COLLECT before the solution instead of after later Recognition", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("solution", 3, ["M"], ["mechanism"]),
    section("later-recognition", 4, ["R"], ["outcome"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("3A", "Cost", 3)]);
  const insert = result.operations.find((operation) => operation.op === "INSERT");
  assert.equal(insert?.op, "INSERT");
  if (insert?.op !== "INSERT") return;
  assert.deepEqual(insert.anchor, { name: "LAST_R", section_id: "recognition" });
  assert.equal(insert.status, "needs_input");
  assert.deepEqual(insert.block.source, { kind: "needs_input" });
  assert.ok(result.collect.some((item) => item.item_key === "cost_line"));
});

test("4A inserts a Q block immediately after the C block and collects consequence material", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("cost", 2, ["C"], ["outcome"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("4A", "Consequence", 2)]);
  const insert = result.operations.find((operation) => operation.op === "INSERT");

  assert.equal(insert?.op, "INSERT");
  if (insert?.op === "INSERT") {
    assert.deepEqual(insert.block.stage_tags, ["Q"]);
    assert.equal(insert.anchor.section_id, "cost");
    assert.equal(insert.status, "needs_input");
  }
  assert.ok(result.collect.some((item) => item.rule_ids.includes("4A") && item.item_key === "consequence_material"));
});

test("an existing weak consequence stage is briefed instead of duplicated", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("cost", 2, ["C"], ["outcome"]),
    section("weak-consequence", 3, ["Q"], ["outcome"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("4A", "Consequence", 3)]);
  const insert = result.operations.find((operation) => operation.op === "INSERT");
  const brief = result.operations.find((operation) => operation.op === "BRIEF");

  assert.equal(insert, undefined);
  assert.equal(brief?.op, "BRIEF");
  if (brief?.op === "BRIEF") {
    assert.equal(brief.section_id, "weak-consequence");
    assert.equal(brief.note_key, "strengthen_q_stage");
  }
  assert.equal(result.collect.some((item) => item.item_key === "consequence_material"), true);
});

test("T4 emits a MOVE for proof before mechanism", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("proof", 2, ["F"], ["proof"]),
    section("mechanism", 3, ["M"], ["mechanism"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("6A", "Proof", 2)]);
  const move = result.operations.find((operation) => operation.op === "MOVE");

  assert.equal(move?.op, "MOVE");
  if (move?.op === "MOVE") {
    assert.equal(move.section_id, "proof");
    assert.equal(move.anchor.name, "MECH");
    assert.equal(move.anchor.section_id, "mechanism");
  }
});

test("T5 inserts a decision-rule block before the first path and collects the founder rule", () => {
  const path = section("tiers", 6, ["D"], ["price"], [element("tiers:path", "path", "Starter or Pro")]);
  const page = intel([...baseSections().slice(0, 6), path, ...baseSections().slice(8)]);
  const result = generateSequenceOperations(page, [candidate("8B", "Ask", 6)]);
  const insert = result.operations.find((operation) => operation.op === "INSERT");

  assert.equal(insert?.op, "INSERT");
  if (insert?.op === "INSERT") {
    assert.equal(insert.anchor.section_id, "tiers");
    assert.equal(insert.anchor.element_id, "tiers:path");
    assert.equal(insert.block.source.kind, "needs_input");
    assert.equal(insert.status, "needs_input");
  }
  assert.ok(result.collect.some((item) => item.item_key === "decision_rule_for_each_path"));
});

test("T6 generates separate 1C and 6A moves to their exact anchors", () => {
  const sections = [
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("story", 3, [], ["positioning"]),
    section("cost", 4, ["C"], ["outcome"]),
    section("proof", 5, ["F"], ["proof"]),
    section("mechanism", 6, ["M"], ["mechanism"]),
  ];
  const result = generateSequenceOperations(intel(sections), [
    candidate("1C", "Recognition", 3),
    candidate("6A", "Proof", 5),
  ]);
  const storyMove = result.operations.find((operation) => operation.op === "MOVE" && operation.rule_ids.includes("1C"));
  const proofMove = result.operations.find((operation) => operation.op === "MOVE" && operation.rule_ids.includes("6A"));

  assert.equal(storyMove?.op, "MOVE");
  assert.equal(proofMove?.op, "MOVE");
  if (storyMove?.op === "MOVE") assert.equal(storyMove.anchor.section_id, "cost");
  if (proofMove?.op === "MOVE") assert.equal(proofMove.anchor.section_id, "mechanism");
});

test("T7 isolates mixed-section moves by element and preserves both destinations", () => {
  const shared = section("story-proof", 3, ["F"], ["positioning", "proof"]);
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    shared,
    section("cost", 4, ["C"], ["outcome"]),
    section("mechanism", 5, ["M"], ["mechanism"]),
  ]);
  const result = generateSequenceOperations(page, [
    candidate("1C", "Recognition", 3),
    candidate("6A", "Proof", 3),
  ]);
  const moves = result.operations.filter((operation): operation is MoveOperation => operation.op === "MOVE" && operation.section_id === "story-proof");

  assert.equal(moves.length, 2);
  assert.deepEqual(new Set(moves.map((operation) => operation.anchor.section_id)), new Set(["cost", "mechanism"]));
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.nodes.map((node) => node.id), page.sections.map((item) => item.id));
  assert.deepEqual(applied.element_dispositions.map((item) => item.element_id).sort(), ["story-proof:positioning", "story-proof:proof"]);
  assert.deepEqual(applied.nodes.find((node) => node.id === "story-proof")?.elements_inside.map((item) => item.id), [
    "story-proof:positioning", "story-proof:proof",
  ]);
  assert.deepEqual(applied.issues, []);
});

test("3A resolves caused-by 4A with one combined needs-input block and preserves both COLLECT records", () => {
  const page = intel([section("hero", 1, ["R"], ["hero"])]);
  const result = generateSequenceOperations(page, [
    candidate("4A", "Consequence", 2, "confirmed", "Caused by 3A (Rule 3A)"),
    candidate("3A", "Cost", 2),
  ]);
  const inserts = result.operations.filter((operation) => operation.op === "INSERT");

  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].op, "INSERT");
  if (inserts[0].op === "INSERT") {
    assert.deepEqual(inserts[0].block.stage_tags, ["C", "Q"]);
    assert.equal(inserts[0].status, "needs_input");
    assert.deepEqual(new Set(inserts[0].rule_ids), new Set(["3A", "4A"]));
    assert.deepEqual(inserts[0].block.source, { kind: "needs_input" });
  }
  assert.deepEqual(new Set(result.collect.map((item) => item.rule_ids[0])), new Set(["3A", "4A"]));
  assert.equal(result.status, "ok");
});

test("1A resolves only the duplicate 8A hero-button demotion", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"], [element("hero:button", "commit_button")]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("early-ask", 3, ["C"], ["commit_button"], [element("early-ask:button", "commit_button")]),
    section("consequence", 4, ["Q"], ["outcome"]),
    section("ask", 5, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ]);
  const result = generateSequenceOperations(page, [
    candidate("1A", "Recognition", 2),
    candidate("8A", "Ask", 1, "confirmed", "Caused by 1A (Rule 1A)"),
  ]);
  const heroDemotions = result.operations.filter((operation) => operation.op === "DEMOTE" && operation.commit_button_id === "hero:button");

  assert.equal(heroDemotions.length, 1);
  assert.deepEqual(new Set(heroDemotions[0].rule_ids), new Set(["1A", "8A"]));
  assert.ok(result.operations.some((operation) => operation.op === "MOVE" && operation.element_id === "early-ask:button"));
});

test("5A mechanism move resolves the caused-by 6A proof move", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("cost", 3, ["C"], ["outcome"]),
    section("consequence", 4, ["Q"], ["outcome"]),
    section("proof", 5, ["F"], ["proof"]),
    section("mechanism", 6, ["M"], ["mechanism"]),
  ]);
  const result = generateSequenceOperations(page, [
    candidate("6A", "Proof", 5, "confirmed", "Caused by 5A (Rule 5A)"),
    candidate("5A", "Mechanism", 6),
  ]);
  const proofMove = result.operations.find((operation) => operation.op === "MOVE" && operation.section_id === "proof");
  const mechanismMove = result.operations.find((operation) => operation.op === "MOVE" && operation.section_id === "mechanism");

  assert.equal(proofMove, undefined);
  assert.equal(mechanismMove?.op, "MOVE");
  assert.ok(mechanismMove?.rule_ids.includes("6A"));
});

test("hero stays first while the 1A commit-button exception remains a DEMOTE", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"], [element("hero:button", "commit_button")]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("cost", 3, ["C"], ["outcome"]),
    section("consequence", 4, ["Q"], ["outcome"]),
    section("ask", 5, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ]);
  const result = generateSequenceOperations(page, [candidate("1A", "Recognition", 2)]);
  const transformed = applySequenceOperations(page, result.operations);

  assert.equal(transformed.nodes[0].id, "hero");
  assert.equal(result.operations.some((operation) => operation.op === "MOVE" && operation.section_id === "hero"), false);
  assert.ok(result.operations.some((operation) => operation.op === "DEMOTE" && operation.commit_button_id === "hero:button"));
});

test("T8 inserts a needs-input mechanism and COLLECTs the missing steps", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("cost", 3, ["C"], ["outcome"]),
    section("consequence", 4, ["Q"], ["outcome"]),
    section("proof", 5, ["F"], ["proof"]),
    section("ask", 6, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ]);
  const result = generateSequenceOperations(page, [candidate("5A", "Mechanism", 5), candidate("6A", "Proof", 5, "confirmed", "Caused by 5A (Rule 5A)")]);
  const insert = result.operations.find((operation) => operation.op === "INSERT" && operation.rule_ids.includes("5A"));

  assert.equal(insert?.op, "INSERT");
  if (insert?.op === "INSERT") {
    assert.deepEqual(insert.block.stage_tags, ["M"]);
    assert.equal(insert.block.source.kind, "needs_input");
    assert.equal(insert.status, "needs_input");
    assert.equal(insert.anchor.section_id, "consequence");
  }
  assert.ok(result.collect.some((item) => item.rule_ids.includes("5A") && item.item_key === "mechanism_steps"));
});

test("5A moves an existing mechanism after the Q block", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("cost", 3, ["C"], ["outcome"]),
    section("consequence", 4, ["Q"], ["outcome"]),
    section("proof", 5, ["F"], ["proof"]),
    section("mechanism", 6, ["M"], ["mechanism"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("5A", "Mechanism", 5)]);
  const move = result.operations.find((operation) => operation.op === "MOVE");

  assert.equal(move?.op, "MOVE");
  if (move?.op === "MOVE") {
    assert.equal(move.section_id, "mechanism");
    assert.equal(move.anchor.section_id, "consequence");
  }
});

test("5B attaches the complete pain material ID list after mechanism", () => {
  const pains: MaterialLine[] = [
    { id: "recognition:pain:0", type: "pain", quote: "You keep losing leads.", source_section_id: "recognition", position: 2, line_index: 0 },
    { id: "pain:pain:0", type: "pain", quote: "You refresh the dashboard at night.", source_section_id: "pain", position: 3, line_index: 0 },
  ];
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("pain", 3, ["P"], ["outcome"]),
    section("mechanism", 4, ["M"], ["mechanism"]),
  ], pains);
  const result = generateSequenceOperations(page, [candidate("5B", "Mechanism", 4)]);
  const attach = result.operations.find((operation) => operation.op === "ATTACH");

  assert.equal(attach?.op, "ATTACH");
  if (attach?.op === "ATTACH") {
    assert.equal(attach.anchor.section_id, "mechanism");
    assert.equal(attach.side, "after");
    assert.deepEqual(attach.source_material_line_ids, pains.map((line) => line.id));
  }
});

test("7B attaches a needs-input weighing block before price and collects the buyer figure", () => {
  const page = pricedPageWithLateCost();
  const result = generateSequenceOperations(page, [candidate("7B", "Result and price", 6)]);
  const attach = result.operations.find((operation) => operation.op === "ATTACH");

  assert.equal(attach?.op, "ATTACH");
  if (attach?.op === "ATTACH") {
    assert.equal(attach.anchor.section_id, "price");
    assert.equal(attach.anchor.element_id, "price:amount");
    assert.equal(attach.side, "before");
    assert.equal(attach.status, "needs_input");
  }
  assert.ok(result.collect.some((item) => item.item_key === "buyer_result_value"));
});

test("8A moves a non-hero commit button after ASK_GATE and includes Q when it exists", () => {
  const sections = [
    section("hero", 1, ["R"], ["hero"]),
    section("recognition", 2, ["R"], ["outcome"]),
    section("early-ask", 3, ["A"], ["commit_button"], [element("early-ask:button", "commit_button")]),
    section("cost", 4, ["C"], ["outcome"]),
    section("consequence", 5, ["Q"], ["outcome"]),
  ];
  const result = generateSequenceOperations(intel(sections), [candidate("8A", "Ask", 5)]);
  const move = result.operations.find((operation) => operation.op === "MOVE");

  assert.equal(move?.op, "MOVE");
  if (move?.op === "MOVE") {
    assert.equal(move.element_id, "early-ask:button");
    assert.equal(move.anchor.section_id, "consequence");
    assert.deepEqual(move.required_stages, ["C", "Q"]);
  }
});

test("the exact 12-section replay does not lend an infeasible Cost block to 8A", () => {
  const page: PageDocument = JSON.parse(readFileSync(new URL("./fixtures/xyzastrategies-apply-supplied-12.json", import.meta.url), "utf8"));
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.ok(intelligence.sections.filter((section) => section.position < 8)
    .every((section) => !section.stage_tags.includes("R") && !section.stage_tags.includes("P")));
  const result = generateSequenceOperations(intelligence, [candidate("3A", "Cost", 8), candidate("8A", "Ask", 1)]);
  assert.ok(result.issues.includes("3A has no LAST_R anchor."));
  assert.ok(result.issues.includes("8A has no ASK_GATE anchor."));
  assert.ok(!result.operations.some((operation) => "block" in operation && operation.block.id === "block:3A:cost"));
  assert.ok(!result.operations.some((operation) => operation.rule_ids.includes("8A")));

  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.equal(output.breaks.filter((item) => item.rule_id === "3A").length, 1);
  assert.ok(!output.changes.some((change) => change.rule_ids.includes("8A")));
  assert.ok(!output.review_reasons.some((reason) => reason.includes("Anchor block:3A:cost was not found")));
});

test("8A can use an existing C_BLOCK even without a feasible new Cost creator", () => {
  const page = intel([
    section("hero", 1, [], ["hero"]),
    section("ask", 2, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
    section("cost", 3, ["C"], ["outcome"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("8A", "Ask", 2)]);
  const move = result.operations.find((operation) => operation.op === "MOVE");
  assert.equal(move?.op, "MOVE");
  if (move?.op !== "MOVE") return;
  assert.deepEqual(move.anchor, { name: "ASK_GATE", section_id: "cost" });
  assert.deepEqual(result.issues, []);
  assert.ok(!result.operations.some((operation) => "block" in operation));
  assert.deepEqual(applySequenceOperations(page, result.operations).issues, []);
});

test("8A retains a valid forward reference to the later emitted Cost INSERT", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("ask", 2, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
    section("solution", 3, ["M"], ["mechanism"]),
  ]);
  const original = structuredClone(page);
  const result = generateSequenceOperations(page, [candidate("8A", "Ask", 2), candidate("3A", "Cost", 3)]);
  const creatorIndex = result.operations.findIndex((operation) => operation.op === "INSERT" && operation.rule_ids.includes("3A"));
  const consumerIndex = result.operations.findIndex((operation) => operation.op === "MOVE" && operation.rule_ids.includes("8A"));
  assert.ok(creatorIndex >= 0 && creatorIndex < consumerIndex);
  const creator = result.operations[creatorIndex];
  const consumer = result.operations[consumerIndex];
  assert.equal(creator.op, "INSERT");
  assert.equal(consumer.op, "MOVE");
  if (creator.op !== "INSERT" || consumer.op !== "MOVE") return;
  assert.equal(consumer.anchor.section_id, creator.block.id);
  assert.equal(creator.block.id, "block:3A:cost");
  assert.equal(result.operations.filter((operation) => operation.op === "INSERT").length, 1);
  assert.equal(result.collect.filter((operation) => operation.item_key === "cost_line").length, 1);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(page, original);
  assert.deepEqual(applySequenceOperations(page, result.operations).issues, []);
});

test("8A retains its missing-ASK_GATE behavior when no Cost creator is requested", () => {
  const page = intel([
    section("hero", 1, [], ["hero"]),
    section("ask", 2, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ]);
  const result = generateSequenceOperations(page, [candidate("8A", "Ask", 2)]);
  assert.deepEqual(result.operations, []);
  assert.deepEqual(result.issues, ["8A has no ASK_GATE anchor."]);
});

test("independent planned C and Q blocks remain usable without leaking preview operations", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("ask", 2, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
    section("solution", 3, ["M"], ["mechanism"]),
  ]);
  const result = generateSequenceOperations(page, [
    candidate("4A", "Consequence", 3), candidate("8A", "Ask", 2), candidate("3A", "Cost", 3),
  ]);
  const costIndex = result.operations.findIndex((operation) => operation.op === "INSERT" && operation.block.id === "block:3A:cost");
  const consequenceIndex = result.operations.findIndex((operation) => operation.op === "INSERT" && operation.block.id === "block:4A:consequence");
  const consumerIndex = result.operations.findIndex((operation) => operation.op === "MOVE" && operation.rule_ids.includes("8A"));
  assert.ok(costIndex >= 0 && costIndex < consequenceIndex && consequenceIndex < consumerIndex);
  const consumer = result.operations[consumerIndex];
  assert.equal(consumer.op, "MOVE");
  if (consumer.op !== "MOVE") return;
  assert.equal(consumer.anchor.section_id, "block:4A:consequence");
  assert.equal(result.operations.filter((operation) => operation.op === "INSERT").length, 2);
  assert.equal(result.collect.filter((operation) => operation.item_key === "cost_line").length, 1);
  assert.equal(result.collect.filter((operation) => operation.item_key === "consequence_material").length, 1);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(applySequenceOperations(page, result.operations).issues, []);
});

test("a selected 3B EXTRACT creator can also supply a prospective C_BLOCK", () => {
  const page = pricedPageWithLateCost();
  const result = generateSequenceOperations(page, [candidate("8A", "Ask", 7), candidate("3B", "Cost", 6)]);
  const creatorIndex = result.operations.findIndex((operation) => operation.op === "EXTRACT" && operation.rule_ids.includes("3B"));
  const consumerIndex = result.operations.findIndex((operation) => operation.op === "MOVE" && operation.rule_ids.includes("8A"));
  assert.ok(creatorIndex >= 0 && creatorIndex < consumerIndex);
  const creator = result.operations[creatorIndex];
  const consumer = result.operations[consumerIndex];
  assert.equal(creator.op, "EXTRACT");
  assert.equal(consumer.op, "MOVE");
  if (creator.op !== "EXTRACT" || consumer.op !== "MOVE") return;
  assert.equal(consumer.anchor.section_id, creator.block.id);
  assert.equal(creator.block.id, `block:3B:cost:${costLine.id}`);
  assert.equal(creator.material_line_id, costLine.id);
  assert.equal(result.operations.filter((operation) => operation.op === "EXTRACT").length, 1);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(applySequenceOperations(page, result.operations).issues, []);
});

test("8C attaches next-step information after the primary button and collects missing details", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("ask", 2, ["A"], ["commit_button"], [element("ask:button", "commit_button")]),
  ]);
  const result = generateSequenceOperations(page, [candidate("8C", "Ask", 2)]);
  const attach = result.operations.find((operation) => operation.op === "ATTACH");

  assert.equal(attach?.op, "ATTACH");
  if (attach?.op === "ATTACH") {
    assert.equal(attach.anchor.element_id, "ask:button");
    assert.equal(attach.side, "after");
    assert.equal(attach.status, "needs_input");
  }
  assert.ok(result.collect.some((item) => item.item_key === "after_click_time_result_cost"));
});

test("8D defers the exact form question after SUBMIT, and flags forms without a submit control", () => {
  const formSection = section("form", 3, ["A"], ["form"], [
    element("form:question", "form_question", "What does success look like?"),
    element("form:submit", "commit_button", "Submit"),
  ]);
  const page = intel([section("hero", 1, ["R"], ["hero"]), formSection]);
  const result = generateSequenceOperations(page, [candidate("8D", "Ask", 3)]);
  const defer = result.operations.find((operation) => operation.op === "DEFER");

  assert.equal(defer?.op, "DEFER");
  if (defer?.op === "DEFER") {
    assert.equal(defer.element_id, "form:question");
    assert.equal(defer.submit_anchor.element_id, "form:submit");
  }

  const noSubmit = intel([section("hero", 1, ["R"], ["hero"]), section("form", 2, ["A"], ["form"], [element("form:question", "form_question")])]);
  const blocked = generateSequenceOperations(noSubmit, [candidate("8D", "Ask", 2)]);
  assert.equal(blocked.operations.some((operation) => operation.op === "DEFER"), false);
  assert.ok(blocked.issues.some((issue) => issue.includes("no identifiable submit control")));
});

test("8E possible is a no-op; confirmed gate moves after a value sample or COLLECTs when absent", () => {
  const value: MaterialLine = { id: "sample:result:0", type: "result", quote: "A real page sample was generated.", source_section_id: "sample", position: 2, line_index: 0 };
  const sections = [
    section("hero", 1, ["R"], ["hero"]),
    section("sample", 2, ["F"], ["proof"]),
    section("gate", 3, ["A"], ["commit_button"], [element("gate:login", "commit_button", "Create account to see results")]),
  ];
  const page = intel(sections, [value]);
  assert.deepEqual(generateSequenceOperations(page, [candidate("8E", "Ask", 3, "possible")]).operations, []);
  const confirmed = generateSequenceOperations(page, [candidate("8E", "Ask", 3)]);
  const move = confirmed.operations.find((operation) => operation.op === "MOVE");
  assert.equal(move?.op, "MOVE");
  if (move?.op === "MOVE") {
    assert.equal(move.element_id, "gate:login");
    assert.equal(move.anchor.section_id, "sample");
  }

  const noSample = generateSequenceOperations(intel([sections[0], sections[2]]), [candidate("8E", "Ask", 2)]);
  assert.equal(noSample.operations.some((operation) => operation.op === "MOVE"), false);
  assert.ok(noSample.collect.some((item) => item.item_key === "real_value_sample"));
});

test("6D possible produces no operation", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"], [element("hero:count", "small_count", "8 members")]),
    section("mechanism", 2, ["M"], ["mechanism"]),
    section("proof", 3, ["F"], ["proof"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("6D", "Proof", 1, "possible")]);

  assert.deepEqual(result.operations, []);
  assert.deepEqual(result.possible_break_ids, ["6D"]);
});

test("6D confirmed extracts the exact small-count element after the first proof following MECH", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"], [element("hero:count", "small_count", "8 members")]),
    section("mechanism", 2, ["M"], ["mechanism"]),
    section("proof", 3, ["F"], ["proof"]),
    section("later-proof", 4, ["F"], ["proof"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("6D", "Proof", 1)]);
  const extract = result.operations.find((operation) => operation.op === "EXTRACT");

  assert.equal(extract?.op, "EXTRACT");
  if (extract?.op === "EXTRACT") {
    assert.equal(extract.source_type, "element");
    assert.equal(extract.source_element_id, "hero:count");
    assert.equal(extract.from_section_id, "hero");
    assert.deepEqual(extract.source_element_ids, ["hero:count"]);
    assert.equal(extract.anchor.section_id, "proof");
    assert.equal(extract.anchor.element_id, "proof:proof");
    assert.deepEqual(extract.block.stage_tags, ["F"]);
    assert.deepEqual(extract.block.source, { kind: "elements", ids: ["hero:count"] });

    const transformed = applySequenceOperations(page, [extract]);
    const extractedNode = transformed.nodes.find((node) => node.id === extract.block.id);
    assert.equal(extractedNode?.echo_source, true);
    assert.deepEqual(extractedNode?.source_element_ids, ["hero:count"]);
    assert.ok(transformed.nodes.find((node) => node.id === "hero")?.elements_inside.some((item) => item.id === "hero:count"));
  }
});

test("6D missing count creates a needs-input F block and a COLLECT dependency", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("mechanism", 2, ["M"], ["mechanism"]),
    section("proof", 3, ["F"], ["proof"]),
  ]);
  const result = generateSequenceOperations(page, [candidate("6D", "Proof", 1)]);
  const insert = result.operations.find((operation) => operation.op === "INSERT" && operation.rule_ids.includes("6D"));

  assert.equal(insert?.op, "INSERT");
  if (insert?.op === "INSERT") {
    assert.equal(insert.status, "needs_input");
    assert.deepEqual(insert.block.stage_tags, ["F"]);
    assert.equal(insert.anchor.section_id, "proof");
    assert.deepEqual(insert.block.source, { kind: "needs_input" });
  }
  assert.ok(result.collect.some((item) => item.rule_ids.includes("6D") && item.item_key === "small_count"));
});

test("6D operation generation is deterministic", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"], [element("hero:count", "small_count", "8 members")]),
    section("mechanism", 2, ["M"], ["mechanism"]),
    section("proof", 3, ["F"], ["proof"]),
  ]);
  const confirmed = [candidate("6D", "Proof", 1)];

  assert.deepEqual(generateSequenceOperations(page, confirmed), generateSequenceOperations(page, confirmed));
});

test("disabled 5C is dropped and never generates operations", () => {
  const result = generateSequenceOperations(intel(baseSections()), [candidate("5C", "Mechanism", 6)]);
  assert.deepEqual(result.operations, []);
  assert.deepEqual(result.disabled_dropped, ["5C"]);
});

test("T14 moves R after HERO, then only the newly exposed positioning violation after C", () => {
  const page = intel([
    section("hero", 1, ["R"], ["hero"]),
    section("story", 2, [], ["positioning"]),
    section("recognition", 3, ["R"], ["outcome"]),
    section("cost", 4, ["C"], ["outcome"]),
    section("mechanism", 5, ["M"], ["mechanism"]),
  ]);
  const rootOps = generateSequenceOperations(page, [candidate("1A", "Recognition", 2)]);
  const followup1C = generateRuleOneCAfterOneA(page, rootOps.operations);
  const transformed = applySequenceOperations(page, [...rootOps.operations, ...followup1C]);

  assert.ok(rootOps.operations.some((operation) => operation.op === "MOVE" && operation.rule_ids.includes("1A") && operation.section_id === "recognition"));
  assert.ok(followup1C.some((operation) => operation.op === "MOVE" && operation.rule_ids.includes("1C") && operation.section_id === "story"));
  assert.deepEqual(transformed.nodes.map((node) => node.id), ["hero", "recognition", "cost", "story", "mechanism"]);
});
