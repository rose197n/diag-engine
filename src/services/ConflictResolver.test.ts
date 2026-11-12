import assert from "node:assert/strict";
import test from "node:test";

import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type { DemoteOperation, MoveOperation, SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { IntelligenceSection, SectionElementType, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { resolveSequenceOperationConflicts } from "./ConflictResolver.js";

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