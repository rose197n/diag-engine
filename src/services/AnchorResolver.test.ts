import assert from "node:assert/strict";
import test from "node:test";

import type { IntelligenceSection } from "./SectionIntelligence.js";
import { lookupAnchor } from "./AnchorResolver.js";

function section(
  id: string,
  position: number,
  stageTags: IntelligenceSection["stage_tags"],
  elementTypes: IntelligenceSection["element_type"][],
  elements: IntelligenceSection["elements_inside"] = [],
): IntelligenceSection {
  return {
    id,
    position,
    label: id,
    stage_tags: stageTags,
    element_type: elementTypes[0] ?? "outcome",
    elements_inside: [...elementTypes.map((type) => ({ id: `${id}:${type}`, type, quote: type })), ...elements],
    material_line_ids: [],
    read_status: "read",
    mixed: new Set(elementTypes).size > 1,
  };
}

const sections = [
  section("hero", 1, ["R"], ["hero"], [{ id: "hero:button", type: "commit_button", quote: "CTA" }]),
  section("r-one", 2, ["R"], ["outcome"]),
  section("p-latest", 3, ["P"], ["outcome"]),
  section("solution", 4, ["M"], ["product", "mechanism"]),
  section("price", 5, ["D"], ["price"]),
  section("cost-one", 6, ["C"], ["outcome"]),
  section("cost-two", 7, ["C"], ["outcome"]),
  section("q-latest", 8, ["Q"], ["outcome"]),
  section("q-last", 9, ["Q"], ["outcome"]),
  section("form", 10, ["A"], ["form"], [
    { id: "form:question", type: "form_question", quote: "What is your goal?" },
    { id: "form:submit", type: "commit_button", quote: "Submit" },
  ]),
];

test("anchor lookup uses the locked first/last order and exact ASK_GATE/SUBMIT rules", () => {
  assert.equal(lookupAnchor(sections, "HERO")?.section_id, "hero");
  assert.equal(lookupAnchor(sections, "LAST_R")?.section_id, "p-latest");
  assert.equal(lookupAnchor(sections, "FIRST_SOLUTION")?.section_id, "solution");
  assert.equal(lookupAnchor(sections, "FIRST_PRICE")?.section_id, "price");
  assert.equal(lookupAnchor(sections, "FIRST_COMMIT")?.section_id, "hero");
  assert.equal(lookupAnchor(sections, "MECH")?.section_id, "solution");
  assert.equal(lookupAnchor(sections, "C_BLOCK")?.section_id, "cost-one");
  assert.equal(lookupAnchor(sections, "Q_BLOCK")?.section_id, "q-latest");
  assert.equal(lookupAnchor(sections, "ASK_GATE")?.section_id, "q-latest");
  assert.deepEqual(lookupAnchor(sections, "SUBMIT", "form:question"), {
    name: "SUBMIT", section_id: "form", element_id: "form:submit",
  });
});

test("LAST_R is the latest qualifying R or P section", () => {
  const rOnly = sections.filter((item) => item.id !== "p-latest");
  assert.equal(lookupAnchor(rOnly, "LAST_R")?.section_id, "r-one");
});

test("SUBMIT is unresolved when the flagged form lacks a submit control", () => {
  const noSubmit = sections.map((item) => item.id === "form"
    ? { ...item, elements_inside: item.elements_inside.filter((element) => element.id !== "form:submit") }
    : item);
  assert.equal(lookupAnchor(noSubmit, "SUBMIT", "form:question"), null);
});
