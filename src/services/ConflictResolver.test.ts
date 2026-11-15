import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type { AttachOperation, DemoteOperation, ExtractOperation, InsertOperation, MoveOperation, SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { IntelligenceSection, SectionElementType, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { resolveSequenceOperationConflicts } from "./ConflictResolver.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";

function section(id: string, position: number, stages: StageCode[], type: SectionElementType): IntelligenceSection {
  return {
    id,
    position,
    label: id,
    stage_tags: stages,
    element_type: type,
    elements_inside: [],
    material_line_ids: [],
    read_status: "read",
    mixed: false,
  };
}

function input(sections: IntelligenceSection[]): SectionIntelligenceResult {
  return {
    sections,
    material_lines: [],
    page_facts: {
      hero: "hero",
      first_commit: null,
      first_price: null,
      first_solution: null,
      last_recognition: null,
      first_mechanism: null,
      has_price: false,
    },
  };
}

function move(id: string, ruleId: RuleId, source: string, anchor: string): MoveOperation {
  return {
    operation_id: id,
    op: "MOVE",
    rule_ids: [ruleId],
    source_section_ids: [source],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: [],
    reason_data: { required_stages: [], missing_stages: [], note_key: id },
    status: "ready",
    section_id: source,
    placement: "after",
    anchor: { section_id: anchor },
  };
}

function insert(id: string, ruleId: RuleId, blockId: string, anchorId: string, stages: StageCode[]): InsertOperation {
  return {
    operation_id: id, op: "INSERT", rule_ids: [ruleId], status: "needs_input",
    source_section_ids: [], source_element_ids: [], source_material_line_ids: [],
    required_stages: stages, reason_data: { required_stages: stages, missing_stages: stages, note_key: id },
    block: { id: blockId, label_key: id, stage_tags: stages, source: { kind: "needs_input" } },
    placement: "after", anchor: { section_id: anchorId },
  };
}

function candidate(ruleId: RuleId, stage: CandidateBreak["stage"]): CandidateBreak {
  return {
    rule_id: ruleId, name: ruleId, stage, quote: ruleId, position: "Section 2",
    they_think_now: "Current thought", they_need_to_think: "Required thought", missing: "Missing stage",
    priority: 7, root_or_caused_by: "Root break", status: "confirmed",
  };
}

test("the exact E2E plan creates Cost before its dependent mechanism block", () => {
  const contents = [
    "You post. Nobody buys.",
    "Client result: Sam stopped losing deals.",
    "Our platform filters messages.",
  ];
  const page: PageDocument = {
    title: "Generated anchor dependency regression", text: contents.join("\n"),
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full", wordCount: contents.join(" ").split(/\s+/).length, errors: [],
  };
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.deepEqual(output.changes.map((change) => change.id), [
    "3A:INSERT:block:3A:cost:section-1:LAST_R",
    "5A:INSERT:block:5A:mechanism:block:3A:cost:C_BLOCK",
  ]);
  assert.ok(output.changes.every((change) => change.accepted && change.applied));
  assert.ok(!output.review_reasons.some((reason) => reason.includes("Anchor block:3A:cost was not found")));
  assert.deepEqual(output.verification.findings, [
    { rule_id: "3A", outcome: "still_present" },
    { rule_id: "5A", outcome: "still_present" },
    { rule_id: "6A", outcome: "still_present" },
  ]);
});

test("an already ordered generated-anchor dependency retains its operation and application order", () => {
  const page = input([section("hero", 1, ["R"], "hero")]);
  const operations = [
    insert("producer", "3A", "generated-cost", "hero", ["C"]),
    insert("consumer", "5A", "generated-method", "generated-cost", ["M"]),
  ];
  const result = resolveSequenceOperationConflicts(page, operations);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.operations, operations);
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), ["hero", "generated-cost", "generated-method"]);
});

test("independent operations retain break rank even when 5A precedes 3A", () => {
  const page = input([section("hero", 1, ["R"], "hero")]);
  const operations = [
    insert("independent-method", "5A", "method", "hero", ["M"]),
    insert("independent-cost", "3A", "cost", "hero", ["C"]),
  ];
  const result = resolveSequenceOperationConflicts(page, operations, [candidate("5A", "Mechanism"), candidate("3A", "Cost")]);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.operations, operations);
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), ["hero", "method", "cost"]);
});

test("multiple generated dependencies override stage rank using block references rather than rule IDs", () => {
  const page = input([section("hero", 1, ["R"], "hero")]);
  const operations = [
    insert("leaf", "7B", "gamma", "beta", ["C"]),
    insert("middle", "8C", "beta", "alpha", ["Q"]),
    insert("root", "4A", "alpha", "hero", ["M"]),
  ];
  const result = resolveSequenceOperationConflicts(page, operations);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.operations.map((operation) => operation.operation_id), ["root", "middle", "leaf"]);
  assert.deepEqual(result, resolveSequenceOperationConflicts(page, operations));
  const applied = applySequenceOperations(page, result.operations);
  assert.deepEqual(applied.issues, []);
  assert.deepEqual(applied.nodes.map((node) => node.id), ["hero", "alpha", "beta", "gamma"]);
});

test("EXTRACT and ATTACH block creators run before consumers of their generated anchors", () => {
  const source = section("source", 2, ["M"], "mechanism");
  source.elements_inside = [{ id: "source:step", type: "mechanism", quote: "First map requests." }];
  source.material_line_ids = ["source:step:0"];
  const page = input([section("hero", 1, ["R"], "hero"), source]);
  page.material_lines = [{ id: "source:step:0", type: "step", quote: "First map requests.", source_section_id: "source", position: 2, line_index: 0 }];
  const extract: ExtractOperation = {
    operation_id: "extracted-producer", op: "EXTRACT", rule_ids: ["5A"], status: "ready",
    source_section_ids: ["source"], source_element_ids: [], source_material_line_ids: ["source:step:0"],
    required_stages: ["M"], reason_data: { required_stages: ["M"], missing_stages: [], note_key: "mechanism" },
    source_type: "material_line", material_line_id: "source:step:0", from_section_id: "source",
    block: { id: "generated-anchor", label_key: "mechanism", stage_tags: ["M"], source: { kind: "material_lines", ids: ["source:step:0"] } },
    placement: "after", anchor: { section_id: "hero" },
  };
  const attach: AttachOperation = {
    operation_id: "attached-producer", op: "ATTACH", rule_ids: ["5A"], status: "ready",
    source_section_ids: ["source"], source_element_ids: ["source:step"], source_material_line_ids: [],
    required_stages: ["M"], reason_data: { required_stages: ["M"], missing_stages: [], note_key: "mechanism" },
    block: { id: "generated-anchor", label_key: "mechanism", stage_tags: ["M"], source: { kind: "elements", ids: ["source:step"] } },
    side: "after", anchor: { section_id: "hero" },
  };
  for (const producer of [extract, attach]) {
    const consumer = insert("dependent-cost", "3A", "dependent-block", "generated-anchor", ["C"]);
    const result = resolveSequenceOperationConflicts(page, [consumer, producer]);
    assert.equal(result.status, "ok");
    assert.deepEqual(result.operations.map((operation) => operation.operation_id), [producer.operation_id, "dependent-cost"]);
    const applied = applySequenceOperations(page, result.operations);
    assert.deepEqual(applied.issues, []);
    assert.deepEqual(applied.nodes.map((node) => node.id), ["hero", "generated-anchor", "dependent-block", "source"]);
  }
});

test("generated-anchor cycles retain the existing review behavior", () => {
  const page = input([section("hero", 1, ["R"], "hero")]);
  const operations = [
    insert("alpha", "3A", "alpha-block", "beta-block", ["C"]),
    insert("beta", "5A", "beta-block", "alpha-block", ["M"]),
  ];
  const result = resolveSequenceOperationConflicts(page, operations);
  assert.equal(result.status, "needs_review");
  assert.ok(result.review_reasons.some((reason) => reason.startsWith("Operation cycle detected:")));
  assert.deepEqual(result.operations, operations);
});

test("same-section moves keep the latest anchor and retain all rule traceability", () => {
  const page = input([
    section("hero", 1, ["R"], "hero"),
    section("first-anchor", 2, ["C"], "outcome"),
    section("second-anchor", 3, ["Q"], "outcome"),
    section("story", 4, [], "positioning"),
  ]);
  const result = resolveSequenceOperationConflicts(page, [
    move("first", "1C", "story", "first-anchor"),
    move("latest", "6A", "story", "second-anchor"),
  ]);

  assert.equal(result.status, "ok");
  assert.equal(result.operations.length, 1);
  assert.equal(result.operations[0].op, "MOVE");
  if (result.operations[0].op === "MOVE") {
    assert.equal(result.operations[0].anchor.section_id, "second-anchor");
    assert.deepEqual(result.operations[0].rule_ids, ["1C", "6A"]);
  }
  assert.deepEqual(result, resolveSequenceOperationConflicts(page, [
    move("first", "1C", "story", "first-anchor"),
    move("latest", "6A", "story", "second-anchor"),
  ]));
});

test("pinned sections cannot move, while the hero commit button may still be demoted", () => {
  const page = input([
    section("hero", 1, ["R"], "hero"),
    section("nav", 2, [], "nav"),
    section("footer", 3, [], "footer"),
    section("faq", 4, [], "faq"),
    section("ask", 5, ["A"], "commit_button"),
  ]);
  const demote: DemoteOperation = {
    operation_id: "hero-demote",
    op: "DEMOTE",
    rule_ids: ["8A"],
    source_section_ids: ["hero"],
    source_element_ids: ["hero:button"],
    source_material_line_ids: [],
    required_stages: ["C"],
    reason_data: { required_stages: ["C"], missing_stages: [], note_key: "hero_button" },
    status: "ready",
    source_section_id: "hero",
    commit_button_id: "hero:button",
    anchor: { section_id: "ask" },
  };
  const result = resolveSequenceOperationConflicts(page, [
    move("move-hero", "1A", "hero", "ask"),
    move("move-nav", "1C", "nav", "ask"),
    move("move-footer", "3A", "footer", "ask"),
    move("move-faq", "6A", "faq", "ask"),
    demote,
  ]);

  assert.equal(result.status, "ok");
  assert.equal(result.operations.some((operation) => operation.op === "MOVE"), false);
  assert.ok(result.operations.some((operation) => operation.op === "DEMOTE" && operation.commit_button_id === "hero:button"));
});

test("canonical stage order takes precedence over input operation order", () => {
  const page = input([
    section("hero", 1, ["R"], "hero"),
    section("proof", 2, ["F"], "proof"),
    section("cost", 3, ["C"], "outcome"),
  ]);
  const result = resolveSequenceOperationConflicts(page, [
    move("proof-move", "6A", "proof", "hero"),
    move("cost-move", "3A", "cost", "hero"),
  ]);

  assert.deepEqual(result.operations.map((operation) => operation.operation_id), ["cost-move", "proof-move"]);
});

test("an unisolatable mixed-section move is retained and flagged for review", () => {
  const mixed = section("mixed", 2, ["F"], "proof");
  mixed.mixed = true;
  mixed.elements_inside = [
    { id: "mixed:proof", type: "proof", quote: "Proof" },
    { id: "mixed:positioning", type: "positioning", quote: "Positioning" },
  ];
  const page = input([section("hero", 1, ["R"], "hero"), section("cost", 3, ["C"], "outcome"), mixed]);
  const result = resolveSequenceOperationConflicts(page, [move("move-mixed", "1C", "mixed", "cost")]);

  assert.equal(result.status, "needs_review");
  assert.match(result.review_reasons[0], /Mixed section mixed could not be isolated/);
  assert.equal(result.operations.length, 1);
  assert.equal(result.operations[0].op, "MOVE");
});

test("true move cycles require review and report the cycle", () => {
  const page = input([
    section("hero", 1, ["R"], "hero"),
    section("alpha", 2, ["C"], "outcome"),
    section("beta", 3, ["Q"], "outcome"),
  ]);
  const operations: SequenceOperation[] = [move("alpha-after-beta", "3A", "alpha", "beta"), move("beta-after-alpha", "4A", "beta", "alpha")];
  const result = resolveSequenceOperationConflicts(page, operations);

  assert.equal(result.status, "needs_review");
  assert.equal(result.review_reasons.length, 1);
  assert.match(result.review_reasons[0], /beta -> alpha -> beta/);
});
