import assert from "node:assert/strict";
import test from "node:test";

import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import { adaptDecisionBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { MoveOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { createTransformationState } from "../domain/diagnosis/SequenceOperation.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { tagPageDocument } from "./SectionTagger.js";
import { runRecommendedSequenceStateMachine } from "./RecommendedSequenceStateMachine.js";
import { finalizeRecommendedSequenceArtifacts, runRecommendedSequenceEngine, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, RecommendedSequenceEngineExecutionError } from "./RecommendedSequenceEngine.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";
import { generateSequenceOperations, type OperationTableResult } from "./OperationTable.js";
import type { SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { RuleId } from "../config/rule-list.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { resolveRootCauses } from "./RootCauseResolver.js";
import { scoreAndRankPriorityBreaks } from "./PriorityScorer.js";

function makePage(contents: string[], title = "Production acceptance page"): PageDocument {
  const sections = contents.map((content, index) => ({ index: index + 1, content }));
  const text = contents.join(" ");
  return {
    title,
    text,
    sections,
    coverage: "full",
    wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
    errors: [],
  };
}

const validActionPage = makePage([
  "You post each week. Nobody buys.",
  "Our product provides an organized platform for your workflow.",
  "Another month costs 12 hours.",
  "If you wait, the pipeline keeps getting worse.",
  "We use a 3-step framework that maps the problem to the fix.",
  "One founder grew from $0 to $24k in 90 days.",
  "The program is $1,497 and one new client covers the price.",
  "Book a strategy call now.",
  "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
]);

const passingPage = makePage([
  "You post. You get views. Nobody buys.",
  "Another month costs 12 hours and $2,000 in lost revenue.",
  "The longer it continues, the worse it gets.",
  "We use a 3-step framework that maps the problem to the fix.",
  "One founder grew from $0 to $24k in 90 days.",
  "The program is $1,497 and one new client covers the price.",
  "Book a strategy call now.",
  "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
]);

test("a later Recognition section cannot reintroduce 3A after a valid cost boundary", () => {
  const inputPage = makePage([...passingPage.sections.map((section) => section.content), "You keep posting but nobody buys."]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(!output.breaks.some((candidate) => candidate.rule_id === "3A"));
  assert.ok(!output.verification.violations_remaining.includes("3A"));
  assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A")));
  assert.equal(output.status, "no_change");
});

const reportedUnrelatedLabels = [
  "Brad Goh / Trading Geek", "Versus Gravity", "16% → 42%", "Women's sales coach", "Shelley Young",
  "Creator", "Sam Zia", "ClientNicheBeforeAfter", "Calendar locked", "Continue", "Instagram handle",
  "Phone", "Email", "Last name", "Trusted by", "followers",
];

test("reported production labels and procedural contrast produce no 1A break or expanded MOVE", () => {
  const inputPage = makePage([
    "I install the organic engine behind founders doing $100k+ per month that turns content into calls.",
    ...reportedUnrelatedLabels,
    "I read every application before the call, so we spend it on your account instead of on introductions.",
  ]);
  const detected = findDecisionBreakCandidates(inputPage, tagPageDocument(inputPage));
  assert.ok(!detected.some((candidate) => candidate.rule_id === "1A"));
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(!output.breaks.some((candidate) => candidate.rule_id === "1A"));
  assert.ok(!output.changes.some((change) => change.rule_ids.includes("1A")));
});

test("genuine 1A without Recognition inserts R and uses its stage phrase instead of moving unrelated labels", () => {
  const inputPage = makePage([
    "A calendar full of qualified calls.",
    "Unlike alternatives, our system maps the bottleneck.",
    ...reportedUnrelatedLabels,
  ]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  assert.ok(intelligence.sections.every((section) => !section.stage_tags.includes("R")));
  assert.equal(intelligence.page_facts.last_recognition, null);

  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(output.breaks.some((candidate) => candidate.rule_id === "1A"));
  const changes = output.changes.filter((change) => change.rule_ids.includes("1A"));
  assert.deepEqual(changes.map((change) => change.op), ["INSERT"]);
  assert.ok(changes[0].reason.includes("gives the visitor a description of their own situation"));
  assert.ok(!changes[0].reason.includes("has not been given ."));
});

test("the minimal genuine 1A run retains its R INSERT and COLLECT without a false remaining 1A", () => {
  const inputPage = makePage(["Hello.", "Our system works, unlike alternatives."]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(output.breaks.some((candidate) => candidate.rule_id === "1A"));
  const insert = output.changes.find((change) => change.op === "INSERT" && change.rule_ids.includes("1A"));
  assert.ok(insert?.applied);
  assert.equal(insert.status, "needs_input");
  assert.ok(output.collect.some((item) => item.rule_id === "1A"));
  assert.ok(output.verification.findings.some((finding) => finding.rule_id === "1A" && finding.outcome === "resolved"));
  assert.ok(!output.verification.violations_remaining.includes("1A"));
});

test("1A expansion reuses genuine Recognition alone and leaves unrelated labels in place", () => {
  const inputPage = makePage([
    "A calendar full of qualified calls.",
    "Unlike alternatives, our system maps the bottleneck.",
    ...reportedUnrelatedLabels,
    "You post. Nobody buys.",
  ]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const recognitionId = intelligence.sections.at(-1)!.id;
  assert.deepEqual(intelligence.sections.filter((section) => section.stage_tags.includes("R")).map((section) => section.id), [recognitionId]);

  const detected = findDecisionBreakCandidates(inputPage, tagged);
  const selected = scoreAndRankPriorityBreaks(resolveRootCauses(detected)).slice(0, 4).map((record) => adaptDecisionBreak(record));
  const result = generateSequenceOperations(intelligence, selected);
  const moves = result.operations.filter((operation): operation is MoveOperation => operation.op === "MOVE" && operation.rule_ids.includes("1A"));
  assert.deepEqual(moves.map((operation) => operation.section_id), [recognitionId]);
  assert.ok(!result.operations.some((operation) => operation.op === "INSERT" && operation.rule_ids.includes("1A")));
});

test("production selection caps four only after all candidates contribute dependencies and priority", () => {
  const inputPage = makePage([
    "This is the problem. Only 8 members.",
    "Overthinking, procrastination, imposter syndrome.",
    "Our process uses a three-step framework.",
    "Book a strategy call now.",
  ]);
  const detected = findDecisionBreakCandidates(inputPage, tagPageDocument(inputPage));
  assert.ok(detected.length > 4);
  assert.ok(!detected.slice(0, 4).some((record) => record.rule_id === "3A"));

  const ranked = scoreAndRankPriorityBreaks(resolveRootCauses(detected));
  assert.equal(ranked[0].rule_id, "3A");
  assert.equal(ranked[0].priority_score, 8, "The unselected 4A dependent must still contribute to its root's score");
  assert.deepEqual(ranked.slice(0, 4).map((record) => record.rule_id), ["3A", "1B", "3B", "2A"]);

  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.equal(output.breaks.length, 4);
  assert.deepEqual(output.breaks.map((record) => record.rule_id), ranked.slice(0, 4).map((record) => record.rule_id));
  assert.equal(output.breaks.find((record) => record.rule_id === "3A")?.priority, 8);
  assert.ok(!output.breaks.some((record) => record.rule_id === "6D"));
  assert.ok(!output.review_reasons.some((reason) => reason.includes("maximum of 4")));
});

function candidate(ruleId: RuleId, stage: DecisionStage): CandidateBreak {
  return {
    rule_id: ruleId,
    name: `Rule ${ruleId}`,
    stage,
    quote: `Quote ${ruleId}`,
    position: "Section 2",
    they_think_now: "The current thought.",
    they_need_to_think: "The target thought.",
    missing: "Existing missing field",
    priority: 8,
    root_or_caused_by: "Root break",
    status: "confirmed",
  };
}

function move(sectionId: string, anchorId: string, ruleId: RuleId = "1A", id = `move:${sectionId}:${anchorId}`): MoveOperation {
  return {
    operation_id: id,
    op: "MOVE",
    rule_ids: [ruleId],
    source_section_ids: [sectionId],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: ["R"],
    reason_data: { required_stages: ["R"], missing_stages: ["R"], note_key: "move" },
    status: "ready",
    section_id: sectionId,
    placement: "after",
    anchor: { section_id: anchorId },
  };
}

function finalizeWithOperations(
  inputPage: PageDocument,
  breaks: CandidateBreak[],
  operations: SequenceOperation[],
  updateIntelligence?: (intelligence: ReturnType<typeof buildSectionIntelligence>) => void,
) {
  const tagged_sections = tagPageDocument(inputPage);
  const section_intelligence = buildSectionIntelligence(inputPage, tagged_sections);
  updateIntelligence?.(section_intelligence);
  const state_machine = runRecommendedSequenceStateMachine(section_intelligence);
  const hardened = hardenSequenceOperations(section_intelligence, operations);
  const operation_result: OperationTableResult = {
    operations: hardened.operations,
    collect: hardened.operations.filter((operation): operation is Extract<SequenceOperation, { op: "COLLECT" }> => operation.op === "COLLECT"),
    possible_break_ids: breaks.filter((item) => item.status === "possible").map((item) => item.rule_id),
    disabled_dropped: [],
    issues: [],
    status: hardened.review_reasons.length > 0 ? "needs_review" : "ok",
    review_reasons: hardened.review_reasons,
    blocked_operation_ids: hardened.blocked_operation_ids,
  };
  return finalizeRecommendedSequenceArtifacts({ page: inputPage, tagged_sections, section_intelligence, state_machine, breaks, operation_result });
}

test("A production entry executes the real PageDocument-to-Part-8 pipeline", () => {
  const output = runRecommendedSequenceEngine(validActionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.equal(output.status, "ok");
  assert.ok(output.breaks.length > 0);
  assert.ok(output.changes.length > 0);
  assert.ok(output.changes.every((change) => change.proposed && change.accepted && change.applied));
  assert.ok(output.resulting_path.length > 0);
  assert.equal(output.engine_version, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION.engine_version);
  assert.equal(output.config_version, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION.config_version);
});

test("B invalid input is rejected explicitly as needs_review", () => {
  const invalid = { ...validActionPage, sections: [] };
  const output = runRecommendedSequenceEngine(invalid, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.equal(output.status, "needs_review");
  assert.deepEqual(output.changes, []);
  assert.ok(output.review_reasons.some((reason) => reason.includes("hero section")));
});

test("C incomplete PageDocument input is not repaired or inferred", () => {
  const incomplete = { ...validActionPage, sections: [{ index: 1 }] } as unknown as PageDocument;
  const output = runRecommendedSequenceEngine(incomplete, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.equal(output.status, "needs_review");
  assert.deepEqual(output.resulting_path, []);
  assert.ok(output.review_reasons.some((reason) => reason.includes("content must be a string")));
});

test("D unexpected input-boundary exceptions propagate with phase context and cause", () => {
  const explosive = new Proxy(validActionPage, {
    get(target, property, receiver) {
      if (property === "text") throw new Error("unexpected page getter failure");
      return Reflect.get(target, property, receiver);
    },
  });

  assert.throws(
    () => runRecommendedSequenceEngine(explosive, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION),
    (error: unknown) => error instanceof RecommendedSequenceEngineExecutionError &&
      error.phase === "page_validation" && error.cause instanceof Error && error.cause.message === "unexpected page getter failure",
  );
});

test("E deterministic replay yields identical output including hash and IDs", () => {
  const first = runRecommendedSequenceEngine(validActionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const second = runRecommendedSequenceEngine(validActionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.deepEqual(first, second);
});

test("F engine and config versions remain aligned and mismatches are rejected", () => {
  const output = runRecommendedSequenceEngine(validActionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const invalidConfig = { ...DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, config_version: "v2" } as unknown as typeof DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION;
  const rejected = runRecommendedSequenceEngine(validActionPage, invalidConfig);

  assert.equal(output.engine_version, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION.engine_version);
  assert.equal(output.config_version, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION.config_version);
  assert.equal(rejected.status, "needs_review");
  assert.ok(rejected.review_reasons.some((reason) => reason.includes("config version")));
});

test("G blocked operations remain proposals and cannot alter the resulting path", () => {
  const inputPage = makePage(["You post. Nobody buys.", "A page with a concrete cost of 12 hours."]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const unsafe = move("section-2", "section-1", "3A");
  const output = finalizeWithOperations(inputPage, [candidate("3A", "Cost")], [unsafe], (sections) => {
    const mixed = sections.sections[1];
    mixed.elements_inside.push({ id: "section-2:unrelated", type: "positioning", quote: "Unrelated positioning evidence." });
    mixed.mixed = true;
  });

  assert.equal(output.status, "needs_review");
  assert.equal(output.changes[0].accepted, false);
  assert.equal(output.changes[0].applied, false);
  assert.deepEqual(output.resulting_path.map((step) => step.section_ids[0]), intelligence.sections.map((section) => section.id));
});

test("H partial execution is always review, never successful", () => {
  const inputPage = makePage(["You post. Nobody buys.", "Another month costs 12 hours.", "A product platform appears."]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const accepted = move("section-3", "section-1", "1A", "valid-move");
  const fails = move("section-2", "missing-anchor", "3A", "invalid-move");
  const output = finalizeWithOperations(inputPage, [candidate("1A", "Recognition"), candidate("3A", "Cost")], [accepted, fails]);

  assert.equal(output.changes.find((change) => change.id === "valid-move")?.applied, true);
  assert.equal(output.changes.find((change) => change.id === "invalid-move")?.applied, false);
  assert.equal(output.status, "needs_review");
  assert.equal(output.resulting_path.length, intelligence.sections.length);
});

test("I clean page remains no_change", () => {
  const output = runRecommendedSequenceEngine(passingPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.equal(output.status, "no_change");
  assert.deepEqual(output.changes, []);
  assert.deepEqual(output.recommended_sequence, []);
});

test("J possible J-break remains needs_review and verification failures remain review", () => {
  const possiblePage = makePage([
    "You struggle to find buyers. Only 8 members.",
    "Another month costs 12 hours.",
    "If you wait, the pipeline keeps getting worse.",
    "We use a 3-step framework that maps the problem to the fix.",
    "A founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation.",
  ]);
  const output = runRecommendedSequenceEngine(possiblePage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.equal(output.status, "needs_review");
  assert.ok(output.breaks.some((item) => item.rule_id === "6D" && item.status === "possible"));

  const verificationFailurePage = makePage([
    "You post each week and nobody buys.",
    "Our product provides an organized platform for your workflow.",
    "We use a 3-step framework that maps the problem to the fix.",
    "A founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation.",
  ]);
  const verifiedFailure = runRecommendedSequenceEngine(verificationFailurePage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(verifiedFailure.verification.violations_remaining.includes("3A"));
  assert.equal(verifiedFailure.status, "needs_review");
});
