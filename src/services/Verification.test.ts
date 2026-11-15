import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import { createTransformationState, type ExtractOperation, type MoveOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { CandidateBreak, CandidateBreakStatus } from "../domain/diagnosis/CandidateBreak.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { TaggedSection } from "./SectionTagger.js";
import type { IntelligenceSection, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { resolveRecommendedSequenceStatus, verifyRecommendedSequence } from "./Verification.js";
import { tagPageDocument } from "./SectionTagger.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { resolveRootCauses } from "./RootCauseResolver.js";
import { scoreAndRankPriorityBreaks } from "./PriorityScorer.js";
import { adaptDecisionBreak } from "../domain/diagnosis/CandidateBreak.js";
import { generateSequenceOperations } from "./OperationTable.js";
import type { VerificationInput } from "./Verification.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";

interface FixtureSection {
  stage: DecisionStage;
  stageCode: StageCode;
  content: string;
  elementType: IntelligenceSection["element_type"];
}

function makeFixture(contents: FixtureSection[]) {
  const tagged: TaggedSection[] = contents.map((item, index) => ({
    sectionIndex: index + 1,
    content: item.content,
    stage: item.stage,
    confidence: "high",
  }));
  const page: PageDocument = {
    title: "Verification fixture",
    text: contents.map((item) => item.content).join(" "),
    coverage: "full",
    wordCount: contents.reduce((total, item) => total + item.content.split(/\s+/).length, 0),
    errors: [],
    sections: contents.map((item, index) => ({ index: index + 1, content: item.content })),
  };
  const sections: IntelligenceSection[] = contents.map((item, index) => ({
    id: `section-${index + 1}`,
    position: index + 1,
    label: `section-${index + 1}`,
    stage_tags: [item.stageCode],
    element_type: item.elementType,
    elements_inside: [],
    material_line_ids: [],
    read_status: "read",
    mixed: false,
  }));
  const intelligence: SectionIntelligenceResult = {
    sections,
    material_lines: [],
    page_facts: {
      hero: sections[0].id,
      first_commit: null,
      first_price: null,
      first_solution: null,
      last_recognition: null,
      first_mechanism: sections.find((section) => section.stage_tags.includes("M"))?.id ?? null,
      has_price: false,
    },
  };
  return { page, tagged, intelligence };
}

function candidate(ruleId: RuleId, stage: DecisionStage, status: CandidateBreakStatus = "confirmed"): CandidateBreak {
  return {
    rule_id: ruleId,
    name: `Rule ${ruleId}`,
    stage,
    quote: `Quote ${ruleId}`,
    position: "Section 2",
    they_think_now: "Existing thought",
    they_need_to_think: "Existing target thought",
    missing: "Existing missing element",
    priority: 8,
    root_or_caused_by: "Root break",
    status,
  };
}

function moveProofAfterMechanism(): MoveOperation {
  return {
    operation_id: "move-proof-after-mechanism",
    op: "MOVE",
    rule_ids: ["6A"],
    source_section_ids: ["section-3"],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: ["R", "M"],
    reason_data: { required_stages: ["R", "M"], missing_stages: ["M"], note_key: "move_6A" },
    status: "ready",
    section_id: "section-3",
    placement: "after",
    anchor: { section_id: "section-4", name: "MECH" },
  };
}

const proofBeforeMechanism: FixtureSection[] = [
  { stage: "Recognition", stageCode: "R", content: "You post each week and nobody buys.", elementType: "outcome" },
  { stage: "Cost", stageCode: "C", content: "Another month costs 12 hours.", elementType: "outcome" },
  { stage: "Proof", stageCode: "F", content: "One founder grew from $0 to $24k in 90 days.", elementType: "proof" },
  { stage: "Mechanism", stageCode: "M", content: "We use a practical framework to solve this.", elementType: "mechanism" },
  { stage: "Consequence", stageCode: "Q", content: "If you wait, the pipeline dries.", elementType: "outcome" },
];

function verify(
  fixture: ReturnType<typeof makeFixture>,
  originalBreaks: CandidateBreak[],
  operations: MoveOperation[] = [],
  finalState = createTransformationState(fixture.intelligence.sections),
) {
  return verifyRecommendedSequence({
    original_page: fixture.page,
    original_tagged_sections: fixture.tagged,
    section_intelligence: fixture.intelligence,
    original_breaks: originalBreaks,
    final_state: finalState,
    operations,
  });
}

function recognitionInsertInput(): VerificationInput {
  const contents = ["Hello.", "Our system works, unlike alternatives."];
  const page: PageDocument = {
    title: "Inserted Recognition regression", text: contents.join("\n"),
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full", wordCount: contents.join(" ").split(/\s+/).length, errors: [],
  };
  const tagged = tagPageDocument(page);
  const intelligence = buildSectionIntelligence(page, tagged);
  const breaks = scoreAndRankPriorityBreaks(resolveRootCauses(findDecisionBreakCandidates(page, tagged, ["1A"])))
    .map((record) => adaptDecisionBreak(record));
  const result = generateSequenceOperations(intelligence, breaks);
  return {
    original_page: page, original_tagged_sections: tagged, section_intelligence: intelligence,
    original_breaks: breaks, operations: result.operations,
    final_state: applySequenceOperations(intelligence, result.operations),
  };
}

function currentCostVerificationInput(): VerificationInput {
  const contents = [
    "You post. Nobody buys.",
    "You are losing deals every month.",
    "Our platform filters messages.",
  ];
  const page: PageDocument = {
    title: "Primary classification regression",
    text: contents.join("\n"),
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full", wordCount: contents.join(" ").split(/\s+/).length, errors: [],
  };
  const tagged = tagPageDocument(page);
  const intelligence = buildSectionIntelligence(page, tagged);
  return {
    original_page: page, original_tagged_sections: tagged, section_intelligence: intelligence,
    original_breaks: [], operations: [], final_state: createTransformationState(intelligence.sections),
  };
}

test("unchanged current Cost retains its original primary classification without new verification findings", () => {
  const input = currentCostVerificationInput();
  const original = structuredClone(input);
  assert.equal(input.original_tagged_sections[1].stage, "Cost");
  assert.deepEqual(input.final_state.nodes[1].stage_tags, ["R", "C"]);
  assert.deepEqual(findDecisionBreakCandidates(input.original_page, input.original_tagged_sections), []);

  const result = verifyRecommendedSequence(input);
  assert.deepEqual(result.findings, []);
  assert.equal(result.status, "no_change");
  assert.deepEqual(input, original);

  const output = runRecommendedSequenceEngine(input.original_page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.deepEqual(output.breaks, []);
  assert.deepEqual(output.changes, []);
  assert.deepEqual(output.verification.findings, []);
  assert.equal(output.status, "no_change");
});

test("unchanged mixed Proof retains its canonical primary stage when R is the first supplied stage", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  fixture.tagged[2].content = "You post. Nobody buys. One founder grew from $0 to $24k in 90 days.";
  fixture.page.sections[2].content = fixture.tagged[2].content;
  fixture.page.text = fixture.page.sections.map((section) => section.content).join(" ");
  fixture.page.wordCount = fixture.page.text.split(/\s+/).length;
  fixture.intelligence.sections[2].stage_tags = ["R", "F"];
  assert.equal(fixture.tagged[2].stage, "Proof");
  assert.equal(tagPageDocument(fixture.page)[2].stage, "Proof");
  assert.ok(findDecisionBreakCandidates(fixture.page, fixture.tagged).some((item) => item.rule_id === "3A"));

  const result = verify(fixture, [candidate("3A", "Cost"), candidate("6A", "Proof")]);
  assert.deepEqual(result.findings, [
    { rule_id: "3A", outcome: "still_present" },
    { rule_id: "6A", outcome: "still_present" },
  ]);
});

test("an actually extracted Cost source does not retain its former primary stage after losing its Cost content", () => {
  const input = currentCostVerificationInput();
  const line = input.section_intelligence.material_lines.find((item) => item.type === "cost")!;
  const operation: ExtractOperation = {
    operation_id: "move-cost-content-after-solution",
    op: "EXTRACT", rule_ids: ["3A"], status: "ready",
    source_section_ids: [line.source_section_id], source_element_ids: [], source_material_line_ids: [line.id],
    required_stages: ["C"], reason_data: { required_stages: ["C"], missing_stages: [], note_key: "cost_block" },
    source_type: "material_line", material_line_id: line.id, from_section_id: line.source_section_id,
    block: { id: "extracted-cost", label_key: "cost_block", stage_tags: ["C"], source: { kind: "material_lines", ids: [line.id] } },
    placement: "after", anchor: { name: "FIRST_SOLUTION", section_id: "section-3" },
  };
  input.operations = [operation];
  input.final_state = applySequenceOperations(input.section_intelligence, input.operations);
  assert.deepEqual(input.final_state.issues, []);
  assert.deepEqual(input.final_state.nodes.map((node) => node.id), ["section-1", "section-2", "section-3", "extracted-cost"]);
  assert.equal(input.final_state.nodes[3].quote, line.quote);

  const result = verifyRecommendedSequence(input);
  assert.ok(result.findings.some((finding) => finding.rule_id === "3A" && finding.outcome === "newly_introduced"));
  assert.equal(result.status, "needs_review");
});

test("moving an unchanged mixed Proof section preserves its primary stage while verifying its new order", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  fixture.intelligence.sections[2].stage_tags = ["R", "F"];
  const operation = moveProofAfterMechanism();
  const state = applySequenceOperations(fixture.intelligence, [operation]);
  assert.deepEqual(state.issues, []);
  assert.deepEqual(state.nodes.map((node) => node.id), ["section-1", "section-2", "section-4", "section-3", "section-5"]);

  const result = verify(fixture, [candidate("6A", "Proof")], [operation], state);
  assert.deepEqual(result.findings, [{ rule_id: "6A", outcome: "resolved" }]);
  assert.equal(result.status, "ok");
});

test("an inserted R block supplies structural Recognition while its copy remains needs_input and COLLECT", () => {
  const input = recognitionInsertInput();
  const original = structuredClone(input);
  assert.equal(input.original_breaks[0].quote, "Our system works, unlike alternatives.");
  const block = input.final_state.nodes.find((node) => node.id === "block:1A:recognition");
  assert.deepEqual(block?.stage_tags, ["R"]);
  assert.equal(block?.needs_input, true);
  assert.equal(block?.quote, undefined);
  assert.ok(input.operations.some((operation) => operation.op === "COLLECT" && operation.rule_ids.includes("1A")));

  const result = verifyRecommendedSequence(input);
  assert.ok(result.findings.some((finding) => finding.rule_id === "1A" && finding.outcome === "resolved"));
  assert.ok(!result.findings.some((finding) => finding.rule_id === "1A" && finding.outcome === "still_present"));
  assert.ok(result.findings.some((finding) => finding.rule_id === "1C" && finding.outcome === "newly_introduced"));
  assert.deepEqual(input, original, "Verification must not fill copy or consume the COLLECT item");
});

test("an R INSERT after the comparison cannot resolve 1A", () => {
  const input = recognitionInsertInput();
  input.operations = input.operations.map((operation) => operation.op === "INSERT"
    ? { ...operation, anchor: { section_id: "section-2" } } : operation);
  input.final_state = applySequenceOperations(input.section_intelligence, input.operations);
  const result = verifyRecommendedSequence(input);
  assert.ok(result.findings.some((finding) => finding.rule_id === "1A" && finding.outcome === "still_present"));
});

test("an unsupported original R tag is not trusted as inserted Recognition", () => {
  const fixture = makeFixture([
    { stage: "Recognition", stageCode: "R", content: "Hello.", elementType: "hero" },
    { stage: "Recognition", stageCode: "R", content: "Email", elementType: "outcome" },
    { stage: "Mechanism", stageCode: "M", content: "Our system works, unlike alternatives.", elementType: "mechanism" },
  ]);
  const result = verify(fixture, [candidate("1A", "Recognition")]);
  assert.ok(result.findings.some((finding) => finding.rule_id === "1A" && finding.outcome === "still_present"));
});

test("verified rule is resolved after its transformation is applied", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  const originalBreak = candidate("6A", "Proof");
  const operation = moveProofAfterMechanism();
  const finalState = applySequenceOperations(fixture.intelligence, [operation]);
  const result = verify(fixture, [originalBreak], [operation], finalState);

  assert.deepEqual(result.findings, [{ rule_id: "6A", outcome: "resolved" }]);
  assert.equal(result.status, "ok");
});

test("verified rule still present after transformation is reported for review", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  const result = verify(fixture, [candidate("6A", "Proof")]);

  assert.deepEqual(result.findings, [{ rule_id: "6A", outcome: "still_present" }]);
  assert.equal(result.status, "needs_review");
});

test("brief-only rule is not re-run", () => {
  const fixture = makeFixture([
    { stage: "Recognition", stageCode: "R", content: "Most founders struggle to get noticed.", elementType: "outcome" },
    { stage: "Pain", stageCode: "P", content: "The workflow is frustrating.", elementType: "outcome" },
    { stage: "Consequence", stageCode: "Q", content: "If you wait, the pipeline dries.", elementType: "outcome" },
  ]);
  const result = verify(fixture, [candidate("1B", "Recognition")]);

  assert.equal(result.rechecked.includes("1B"), false);
  assert.equal(result.findings.some((finding) => finding.rule_id === "1B"), false);
  assert.equal(result.status, "no_change");
});

test("a detected rule that is not marked Verified cannot produce a verification finding", () => {
  const fixture = makeFixture([
    { stage: "Recognition", stageCode: "R", content: "Welcome to our studio.", elementType: "hero" },
    { stage: "Proof", stageCode: "F", content: "Only 8 members have joined.", elementType: "proof" },
  ]);
  const result = verify(fixture, [candidate("6D", "Proof")]);

  assert.equal(result.rechecked.includes("6D"), false);
  assert.equal(result.findings.some((finding) => finding.rule_id === "6D"), false);
});

test("newly introduced verified rule is detected", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  const result = verify(fixture, []);

  assert.ok(result.findings.some((finding) => finding.rule_id === "6A" && finding.outcome === "newly_introduced"));
  assert.equal(result.status, "needs_review");
});

test("verification evaluates the final transformed node order", () => {
  const fixture = makeFixture(proofBeforeMechanism);
  const operation = moveProofAfterMechanism();
  const finalState = applySequenceOperations(fixture.intelligence, [operation]);
  const result = verify(fixture, [candidate("6A", "Proof")], [operation], finalState);

  assert.deepEqual(finalState.nodes.map((node) => node.id), ["section-1", "section-2", "section-4", "section-3", "section-5"]);
  assert.deepEqual(result.findings, [{ rule_id: "6A", outcome: "resolved" }]);
});

test("multiple verified rules are checked independently", () => {
  const fixture = makeFixture([
    { stage: "Recognition", stageCode: "R", content: "Hello.", elementType: "hero" },
    { stage: "Proof", stageCode: "F", content: "Unlike alternatives, one founder grew from $0 to $24k in 90 days.", elementType: "proof" },
    { stage: "Mechanism", stageCode: "M", content: "Our practical framework maps each pain to a repair.", elementType: "mechanism" },
    { stage: "Recognition", stageCode: "R", content: "You post each week and nobody buys.", elementType: "product" },
    { stage: "Consequence", stageCode: "Q", content: "If you wait, the pipeline dries.", elementType: "outcome" },
  ]);
  const result = verify(fixture, [candidate("1A", "Recognition"), candidate("3A", "Cost"), candidate("6A", "Proof")]);

  assert.deepEqual(result.findings.map((finding) => finding.rule_id), ["1A", "3A", "6A"]);
  assert.ok(result.findings.every((finding) => finding.outcome === "still_present"));
});

test("status precedence is needs_review, then no_change, then ok", () => {
  assert.equal(resolveRecommendedSequenceStatus(["ok", "no_change"]), "no_change");
  assert.equal(resolveRecommendedSequenceStatus(["needs_review", "no_change", "ok"]), "needs_review");
  assert.equal(resolveRecommendedSequenceStatus(["ok"]), "ok");
});
