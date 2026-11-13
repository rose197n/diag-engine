import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import { createTransformationState, type MoveOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { CandidateBreak, CandidateBreakStatus } from "../domain/diagnosis/CandidateBreak.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { TaggedSection } from "./SectionTagger.js";
import type { IntelligenceSection, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { resolveRecommendedSequenceStatus, verifyRecommendedSequence } from "./Verification.js";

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
    { stage: "Cost", stageCode: "C", content: "Another month costs 12 hours.", elementType: "outcome" },
    { stage: "Proof", stageCode: "F", content: "Unlike alternatives, one founder grew from $0 to $24k in 90 days.", elementType: "proof" },
    { stage: "Mechanism", stageCode: "M", content: "A practical framework explains how it works.", elementType: "mechanism" },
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
