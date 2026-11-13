import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type {
  AttachOperation,
  BriefOperation,
  CollectOperation,
  DeferOperation,
  DemoteOperation,
  ExtractOperation,
  InsertOperation,
  MoveOperation,
  SequenceOperation,
} from "../domain/diagnosis/SequenceOperation.js";
import type { CandidateBreak, CandidateBreakStatus } from "../domain/diagnosis/CandidateBreak.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { ContainedElement, IntelligenceSection, MaterialLine, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { runRecommendedSequenceStateMachine } from "./RecommendedSequenceStateMachine.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import type { TaggedSection } from "./SectionTagger.js";
import { buildRecommendedSequenceOutput, type RecommendedSequenceOutputInput } from "./RecommendedSequenceOutputBuilder.js";

interface FixtureSection {
  label: string;
  stage: DecisionStage;
  code: StageCode | null;
  type: IntelligenceSection["element_type"];
  content: string;
  elements?: ContainedElement[];
}

function makeInput(
  fixtureSections: FixtureSection[],
  operations: SequenceOperation[] = [],
  breaks: CandidateBreak[] = [],
  materialLines: MaterialLine[] = [],
  verificationOverrides: Partial<RecommendedSequenceOutputInput["verification"]> = {},
  operationStatus: "ok" | "needs_review" = "ok",
): RecommendedSequenceOutputInput {
  const tagged_sections: TaggedSection[] = fixtureSections.map((item, index) => ({
    sectionIndex: index + 1,
    content: item.content,
    stage: item.stage,
    confidence: "high",
  }));
  const page: PageDocument = {
    title: "Output fixture",
    text: fixtureSections.map((item) => item.content).join(" "),
    coverage: "full",
    wordCount: fixtureSections.reduce((total, item) => total + item.content.split(/\s+/).length, 0),
    errors: [],
    sections: fixtureSections.map((item, index) => ({ index: index + 1, content: item.content })),
  };
  const sections: IntelligenceSection[] = fixtureSections.map((item, index) => {
    const id = `section-${index + 1}`;
    const elements = [...(item.elements ?? [])];
    if (!elements.some((element) => element.type === item.type)) {
      elements.push({ id: `${id}:${item.type}`, type: item.type, quote: item.content });
    }
    return {
      id,
      position: index + 1,
      label: item.label,
      stage_tags: item.code ? [item.code] : [],
      element_type: item.type,
      elements_inside: elements,
      material_line_ids: materialLines.filter((line) => line.source_section_id === id).map((line) => line.id),
      read_status: "read",
      mixed: new Set(elements.map((element) => element.type).filter((type) => !["form_question", "path", "small_count"].includes(type))).size > 1,
    };
  });
  const section_intelligence: SectionIntelligenceResult = {
    sections,
    material_lines: materialLines,
    page_facts: {
      hero: sections[0].id,
      first_commit: sections.find((section) => section.elements_inside.some((element) => element.type === "commit_button"))?.id ?? null,
      first_price: sections.find((section) => section.elements_inside.some((element) => element.type === "price"))?.id ?? null,
      first_solution: sections.find((section) => section.position > 1 && ["product", "mechanism"].includes(section.element_type))?.id ?? null,
      last_recognition: [...sections].reverse().find((section) => section.stage_tags.includes("R"))?.id ?? null,
      first_mechanism: sections.find((section) => section.stage_tags.includes("M"))?.id ?? null,
      has_price: sections.some((section) => section.elements_inside.some((element) => element.type === "price")),
    },
  };
  const state_machine = runRecommendedSequenceStateMachine(section_intelligence);
  const operation_result = {
    operations,
    collect: operations.filter((operation): operation is CollectOperation => operation.op === "COLLECT"),
    possible_break_ids: breaks.filter((item) => item.status === "possible").map((item) => item.rule_id),
    disabled_dropped: [] as RuleId[],
    issues: [],
    status: operationStatus,
    review_reasons: operationStatus === "needs_review" ? ["review fixture"] : [],
    blocked_operation_ids: [],
  };
  const final_state = applySequenceOperations(section_intelligence, operations);
  return {
    page,
    tagged_sections,
    section_intelligence,
    state_machine,
    breaks,
    operation_result,
    final_state,
    verification: {
      status: "ok",
      rechecked: [],
      findings: [],
      review_reasons: [],
      ...verificationOverrides,
    },
  };
}

function candidate(
  ruleId: RuleId,
  stage: DecisionStage,
  values: Partial<CandidateBreak> = {},
): CandidateBreak {
  return {
    rule_id: ruleId,
    name: `Rule ${ruleId}`,
    stage,
    quote: `Quote ${ruleId}`,
    position: "Section 2",
    they_think_now: "The current thought.",
    they_need_to_think: "The target thought.",
    missing: "UNLOCKED FREE TEXT MUST NOT APPEAR",
    priority: 8,
    root_or_caused_by: "Root break",
    status: "confirmed" as CandidateBreakStatus,
    ...values,
  };
}

const sourceSections: FixtureSection[] = [
  { label: "Hero", stage: "Recognition", code: null, type: "hero", content: "Hero" },
  { label: "Mechanism", stage: "Mechanism", code: "M", type: "mechanism", content: "A method appears." },
  { label: "Recognition", stage: "Recognition", code: "R", type: "outcome", content: "You post each week." },
  { label: "Proof", stage: "Proof", code: "F", type: "proof", content: "Proof appears." },
];

function moveOperation(ruleIds: RuleId[] = ["5A"]): MoveOperation {
  return {
    operation_id: "move-mechanism",
    op: "MOVE",
    rule_ids: ruleIds,
    source_section_ids: ["section-2"],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: ["R", "C"],
    reason_data: { required_stages: ["R", "C"], missing_stages: ["R", "C"], note_key: "move_5A" },
    status: "ready",
    section_id: "section-2",
    placement: "after",
    anchor: { section_id: "section-3", name: "LAST_R" },
  };
}

function insertOperation(): InsertOperation {
  return {
    operation_id: "insert-cost",
    op: "INSERT",
    rule_ids: ["3A"],
    source_section_ids: [],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: ["C"],
    reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost_block" },
    status: "needs_input",
    block: { id: "block-cost", label_key: "cost_block", stage_tags: ["C"], source: { kind: "needs_input" } },
    placement: "after",
    anchor: { section_id: "section-1", name: "HERO" },
  };
}

function extractOperation(line: MaterialLine): ExtractOperation {
  return {
    operation_id: "extract-cost",
    op: "EXTRACT",
    rule_ids: ["3B"],
    source_section_ids: [line.source_section_id],
    source_element_ids: [],
    source_material_line_ids: [line.id],
    required_stages: ["C"],
    reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost_block" },
    status: "ready",
    source_type: "material_line",
    material_line_id: line.id,
    from_section_id: line.source_section_id,
    block: { id: "block-extracted-cost", label_key: "cost_block", stage_tags: ["C"], source: { kind: "material_lines", ids: [line.id] } },
    placement: "after",
    anchor: { section_id: "section-1", name: "HERO" },
  };
}

function exactReasonInput(operation: SequenceOperation, rule: CandidateBreak) {
  return makeInput(sourceSections, [operation], [rule]);
}

test("MOVE reason uses the exact locked template and never uses free-text missing", () => {
  const operation = moveOperation();
  const output = buildRecommendedSequenceOutput(exactReasonInput(operation, candidate("5A", "Mechanism")));

  assert.equal(output.changes[0].reason,
    "Mechanism sits at step 2. By then the visitor has not been given a description of their own situation and the cost of the problem. They think: ‘The current thought.’. Placed after Recognition, they arrive having been given a description of their own situation and the cost of the problem, so they can think: ‘The target thought.’.”");
  assert.equal(output.changes[0].reason.includes("UNLOCKED FREE TEXT"), false);
});

test("empty missing stages fall back to the 1A break stage using the locked MOVE template", () => {
  const sections: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You post." },
    { label: "Recognition", stage: "Recognition", code: "R", type: "outcome", content: "You keep posting but nobody buys." },
  ];
  const operation: MoveOperation = {
    ...moveOperation(["1A"]), required_stages: ["R"],
    anchor: { section_id: "section-1", name: "HERO" },
  };
  const input = makeInput(sections, [operation], [candidate("1A", "Recognition")]);
  assert.deepEqual(input.state_machine.sections[1].state_before, ["R"]);
  const output = buildRecommendedSequenceOutput(input);
  assert.equal(output.changes[0].reason,
    "Recognition sits at step 2. By then the visitor has not been given a description of their own situation. They think: ‘The current thought.’. Placed after Hero, they arrive having been given a description of their own situation, so they can think: ‘The target thought.’.”");
  assert.ok(!output.changes[0].reason.includes("UNLOCKED FREE TEXT"));
});

test("empty missing stages use the break's stage rather than the moved section's stage", () => {
  const sections: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You post." },
    { label: "Recognition", stage: "Recognition", code: "R", type: "outcome", content: "You keep posting but nobody buys." },
  ];
  const operation: MoveOperation = {
    ...moveOperation(["5A"]), required_stages: ["R"],
    anchor: { section_id: "section-1", name: "HERO" },
  };
  const output = buildRecommendedSequenceOutput(makeInput(sections, [operation], [candidate("5A", "Mechanism")]));
  assert.ok(output.changes[0].reason.includes("has not been given how it works."));
});

test("INSERT reason uses the exact locked template", () => {
  const operation = insertOperation();
  const output = buildRecommendedSequenceOutput(exactReasonInput(operation, candidate("3A", "Cost")));

  assert.equal(output.changes[0].reason,
    "Nothing before Mechanism gives the visitor a description of their own situation and the cost of the problem. This block supplies it. They think ‘The current thought.’ now and can think ‘The target thought.’.”");
});

test("EXTRACT reason uses the exact locked template", () => {
  const line: MaterialLine = {
    id: "section-4:cost:0", type: "cost", quote: "Another month costs 12 hours.", source_section_id: "section-4", position: 4, line_index: 0,
  };
  const operation = extractOperation(line);
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [operation], [candidate("3B", "Cost")], [line]));

  assert.equal(output.changes[0].reason,
    "Nothing before Mechanism gives the visitor a description of their own situation and the cost of the problem. This block supplies it. They think ‘The current thought.’ now and can think ‘The target thought.’.”");
});

test("ATTACH reason derives phrase, missing set, and position from stages", () => {
  const button = { id: "section-2:button", type: "commit_button" as const, quote: "Book a call" };
  const fixture: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You are here." },
    { label: "Early ask", stage: "Ask", code: "A", type: "commit_button", content: "Book a call", elements: [button] },
    { label: "Cost", stage: "Cost", code: "C", type: "outcome", content: "Another month costs 12 hours." },
    { label: "Consequence", stage: "Consequence", code: "Q", type: "outcome", content: "The delay compounds." },
  ];
  const operation: AttachOperation = {
    operation_id: "attach-next-step", op: "ATTACH", rule_ids: ["8C"], source_section_ids: ["section-2"],
    source_element_ids: [button.id], source_material_line_ids: [], required_stages: ["A"],
    reason_data: { required_stages: ["A"], missing_stages: [], note_key: "after_click" }, status: "needs_input",
    block: { id: "block-next-step", label_key: "what_happens_next", stage_tags: [], source: { kind: "needs_input" } },
    side: "next_to", anchor: { section_id: "section-2", element_id: button.id },
  };
  const output = buildRecommendedSequenceOutput(makeInput(fixture, [operation], [candidate("8C", "Ask")]));

  assert.equal(output.changes[0].reason,
    "Book a call at step 2 reaches a visitor who has not been given the cost of the problem and the consequence of waiting. Placed beside Early ask, it meets a visitor who has been given a description of their own situation, the cost of the problem and the consequence of waiting, so they can think: ‘The target thought.’.”");
});

test("ATTACH material reason uses its source quote and source step", () => {
  const cost: MaterialLine = {
    id: "section-1:pain:0", type: "pain", quote: "You refresh the page between client calls.", source_section_id: "section-1", position: 1, line_index: 0,
  };
  const operation: AttachOperation = {
    operation_id: "attach-pain-map", op: "ATTACH", rule_ids: ["5B"], source_section_ids: ["section-1"],
    source_element_ids: [], source_material_line_ids: [cost.id], required_stages: ["R", "P", "M"],
    reason_data: { required_stages: ["R", "P", "M"], missing_stages: [], note_key: "pain_to_step_map" }, status: "ready",
    block: { id: "pain-map", label_key: "pain_to_step_map", stage_tags: [], source: { kind: "material_lines", ids: [cost.id] } },
    side: "after", anchor: { section_id: "section-2", name: "MECH" },
  };
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [operation], [candidate("5B", "Mechanism")], [cost]));

  assert.ok(output.changes[0].reason.startsWith("You refresh the page between client calls. at step 1"));
});

test("DEFER reason uses SUBMIT and the exact after-position template", () => {
  const question = { id: "section-2:question", type: "form_question" as const, quote: "What is your goal?" };
  const submit = { id: "section-3:submit", type: "commit_button" as const, quote: "Submit" };
  const fixture: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You post each week." },
    { label: "Form", stage: "Ask", code: "A", type: "form", content: "What is your goal?", elements: [question] },
    { label: "Submit control", stage: "Ask", code: "A", type: "commit_button", content: "Submit", elements: [submit] },
  ];
  const operation: DeferOperation = {
    operation_id: "defer-question", op: "DEFER", rule_ids: ["8D"], source_section_ids: ["section-2"],
    source_element_ids: [question.id], source_material_line_ids: [], required_stages: ["A"],
    reason_data: { required_stages: ["A"], missing_stages: [], note_key: "defer_question" }, status: "ready",
    source_section_id: "section-2", element_id: question.id, submit_anchor: { name: "SUBMIT", section_id: "section-3", element_id: submit.id },
  };
  const output = buildRecommendedSequenceOutput(makeInput(fixture, [operation], [candidate("8D", "Ask")]));

  assert.equal(output.changes.length, 1, JSON.stringify(output.review_reasons));
  assert.equal(output.changes[0].reason,
    "What is your goal? at step 2 reaches a visitor who has not been given a clear next step. Placed after SUBMIT, it meets a visitor who has been given a clear next step, so they can think: ‘The target thought.’.”");
});

test("6D EXTRACT derives its missing set at the proof destination", () => {
  const count = { id: "section-1:count", type: "small_count" as const, quote: "8 members" };
  const fixture = [...sourceSections];
  fixture[0] = { ...fixture[0], elements: [count] };
  const operation: ExtractOperation = {
    operation_id: "extract-small-count", op: "EXTRACT", rule_ids: ["6D"], source_section_ids: ["section-1"],
    source_element_ids: [count.id], source_material_line_ids: [], required_stages: ["R", "M", "F"],
    reason_data: { required_stages: ["R", "M", "F"], missing_stages: ["R", "M", "F"], note_key: "small_count" }, status: "ready",
    source_type: "element", source_element_id: count.id, from_section_id: "section-1",
    block: { id: "block-count", label_key: "small_count", stage_tags: ["F"], source: { kind: "elements", ids: [count.id] } },
    placement: "after", anchor: { section_id: "section-4", element_id: "section-4:proof" },
  };
  const output = buildRecommendedSequenceOutput(makeInput(fixture, [operation], [candidate("6D", "Proof")]));

  assert.equal(output.changes.length, 1, JSON.stringify(output.review_reasons));
  assert.ok(output.changes[0].reason.startsWith("Nothing before Proof gives the visitor proof it worked for someone like them."));
});

test("DEMOTE reason uses the exact link-position template", () => {
  const button = { id: "section-1:button", type: "commit_button" as const, quote: "Book a call" };
  const fixture: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You post each week.", elements: [button] },
    ...sourceSections.slice(1),
    { label: "Consequence", stage: "Consequence", code: "Q", type: "outcome", content: "Waiting compounds the cost." },
  ];
  const operation: DemoteOperation = {
    operation_id: "demote-button", op: "DEMOTE", rule_ids: ["8A"], source_section_ids: ["section-1"],
    source_element_ids: [button.id], source_material_line_ids: [], required_stages: ["R", "C", "Q"],
    reason_data: { required_stages: ["R", "C", "Q"], missing_stages: ["C", "Q"], note_key: "hero_button" }, status: "ready",
    source_section_id: "section-1", commit_button_id: button.id, anchor: { section_id: "section-4" },
  };
  const output = buildRecommendedSequenceOutput(makeInput(fixture, [operation], [candidate("8A", "Ask")]));

  assert.equal(output.changes[0].reason,
    "Book a call at step 1 reaches a visitor who has not been given a description of their own situation, the cost of the problem and the consequence of waiting. Placed as a link to Proof, it meets a visitor who has been given a description of their own situation, the cost of the problem and the consequence of waiting, so they can think: ‘The target thought.’.”");
});

test("empty target thoughts use the locked default for the break stage", () => {
  const operation = moveOperation();
  const output = buildRecommendedSequenceOutput(exactReasonInput(operation, candidate("5A", "Mechanism", {
    they_think_now: "", they_need_to_think: "",
  })));

  assert.ok(output.changes[0].reason.includes("They think: ‘Now I see how this works.’."));
  assert.ok(output.changes[0].reason.endsWith("‘Now I see how this works.’.”"));
});

test("current_sequence and deterministic break ordering follow existing page and priority order", () => {
  const fixture = makeInput(sourceSections, [], [
    candidate("3A", "Cost", { priority: 7 }),
    candidate("5A", "Mechanism", { priority: 9 }),
    candidate("1A", "Recognition", { priority: 9 }),
  ]);
  const output = buildRecommendedSequenceOutput(fixture);

  assert.deepEqual(output.current_sequence.map((entry) => entry.section_id), ["section-1", "section-2", "section-3", "section-4"]);
  assert.deepEqual(output.breaks.map((entry) => entry.rule_id), ["1A", "5A", "3A"]);
  assert.deepEqual(buildRecommendedSequenceOutput(fixture), output);
});

test("recommended_sequence and changes retain deterministic operation order", () => {
  const first = moveOperation(["5A"]);
  const second = { ...moveOperation(["1C"]), operation_id: "move-positioning", section_id: "section-4", source_section_ids: ["section-4"] };
  const collect: CollectOperation = {
    operation_id: "collect-material", op: "COLLECT", rule_ids: ["3A"], source_section_ids: [], source_element_ids: [],
    source_material_line_ids: [], required_stages: ["C"], reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost" },
    status: "needs_input", item_id: "collect:3A:cost", item_key: "cost_line",
  };
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [first, collect, second], [candidate("5A", "Mechanism")]));

  assert.deepEqual(output.changes.map((change) => change.id), ["move-mechanism", "move-positioning"]);
  assert.deepEqual(output.recommended_sequence.map((step) => [step.order, step.action]), [[1, "MOVE"], [2, "MOVE"]]);
});

test("status distinguishes no_change, ok, and needs_review using locked precedence", () => {
  const none = makeInput(sourceSections);
  assert.equal(buildRecommendedSequenceOutput(none).status, "no_change");

  const moved = makeInput(sourceSections, [moveOperation()], [candidate("5A", "Mechanism")]);
  assert.equal(buildRecommendedSequenceOutput(moved).status, "ok");

  const review = makeInput(sourceSections, [moveOperation()], [candidate("5A", "Mechanism")], [], {
    status: "needs_review", review_reasons: ["verification review"],
  }, "needs_review");
  assert.equal(buildRecommendedSequenceOutput(review).status, "needs_review");
});

test("no confirmed breaks preserve possible J-breaks and suppress paid reconstruction", () => {
  const possible = candidate("8E", "Ask", { status: "possible" });
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [], [possible]));

  assert.equal(output.status, "needs_review");
  assert.deepEqual(output.changes, []);
  assert.deepEqual(output.recommended_sequence, []);
  assert.deepEqual(output.resulting_path, []);
  assert.equal(output.breaks[0].rule_id, "8E");
  assert.equal(output.breaks[0].status, "possible");
});

test("same-section confirmed breaks remain separately traceable after duplicate move collapse", () => {
  const first: MoveOperation = { ...moveOperation(["1C"]), operation_id: "same-section-first" };
  const second: MoveOperation = { ...moveOperation(["5A"]), operation_id: "same-section-second" };
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [first, second], [
    candidate("1C", "Recognition"),
    candidate("5A", "Mechanism"),
  ]));

  assert.equal(output.breaks.length, 2);
  assert.deepEqual(output.current_sequence.find((entry) => entry.section_id === "section-2")?.break_ids, ["1C", "5A"]);
  assert.equal(output.changes.length, 1);
  assert.deepEqual(output.changes[0].rule_ids, ["1C", "5A"]);
  assert.ok(output.breaks.every((item) => item.operation_ids.length === 1));
});

test("incomplete Part 1 contract returns needs_review without reconstructing or repairing", () => {
  const fixture = makeInput(sourceSections, [moveOperation()], [candidate("5A", "Mechanism")]);
  const broken = fixture.section_intelligence.sections[1] as unknown as Record<string, unknown>;
  delete broken.label;
  const output = buildRecommendedSequenceOutput(fixture);

  assert.equal(output.status, "needs_review");
  assert.deepEqual(output.current_sequence, []);
  assert.deepEqual(output.changes, []);
  assert.deepEqual(output.recommended_sequence, []);
  assert.deepEqual(output.resulting_path, []);
  assert.ok(output.review_reasons.some((reason) => reason.includes("missing required Part 1 fields")));
});

test("verification failure preserves the applied change and finding without a second pass", () => {
  const operation = moveOperation();
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [operation], [candidate("5A", "Mechanism")], [], {
    status: "needs_review",
    rechecked: ["5A"],
    findings: [{ rule_id: "5A", outcome: "still_present" }],
    review_reasons: ["Verified rule 5A is still present."],
  }));

  assert.equal(output.status, "needs_review");
  assert.equal(output.changes.length, 1);
  assert.deepEqual(output.changes[0].verification, [{ rule_id: "5A", outcome: "still_present" }]);
  assert.deepEqual(output.verification.violations_remaining, ["5A"]);
});

test("conflicting operations remain visible and require review", () => {
  const button = { id: "section-2:button", type: "commit_button" as const, quote: "Book a call" };
  const fixture: FixtureSection[] = [
    { label: "Hero", stage: "Recognition", code: "R", type: "hero", content: "You post." },
    { label: "Ask", stage: "Ask", code: "A", type: "commit_button", content: "Book a call", elements: [button] },
    { label: "Cost", stage: "Cost", code: "C", type: "outcome", content: "Another month costs 12 hours." },
  ];
  const moveButton: MoveOperation = {
    ...moveOperation(["1A"]), operation_id: "move-button", section_id: "section-2", source_section_ids: ["section-2"],
    source_element_ids: [button.id], element_id: button.id,
  };
  const demoteButton: DemoteOperation = {
    operation_id: "demote-same-button", op: "DEMOTE", rule_ids: ["8A"], source_section_ids: ["section-2"],
    source_element_ids: [button.id], source_material_line_ids: [], required_stages: ["R", "C"],
    reason_data: { required_stages: ["R", "C"], missing_stages: ["R", "C"], note_key: "demote" }, status: "ready",
    source_section_id: "section-2", commit_button_id: button.id, anchor: { section_id: "section-3" },
  };
  const output = buildRecommendedSequenceOutput(makeInput(fixture, [moveButton, demoteButton], [
    candidate("1A", "Recognition"), candidate("8A", "Ask"),
  ]));

  assert.equal(output.status, "needs_review");
  assert.deepEqual(output.changes.map((change) => change.id), ["move-button", "demote-same-button"]);
  assert.ok(output.review_reasons.some((reason) => reason.includes("Conflicting operations for element:section-2:button")));
});

test("missing material remains traceable and marks output for review", () => {
  const missing: MaterialLine = {
    id: "section-4:cost:0", type: "cost", quote: "Unavailable source line.", source_section_id: "section-4", position: 4, line_index: 0,
  };
  const operation = extractOperation(missing);
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [operation], [candidate("3B", "Cost")]));

  assert.equal(output.status, "needs_review");
  assert.equal(output.changes.length, 1);
  assert.deepEqual(output.changes[0].affected_material_line_ids, [missing.id]);
  assert.ok(output.review_reasons.some((reason) => reason.includes(`missing material line ${missing.id}`)));
  assert.equal(output.changes[0].reason.includes(missing.quote), false);
});

test("multiple operations under one rule are traceable in changes and break output", () => {
  const first = moveOperation(["1C"]);
  const second: MoveOperation = { ...first, operation_id: "move-second", section_id: "section-4", source_section_ids: ["section-4"] };
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [first, second], [candidate("1C", "Recognition")]));

  assert.deepEqual(output.breaks[0].operation_ids, ["move-mechanism", "move-second"]);
  assert.deepEqual(output.changes.map((change) => change.rule_ids), [["1C"], ["1C"]]);
});

test("resulting_path reflects the final transformed node order", () => {
  const operation = moveOperation();
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [operation], [candidate("5A", "Mechanism")]));

  assert.deepEqual(output.resulting_path.map((step) => step.section_ids[0]), ["section-1", "section-3", "section-2", "section-4"]);
  assert.deepEqual(output.resulting_path[2].state_after, ["R", "M"]);
});

test("collect, verification findings, and briefs populate their designated Part 8 fields", () => {
  const collect: CollectOperation = {
    operation_id: "collect-cost", op: "COLLECT", rule_ids: ["3A"], source_section_ids: [], source_element_ids: [],
    source_material_line_ids: [], required_stages: ["C"], reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost_line" },
    status: "needs_input", item_id: "collect:3A:cost_line", item_key: "cost_line",
  };
  const brief: BriefOperation = {
    operation_id: "brief-mechanism", op: "BRIEF", rule_ids: ["5A"], source_section_ids: ["section-2"], source_element_ids: [],
    source_material_line_ids: [], required_stages: ["M"], reason_data: { required_stages: ["M"], missing_stages: [], note_key: "show_steps" },
    status: "ready", section_id: "section-2", note_key: "show_steps",
  };
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections, [collect, brief], [candidate("3A", "Cost")], [], {
    rechecked: ["3A", "5A"], findings: [{ rule_id: "3A", outcome: "still_present" }, { rule_id: "5A", outcome: "resolved" }],
  }));

  assert.deepEqual(output.collect, [{ id: "collect:3A:cost_line", rule_id: "3A", item: "cost_line" }]);
  assert.deepEqual(output.verification.violations_remaining, ["3A"]);
  assert.deepEqual(output.verification.findings, [
    { rule_id: "3A", outcome: "still_present" }, { rule_id: "5A", outcome: "resolved" },
  ]);
  assert.deepEqual(output.briefs, [{ rule_id: "5A", section_id: "section-2", note: "show_steps" }]);
});

test("output retains the Part 8 top-level contract shape", () => {
  const output = buildRecommendedSequenceOutput(makeInput(sourceSections));
  assert.deepEqual(Object.keys(output), [
    "engine_version", "config_version", "input_hash", "status", "current_sequence", "breaks", "root",
    "recommended_sequence", "changes", "resulting_path", "collect", "verification", "briefs", "review_reasons", "disabled_dropped",
  ]);
  assert.match(output.input_hash, /^sha256:[a-f0-9]{64}$/);
});

test("all output operation and status values remain typed to existing definitions", () => {
  const operation: SequenceOperation = insertOperation();
  const status: CandidateBreakStatus = candidate("3A", "Cost").status;
  assert.equal(operation.op, "INSERT");
  assert.equal(status, "confirmed");
});
