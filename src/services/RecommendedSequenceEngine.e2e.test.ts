import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { SequenceOperation, MoveOperation, DeferOperation, ExtractOperation, AttachOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { createTransformationState } from "../domain/diagnosis/SequenceOperation.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { tagPageDocument } from "./SectionTagger.js";
import { runRecommendedSequenceStateMachine } from "./RecommendedSequenceStateMachine.js";
import { generateSequenceOperations, type OperationTableResult } from "./OperationTable.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";
import {
  DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION,
  finalizeRecommendedSequenceArtifacts,
  runRecommendedSequenceEngine,
} from "./RecommendedSequenceEngine.js";
import type { SectionIntelligenceResult } from "./SectionIntelligence.js";
import type { TaggedSection } from "./SectionTagger.js";

function page(contents: string[], title = "Engine integration fixture"): PageDocument {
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

const cleanPage = page([
  "You post. You get views. Nobody buys.",
  "Another month costs 12 hours and $2,000 in lost revenue.",
  "The longer it continues, the worse it gets.",
  "We use a 3-step framework that maps the problem to the fix.",
  "One founder grew from $0 to $24k in 90 days.",
  "The program is $1,497 and one new client covers the price.",
  "Book a strategy call now.",
  "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
]);

const costAfterSolutionPage = page([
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

function candidate(ruleId: RuleId, stage: DecisionStage): CandidateBreak {
  return {
    rule_id: ruleId,
    name: `Rule ${ruleId}`,
    stage,
    quote: `Quote ${ruleId}`,
    position: "Section 2",
    they_think_now: "The visitor's current thought.",
    they_need_to_think: "The visitor's target thought.",
    missing: "Existing missing element",
    priority: 8,
    root_or_caused_by: "Root break",
    status: "confirmed",
  };
}

function artifactsFor(
  inputPage: PageDocument,
  breaks: CandidateBreak[],
  operations: SequenceOperation[],
): Parameters<typeof finalizeRecommendedSequenceArtifacts>[0] {
  const tagged_sections = tagPageDocument(inputPage);
  const section_intelligence = buildSectionIntelligence(inputPage, tagged_sections);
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
  return { page: inputPage, tagged_sections, section_intelligence, state_machine, breaks, operation_result };
}

function move(sectionId: string, anchorId: string, elementId?: string): MoveOperation {
  return {
    operation_id: `move:${sectionId}:${anchorId}:${elementId ?? "section"}`,
    op: "MOVE",
    rule_ids: ["1A"],
    source_section_ids: [sectionId],
    source_element_ids: elementId ? [elementId] : [],
    source_material_line_ids: [],
    required_stages: ["R"],
    reason_data: { required_stages: ["R"], missing_stages: ["R"], note_key: "move" },
    status: "ready",
    section_id: sectionId,
    ...(elementId ? { element_id: elementId } : {}),
    placement: "after",
    anchor: { section_id: anchorId },
  };
}

test("T1 clean page returns no breaks and no_change", () => {
  const output = runRecommendedSequenceEngine(cleanPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.deepEqual(output.breaks, []);
  assert.equal(output.status, "no_change");
  assert.deepEqual(output.changes, []);
  assert.deepEqual(output.recommended_sequence, []);
  assert.deepEqual(output.resulting_path, []);
});

test("T2 single confirmed 3A break is generated, applied, and verified", () => {
  const output = runRecommendedSequenceEngine(costAfterSolutionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const costBreak = output.breaks.find((item) => item.rule_id === "3A");
  const change = output.changes.find((item) => item.rule_ids.includes("3A"));

  assert.equal(costBreak?.status, "confirmed");
  assert.ok(change);
  assert.equal(change.accepted, true);
  assert.equal(change.applied, true);
  assert.equal(change.verification_status, "verified", JSON.stringify({ path: output.resulting_path, verification: output.verification, review: output.review_reasons }));
  assert.equal(output.status, "ok");
  assert.ok(output.resulting_path.findIndex((step) => step.stage.includes("C")) < output.resulting_path.findIndex((step) => step.stage.includes("M")));
});

test("T3 3A root and 4A dependent share one combined physical fix", () => {
  const inputPage = page([
    "You struggle to find buyers, but nobody buys.",
    "Our product platform automates your workflow.",
    "One founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
  ]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const root = output.breaks.find((item) => item.rule_id === "3A");
  const dependent = output.breaks.find((item) => item.rule_id === "4A");
  const combined = output.changes.filter((change) => change.op === "INSERT" && change.rule_ids.includes("3A") && change.rule_ids.includes("4A"));

  assert.ok(root);
  assert.ok(dependent, JSON.stringify({ breaks: output.breaks.map((item) => item.rule_id), tags: tagPageDocument(inputPage).map((tag) => tag.stage) }));
  assert.equal(output.root?.rule_id, "3A");
  assert.equal(combined.length, 1);
  assert.equal(output.changes.filter((change) => change.rule_ids.includes("4A") && change.op === "INSERT").length, 1);
  assert.deepEqual(combined[0].rule_ids, ["3A", "4A"]);
});

test("T4 multiple independent breaks remain represented in accepted changes", () => {
  const inputPage = page([
    "You post each week. Nobody buys.",
    "Our founder story explains why we built this approach.",
    "Another month costs 12 hours.",
    "The delay compounds and the pipeline dries.",
    "One founder grew from $0 to $24k in 90 days.",
    "We use a 3-step framework that maps the problem to the fix.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
  ]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const ids = new Set(output.changes.flatMap((change) => change.rule_ids));

  assert.ok(ids.has("1C"));
  assert.ok(ids.has("6A"));
  assert.ok(output.changes.every((change) => change.accepted && change.applied));
});

test("T5 possible J-break stays possible, has no operation, and requires review", () => {
  const inputPage = page([
    "You struggle to find buyers. Only 8 members.",
    "Another month costs 12 hours.",
    "If you wait, the pipeline keeps getting worse.",
    "We use a 3-step framework that maps the problem to the fix.",
    "A founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation.",
  ]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const possible = output.breaks.find((item) => item.rule_id === "6D");

  assert.equal(possible?.status, "possible", JSON.stringify({ breaks: output.breaks.map((item) => item.rule_id), tags: tagPageDocument(inputPage).map((tag) => tag.stage) }));
  assert.deepEqual(possible?.operation_ids, []);
  assert.equal(output.status, "needs_review");
  assert.equal(output.changes.some((change) => change.rule_ids.includes("6D")), false);
});

test("T6 disabled 5C is reported as dropped and emits no operation", () => {
  const inputPage = page([
    "You post each week and nobody buys.",
    "Another month costs 12 hours.",
    "Waiting compounds the cost.",
    "Our 3-step system explains how it works.",
    "Templates, dashboards, integrations, analytics, reports and workflow tools.",
    "A founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation.",
  ]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.ok(output.disabled_dropped.includes("5C"));
  assert.equal(output.changes.some((change) => change.rule_ids.includes("5C")), false);
  assert.equal(output.status, "needs_review");
});

test("T7 conflicting operations are preserved as proposals but withheld from execution", () => {
  const inputPage = page(["You post. Nobody buys.", "What is your goal? Submit the form."]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const formSection = intelligence.sections.find((section) => section.elements_inside.some((element) => element.type === "form_question")) ?? intelligence.sections[1];
  const questionId = formSection.elements_inside.find((element) => element.type === "form_question")?.id ?? `${formSection.id}:question`;
  const submitSection = intelligence.sections.find((section) => section.elements_inside.some((element) => element.type === "commit_button")) ?? intelligence.sections[1];
  const buttonId = submitSection.elements_inside.find((element) => element.type === "commit_button")?.id;
  assert.ok(buttonId);
  const flagged = candidate("8D", "Ask");
  const moveButton: MoveOperation = {
    ...move(formSection.id, submitSection.id, questionId), operation_id: "move-question", rule_ids: ["8D"],
  };
  const deferQuestion: DeferOperation = {
    operation_id: "defer-question", op: "DEFER", rule_ids: ["8D"], source_section_ids: [formSection.id],
    source_element_ids: [questionId], source_material_line_ids: [], required_stages: ["A"],
    reason_data: { required_stages: ["A"], missing_stages: [], note_key: "defer_question" }, status: "ready",
    source_section_id: formSection.id, element_id: questionId,
    submit_anchor: { name: "SUBMIT", section_id: submitSection.id, element_id: buttonId },
  };
  const result = finalizeRecommendedSequenceArtifacts(artifactsFor(inputPage, [flagged], [moveButton, deferQuestion]));

  assert.equal(result.status, "needs_review");
  assert.equal(result.changes.length, 2);
  assert.ok(result.changes.every((change) => !change.accepted && !change.applied && change.reason === ""));
  assert.deepEqual(result.resulting_path.map((step) => step.section_ids[0]), intelligence.sections.map((section) => section.id));
  assert.ok(result.review_reasons.some((reason) => reason.includes("Conflicting operations")));
});

test("T8 missing material is not substituted and is surfaced for review", () => {
  const inputPage = page(["You post each week and nobody buys.", "The program costs $1,497."]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const missingId = "section-2:cost:99";
  const extract: ExtractOperation = {
    operation_id: "extract-missing-cost", op: "EXTRACT", rule_ids: ["3B"], source_section_ids: ["section-2"],
    source_element_ids: [], source_material_line_ids: [missingId], required_stages: ["C"],
    reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost" }, status: "ready",
    source_type: "material_line", material_line_id: missingId, from_section_id: "section-2",
    block: { id: "missing-cost", label_key: "cost", stage_tags: ["C"], source: { kind: "material_lines", ids: [missingId] } },
    placement: "after", anchor: { section_id: "section-1" },
  };
  const result = finalizeRecommendedSequenceArtifacts(artifactsFor(inputPage, [candidate("3B", "Cost")], [extract]));

  assert.equal(result.status, "needs_review");
  assert.equal(result.changes[0].accepted, false);
  assert.equal(result.changes[0].applied, false);
  assert.deepEqual(result.changes[0].affected_material_line_ids, [missingId]);
  assert.equal(result.resulting_path.some((step) => step.section_ids.includes("missing-cost")), false);
});

test("T9 mixed section moves are safely isolated or withheld", () => {
  const inputPage = page(["You post. Nobody buys.", "Our story compared with other options. Proof of the method.", "Another month costs 12 hours."]);
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  const mixed = intelligence.sections[1];
  mixed.elements_inside = [
    { id: `${mixed.id}:positioning`, type: "positioning", quote: "Our story compared with other options." },
    { id: `${mixed.id}:proof`, type: "proof", quote: "Proof of the method." },
  ];
  mixed.element_type = "positioning";
  mixed.mixed = true;
  const operation = move(mixed.id, intelligence.sections[2].id);
  const result = finalizeRecommendedSequenceArtifacts(artifactsFor(inputPage, [candidate("1C", "Recognition")], [operation]));

  assert.equal(result.status, "needs_review");
  assert.equal(result.changes[0].accepted, false);
  assert.deepEqual(result.resulting_path.map((step) => step.section_ids[0]), intelligence.sections.map((section) => section.id));
  assert.ok(result.review_reasons.some((reason) => reason.includes("mixed section")));
});

test("T10 verification failure survives final output without a second repair pass", () => {
  const inputPage = page([
    "Unlike alternatives, our product provides a powerful framework.",
    "You post each week and nobody buys.",
    "Another month costs 12 hours.",
    "The longer it continues, the worse it gets.",
    "We use a 3-step framework that maps the problem to the fix.",
    "One founder grew from $0 to $24k in 90 days.",
    "The program is $1,497 and one new client covers the price.",
    "Book a strategy call now.",
    "After booking, you will receive a confirmation.",
  ]);
  const output = runRecommendedSequenceEngine(inputPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const verificationFailure = output.verification.findings.find((finding) => finding.rule_id === "1A" && finding.outcome === "still_present");

  assert.ok(verificationFailure);
  assert.equal(output.status, "needs_review");
  assert.ok(output.verification.violations_remaining.includes("1A"));
});

test("T11 duplicate operations become one applied change with merged rule trace", () => {
  const inputPage = page(["You post each week and nobody buys.", "Another month costs 12 hours."]);
  const line = { id: "section-1:pain:0", type: "pain" as const, quote: "You post each week and nobody buys.", source_section_id: "section-1", position: 1, line_index: 0 };
  const attach: AttachOperation = {
    operation_id: "attach-pain-1", op: "ATTACH", rule_ids: ["5B"], source_section_ids: ["section-1"],
    source_element_ids: [], source_material_line_ids: [line.id], required_stages: ["R", "P", "M"],
    reason_data: { required_stages: ["R", "P", "M"], missing_stages: [], note_key: "pain_map" }, status: "ready",
    block: { id: "pain-map-one", label_key: "pain_map", stage_tags: [], source: { kind: "material_lines", ids: [line.id] } },
    side: "after", anchor: { section_id: "section-2" },
  };
  const duplicate: AttachOperation = {
    ...attach, operation_id: "attach-pain-2", rule_ids: ["8C"],
    block: { ...attach.block, id: "pain-map-two" },
  };
  const tagged = tagPageDocument(inputPage);
  const intelligence = buildSectionIntelligence(inputPage, tagged);
  intelligence.material_lines.push(line);
  intelligence.sections[0].material_line_ids.push(line.id);
  const result = finalizeRecommendedSequenceArtifacts(artifactsFor(inputPage, [candidate("5B", "Mechanism"), candidate("8C", "Ask")], [attach, duplicate]));

  assert.equal(result.changes.length, 1, JSON.stringify(result.changes));
  assert.deepEqual(result.changes[0].rule_ids, ["5B", "8C"]);
  assert.equal(result.changes[0].applied, true);
  assert.equal(result.resulting_path.length, 3);
});

test("T12 identical pipeline runs produce structurally identical output", () => {
  const first = runRecommendedSequenceEngine(costAfterSolutionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  const second = runRecommendedSequenceEngine(costAfterSolutionPage, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);

  assert.deepEqual(first, second);
});

