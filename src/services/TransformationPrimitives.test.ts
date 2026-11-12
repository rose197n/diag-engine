import assert from "node:assert/strict";
import test from "node:test";

import type {
  AttachOperation,
  BriefOperation,
  CollectOperation,
  DeferOperation,
  DemoteOperation,
  ExtractOperation,
  InsertOperation,
  KeepOperation,
  MoveOperation,
  SplitOperation,
} from "../domain/diagnosis/SequenceOperation.js";
import { createTransformationState } from "../domain/diagnosis/SequenceOperation.js";
import type { IntelligenceSection, MaterialLine } from "./SectionIntelligence.js";
import { applySequenceOperation } from "./TransformationPrimitives.js";

function makeSection(id: string, position: number, elementIds: string[] = []): IntelligenceSection {
  return {
    id,
    position,
    label: id,
    stage_tags: position === 1 ? ["R"] : ["C"],
    element_type: position === 1 ? "hero" : "product",
    elements_inside: elementIds.map((elementId) => ({
      id: elementId,
      type: elementId.includes("button") ? "commit_button" : elementId.includes("question") ? "form_question" : "product",
      quote: `Exact ${elementId}`,
    })),
    material_line_ids: position === 2 ? ["section-b:cost:0"] : [],
    read_status: "read",
    mixed: elementIds.length > 1,
  };
}

const material: MaterialLine = {
  id: "section-b:cost:0",
  type: "cost",
  quote: "Another month costs 12 hours.",
  source_section_id: "section-b",
  position: 2,
  line_index: 0,
};

function base(operationId: string, ruleId: "1A" | "3A" | "8C", sourceSectionIds: string[], sourceLineIds: string[] = []) {
  return {
    operation_id: operationId,
    rule_ids: [ruleId],
    source_section_ids: sourceSectionIds,
    source_element_ids: [],
    source_material_line_ids: sourceLineIds,
    required_stages: [],
    reason_data: { required_stages: [], missing_stages: [], note_key: operationId },
    status: "ready" as const,
  };
}

test("KEEP preserves section order and original data", () => {
  const sections = [makeSection("section-a", 1), makeSection("section-b", 2)];
  const state = createTransformationState(sections);
  const operation: KeepOperation = { ...base("keep-a", "1A", ["section-a"]), op: "KEEP", section_id: "section-a" };
  const result = applySequenceOperation(state, operation, [material]);

  assert.deepEqual(result.nodes.map((node) => node.id), ["section-a", "section-b"]);
  assert.deepEqual(sections[0].elements_inside, []);
});

test("MOVE reorders only the referenced section", () => {
  const state = createTransformationState([makeSection("hero", 1), makeSection("story", 2), makeSection("cost", 3)]);
  const operation: MoveOperation = {
    ...base("move-story", "1A", ["story"]), op: "MOVE", section_id: "story", placement: "after",
    anchor: { name: "HERO", section_id: "hero" },
  };
  const result = applySequenceOperation(state, operation, []);

  assert.deepEqual(result.nodes.map((node) => node.id), ["hero", "story", "cost"]);
  assert.deepEqual(state.nodes.map((node) => node.id), ["hero", "story", "cost"]);
});

test("INSERT adds a needs-input block without inventing content", () => {
  const state = createTransformationState([makeSection("hero", 1)]);
  const operation: InsertOperation = {
    ...base("insert-cost", "3A", []), op: "INSERT", status: "needs_input",
    block: { id: "block-cost", label_key: "cost_block", stage_tags: ["C"], source: { kind: "needs_input" } },
    placement: "after", anchor: { name: "HERO", section_id: "hero" },
  };
  const result = applySequenceOperation(state, operation, []);
  const block = result.nodes[1];

  assert.equal(block.id, "block-cost");
  assert.equal(block.needs_input, true);
  assert.deepEqual(block.stage_tags, ["C"]);
  assert.equal(block.quote, undefined);
});

test("EXTRACT uses the material-line ID and keeps the original as an echo", () => {
  const state = createTransformationState([makeSection("hero", 1), makeSection("section-b", 2)]);
  const operation: ExtractOperation = {
    ...base("extract-cost", "3A", ["section-b"], [material.id]), op: "EXTRACT", source_type: "material_line",
    material_line_id: material.id, from_section_id: material.source_section_id,
    block: { id: "block-extracted-cost", label_key: "cost_block", stage_tags: ["C"], source: { kind: "material_lines", ids: [material.id] } },
    placement: "after", anchor: { name: "HERO", section_id: "hero" },
  };
  const result = applySequenceOperation(state, operation, [material]);

  assert.deepEqual(result.nodes.map((node) => node.id), ["hero", "block-extracted-cost", "section-b"]);
  assert.equal(result.nodes[1].quote, material.quote);
  assert.deepEqual(result.nodes[1].source_material_line_ids, [material.id]);
  assert.equal(result.nodes[1].echo_source, true);
  assert.ok(result.nodes.some((node) => node.id === "section-b"));
});

test("SPLIT preserves and traces every source element and material line", () => {
  const source = makeSection("mixed", 2, ["mixed:product", "mixed:button"]);
  source.material_line_ids = [material.id];
  const state = createTransformationState([makeSection("hero", 1), source]);
  const operation: SplitOperation = {
    ...base("split-mixed", "1A", ["mixed"], [material.id]), op: "SPLIT", source_section_id: "mixed",
    parts: [
      { part_id: "mixed:part:product", label_key: "product_part", element_ids: ["mixed:product"], material_line_ids: [], element_type: "product", stage_tags: [] },
      { part_id: "mixed:part:button", label_key: "button_part", element_ids: ["mixed:button"], material_line_ids: [material.id], element_type: "commit_button", stage_tags: ["A"] },
    ],
  };
  const result = applySequenceOperation(state, operation, [material]);

  assert.deepEqual(result.nodes.map((node) => node.id), ["hero", "mixed:part:product", "mixed:part:button"]);
  assert.ok(result.nodes.slice(1).every((node) => node.source_section_ids.includes("mixed")));
  assert.deepEqual(result.nodes.slice(1).flatMap((node) => node.elements_inside.map((element) => element.id)), ["mixed:product", "mixed:button"]);
  assert.deepEqual(result.nodes.slice(1).flatMap((node) => node.source_material_line_ids), [material.id]);
});

test("DEMOTE retains the button and records its anchor-link destination", () => {
  const state = createTransformationState([makeSection("hero", 1, ["hero:button"]), makeSection("ask", 2)]);
  const operation: DemoteOperation = {
    ...base("demote-button", "1A", ["hero"]), op: "DEMOTE", source_section_id: "hero", commit_button_id: "hero:button",
    anchor: { name: "ASK_GATE", section_id: "ask" },
  };
  const result = applySequenceOperation(state, operation, []);

  assert.ok(result.elements.some((element) => element.id === "hero:button"));
  assert.deepEqual(result.element_dispositions[0], {
    element_id: "hero:button", source_section_id: "hero", action: "demoted_to_link", destination: operation.anchor,
  });
});

test("ATTACH creates an adjacent, source-traceable block", () => {
  const state = createTransformationState([makeSection("hero", 1)]);
  const operation: AttachOperation = {
    ...base("attach-map", "3A", ["hero"], [material.id]), op: "ATTACH",
    block: { id: "attached-map", label_key: "map", stage_tags: [], source: { kind: "material_lines", ids: [material.id] } },
    side: "next_to", anchor: { name: "HERO", section_id: "hero" },
  };
  const result = applySequenceOperation(state, operation, []);

  assert.deepEqual(result.nodes.map((node) => node.id), ["hero", "attached-map"]);
  assert.deepEqual(result.nodes[1].source_material_line_ids, [material.id]);
  assert.deepEqual(result.nodes[1].attached_to, operation.anchor);
});

test("DEFER retains a form element and records its post-submit destination", () => {
  const state = createTransformationState([makeSection("form", 1, ["form:question"]), makeSection("submit", 2, ["submit:button"])]);
  const operation: DeferOperation = {
    ...base("defer-question", "8C", ["form"]), op: "DEFER", source_section_id: "form", element_id: "form:question",
    submit_anchor: { name: "SUBMIT", section_id: "submit", element_id: "submit:button" },
  };
  const result = applySequenceOperation(state, operation, []);

  assert.ok(result.elements.some((element) => element.id === "form:question"));
  assert.equal(result.element_dispositions[0].action, "deferred");
  assert.deepEqual(result.element_dispositions[0].destination, operation.submit_anchor);
});

test("BRIEF preserves section order and records a structured note key", () => {
  const state = createTransformationState([makeSection("hero", 1), makeSection("proof", 2)]);
  const operation: BriefOperation = {
    ...base("brief-proof", "3A", ["proof"]), op: "BRIEF", section_id: "proof", note_key: "add_result_context",
  };
  const result = applySequenceOperation(state, operation, []);

  assert.deepEqual(result.nodes.map((node) => node.id), ["hero", "proof"]);
  assert.deepEqual(result.briefs, [{ rule_id: "3A", section_id: "proof", note_key: "add_result_context" }]);
});

test("COLLECT records an explicit item without supplying it", () => {
  const state = createTransformationState([makeSection("hero", 1)]);
  const operation: CollectOperation = {
    ...base("collect-cost", "3A", []), op: "COLLECT", status: "needs_input", item_id: "collect:3A:cost", item_key: "cost_line",
  };
  const result = applySequenceOperation(state, operation, []);

  assert.deepEqual(result.collect, [{ item_id: operation.item_id, rule_id: "3A", item_key: "cost_line", operation_id: operation.operation_id }]);
});
