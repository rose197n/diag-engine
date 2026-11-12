import assert from "node:assert/strict";
import test from "node:test";

import type {
  AttachOperation,
  BriefOperation,
  CollectOperation,
  DeferOperation,
  ExtractOperation,
  MoveOperation,
  SequenceOperation,
} from "../domain/diagnosis/SequenceOperation.js";
import type { ContainedElement, IntelligenceSection, MaterialLine, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";

function section(
  id: string,
  position: number,
  elements: ContainedElement[] = [],
  mixed = false,
): IntelligenceSection {
  return {
    id,
    position,
    label: id,
    stage_tags: position === 1 ? ["R"] : ["C"],
    element_type: position === 1 ? "hero" : "outcome",
    elements_inside: elements,
    material_line_ids: [],
    read_status: "read",
    mixed,
  };
}

function intelligence(sections: IntelligenceSection[], materialLines: MaterialLine[] = []): SectionIntelligenceResult {
  return {
    sections,
    material_lines: materialLines,
    page_facts: {
      hero: sections[0].id,
      first_commit: sections.find((item) => item.elements_inside.some((element) => element.type === "commit_button"))?.id ?? null,
      first_price: null,
      first_solution: null,
      last_recognition: null,
      first_mechanism: null,
      has_price: false,
    },
  };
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

function attach(line: MaterialLine, blockId: string): AttachOperation {
  return {
    operation_id: `attach:${blockId}`,
    op: "ATTACH",
    rule_ids: [blockId === "first" ? "5B" : "8C"],
    source_section_ids: [line.source_section_id],
    source_element_ids: [],
    source_material_line_ids: [line.id],
    required_stages: ["R", "M"],
    reason_data: { required_stages: ["R", "M"], missing_stages: [], note_key: "attach" },
    status: "ready",
    block: { id: blockId, label_key: "pain_map", stage_tags: [], source: { kind: "material_lines", ids: [line.id] } },
    side: "after",
    anchor: { section_id: "target" },
  };
}

const source = [
  section("hero", 1),
  section("source", 2, [
    { id: "source:proof", type: "proof", quote: "A verified proof quote." },
    { id: "source:positioning", type: "positioning", quote: "A positioning quote." },
  ], true),
  section("target", 3),
  section("submit", 4, [{ id: "submit:button", type: "commit_button", quote: "Submit" }]),
];

const line: MaterialLine = {
  id: "source:pain:0",
  type: "pain",
  quote: "You refresh the page between client calls.",
  source_section_id: "source",
  position: 2,
  line_index: 0,
};

test("identical physical operations execute once and combine rule IDs", () => {
  const page = intelligence([section("hero", 1), section("source", 2), section("target", 3)], [line]);
  const result = hardenSequenceOperations(page, [attach(line, "first"), attach(line, "second")]);

  assert.equal(result.operations.length, 1);
  assert.deepEqual(result.operations[0].rule_ids, ["5B", "8C"]);
  assert.deepEqual(result.blocked_operation_ids, []);
  assert.deepEqual(result.review_reasons, []);
  const state = applySequenceOperations(page, [attach(line, "first"), attach(line, "second")]);
  assert.equal(state.nodes.filter((node) => node.id === "first" || node.id === "second").length, 1);
});

test("deduplicated COLLECT and BRIEF records retain every associated rule", () => {
  const page = intelligence([section("hero", 1), section("source", 2), section("target", 3)], [line]);
  const collect: CollectOperation = {
    operation_id: "collect-first", op: "COLLECT", rule_ids: ["3A"], source_section_ids: [], source_element_ids: [],
    source_material_line_ids: [], required_stages: ["C"], reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost" },
    status: "needs_input", item_id: "collect-cost", item_key: "cost_line",
  };
  const duplicateCollect: CollectOperation = { ...collect, operation_id: "collect-second", rule_ids: ["4A"] };
  const brief: BriefOperation = {
    operation_id: "brief-first", op: "BRIEF", rule_ids: ["5A"], source_section_ids: ["source"], source_element_ids: [],
    source_material_line_ids: [], required_stages: ["M"], reason_data: { required_stages: ["M"], missing_stages: [], note_key: "steps" },
    status: "ready", section_id: "source", note_key: "steps",
  };
  const duplicateBrief: BriefOperation = { ...brief, operation_id: "brief-second", rule_ids: ["5B"] };
  const state = applySequenceOperations(page, [collect, duplicateCollect, brief, duplicateBrief]);

  assert.deepEqual(state.collect.map((item) => item.rule_id), ["3A", "4A"]);
  assert.deepEqual(state.briefs.map((item) => item.rule_id), ["5A", "5B"]);
});

test("same-element conflicting operations are preserved but none are executed", () => {
  const page = intelligence(source);
  const moveElement = move("source", "target", "source:proof");
  const deferElement: DeferOperation = {
    operation_id: "defer-proof",
    op: "DEFER",
    rule_ids: ["8D"],
    source_section_ids: ["source"],
    source_element_ids: ["source:proof"],
    source_material_line_ids: [],
    required_stages: ["A"],
    reason_data: { required_stages: ["A"], missing_stages: [], note_key: "defer" },
    status: "ready",
    source_section_id: "source",
    element_id: "source:proof",
    submit_anchor: { name: "SUBMIT", section_id: "submit", element_id: "submit:button" },
  };
  const operations: SequenceOperation[] = [moveElement, deferElement];
  const result = hardenSequenceOperations(page, operations);
  const state = applySequenceOperations(page, operations);

  assert.deepEqual(result.blocked_operation_ids, [moveElement.operation_id, deferElement.operation_id]);
  assert.equal(result.operations.length, 2);
  assert.equal(state.element_dispositions.length, 0);
  assert.equal(state.issues.some((issue) => issue.includes("Conflicting operations for element:source:proof")), true);
  assert.deepEqual(state.nodes[1].elements_inside.map((element) => element.id), ["source:proof", "source:positioning"]);
});

test("missing extract material is not substituted or emitted", () => {
  const page = intelligence([section("hero", 1), section("source", 2), section("target", 3)]);
  const extract: ExtractOperation = {
    operation_id: "extract-missing-line",
    op: "EXTRACT",
    rule_ids: ["3B"],
    source_section_ids: ["source"],
    source_element_ids: [],
    source_material_line_ids: ["source:cost:9"],
    required_stages: ["C"],
    reason_data: { required_stages: ["C"], missing_stages: ["C"], note_key: "cost" },
    status: "ready",
    source_type: "material_line",
    material_line_id: "source:cost:9",
    from_section_id: "source",
    block: { id: "missing-cost", label_key: "cost", stage_tags: ["C"], source: { kind: "material_lines", ids: ["source:cost:9"] } },
    placement: "after",
    anchor: { section_id: "target" },
  };
  const state = applySequenceOperations(page, [extract]);

  assert.equal(state.nodes.some((node) => node.id === "missing-cost"), false);
  assert.equal(state.nodes.some((node) => node.id === "source"), true);
  assert.ok(state.issues.some((issue) => issue.includes("missing material line source:cost:9")));
});

test("whole mixed-section moves are withheld and preserve every element", () => {
  const page = intelligence(source);
  const state = applySequenceOperations(page, [move("source", "target")]);

  assert.deepEqual(state.nodes.map((node) => node.id), ["hero", "source", "target", "submit"]);
  assert.deepEqual(state.nodes[1].elements_inside.map((element) => element.id), ["source:proof", "source:positioning"]);
  assert.ok(state.issues.some((issue) => issue.includes("cannot move mixed section source")));
});

test("impossible anchors are not forced and leave original evidence intact", () => {
  const page = intelligence([section("hero", 1), section("source", 2)]);
  const operation = { ...move("source", "missing-anchor"), section_id: "source" };
  const state = applySequenceOperations(page, [operation]);

  assert.deepEqual(state.nodes.map((node) => node.id), ["hero", "source"]);
  assert.ok(state.issues.some((issue) => issue.includes("Anchor missing-anchor was not found")));
});

test("invalid split partitions are withheld instead of dropping or inventing elements", () => {
  const page = intelligence(source);
  const operation = {
    operation_id: "split-incomplete",
    op: "SPLIT" as const,
    rule_ids: ["1A" as const],
    source_section_ids: ["source"],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: [],
    reason_data: { required_stages: [], missing_stages: [], note_key: "split" },
    status: "ready" as const,
    source_section_id: "source",
    parts: [{ part_id: "proof-only", label_key: "proof", element_ids: ["source:proof"], material_line_ids: [], element_type: "proof" as const, stage_tags: ["F" as const] }],
  };
  const state = applySequenceOperations(page, [operation]);

  assert.deepEqual(state.nodes.map((node) => node.id), ["hero", "source", "target", "submit"]);
  assert.ok(state.issues.some((issue) => issue.includes("cannot safely separate all content from source")));
});

test("hardening and review reasons are deterministic", () => {
  const page = intelligence(source);
  const operations = [move("source", "target"), move("source", "submit")];
  const first = hardenSequenceOperations(page, operations);
  const second = hardenSequenceOperations(page, operations);

  assert.deepEqual(first, second);
});
