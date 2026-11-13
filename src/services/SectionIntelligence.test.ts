import assert from "node:assert/strict";
import test from "node:test";

import type { PageDocument } from "../domain/page/PageDocument.js";
import { tagPageDocument, type TaggedSection } from "./SectionTagger.js";
import {
  assertValidSectionIntelligenceResult,
  buildSectionIntelligence,
  validateSectionIntelligenceResult,
} from "./SectionIntelligence.js";

function fixture() {
  const page: PageDocument = {
    title: "DIAG fixture",
    text: "You post every week, but nobody buys. Another month costs 12 hours and $2,000. Step 1: map the offer. A founder grew from $0 to $24k revenue in 90 days. The program is $1,497. Book a call now.",
    coverage: "full",
    wordCount: 34,
    errors: [],
    sections: [
      { index: 1, heading: "Build a clearer offer", content: "Build a clearer offer." },
      { index: 2, heading: "Recognition", content: "You post every week, but nobody buys." },
      { index: 3, heading: "Cost", content: "Another month costs 12 hours and $2,000." },
      { index: 4, heading: "Mechanism", content: "Step 1: map the offer." },
      { index: 5, heading: "Proof", content: "A founder grew from $0 to $24k revenue in 90 days." },
      { index: 6, heading: "Price", content: "The program is $1,497." },
      { index: 7, heading: "Ask", content: "Book a call now." },
    ],
  };
  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: page.sections[0].content, heading: page.sections[0].heading, stage: "Recognition", confidence: "high" },
    { sectionIndex: 2, content: page.sections[1].content, heading: page.sections[1].heading, stage: "Recognition", confidence: "high" },
    { sectionIndex: 3, content: page.sections[2].content, heading: page.sections[2].heading, stage: "Cost", confidence: "high" },
    { sectionIndex: 4, content: page.sections[3].content, heading: page.sections[3].heading, stage: "Mechanism", confidence: "high" },
    { sectionIndex: 5, content: page.sections[4].content, heading: page.sections[4].heading, stage: "Proof", confidence: "high" },
    { sectionIndex: 6, content: page.sections[5].content, heading: page.sections[5].heading, stage: "Result and price", confidence: "high" },
    { sectionIndex: 7, content: page.sections[6].content, heading: page.sections[6].heading, stage: "Ask", confidence: "high" },
  ];
  return buildSectionIntelligence(page, tagged);
}

test("fallback Recognition classifications do not become supplied R stages or LAST_R", () => {
  const contents = [
    "A calendar full of qualified calls.", "Brad Goh / Trading Geek", "Versus Gravity", "16% → 42%",
    "Women's sales coach", "Shelley Young", "Creator", "Sam Zia", "ClientNicheBeforeAfter",
    "Calendar locked", "Continue", "Instagram handle", "Phone", "Email", "Last name", "Trusted by", "followers",
  ];
  const page: PageDocument = {
    title: "Reported production labels",
    text: contents.join("\n"),
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full", wordCount: 50, errors: [],
  };
  const tagged = tagPageDocument(page);
  assert.ok(tagged.every((section) => section.stage === "Recognition" && section.confidence === "low"));
  const result = buildSectionIntelligence(page, tagged);
  assert.ok(result.sections.every((section) => section.stage_tags.length === 0));
  assert.equal(result.page_facts.last_recognition, null);
  assert.deepEqual(validateSectionIntelligenceResult(result), []);

  const confidentLabels = buildSectionIntelligence(page, tagged.map((section) => ({ ...section, confidence: "high" })));
  assert.ok(confidentLabels.sections.every((section) => !section.stage_tags.includes("R")));
});

test("genuine Recognition remains R based on evidence rather than confidence", () => {
  const contents = ["A calendar full of qualified calls.", "You post. Nobody buys.", "Email"];
  const page: PageDocument = {
    title: "Recognition evidence", text: contents.join("\n"), coverage: "full", wordCount: 15, errors: [],
    sections: contents.map((content, index) => ({ index: index + 1, content })),
  };
  for (const confidence of ["low", "medium", "high"] as const) {
    const tagged = tagPageDocument(page).map((section) => ({ ...section, confidence }));
    const result = buildSectionIntelligence(page, tagged);
    assert.deepEqual(result.sections.map((section) => section.stage_tags), [[], ["R"], []]);
    assert.equal(result.page_facts.last_recognition, "section-2");
  }
});

test("Recognition tags reject procedural states and survive a higher-scoring Cost classification", () => {
  const cases: Array<{ content: string; primary: TaggedSection["stage"]; stages: string[] }> = [
    { content: "You are applying.", primary: "Recognition", stages: [] },
    { content: "You are booking.", primary: "Recognition", stages: [] },
    { content: "You post. Nobody buys.", primary: "Recognition", stages: ["R"] },
    { content: "You keep losing deals every month and wasting 12 hours.", primary: "Cost", stages: ["R", "C"] },
  ];
  for (const { content, primary, stages } of cases) {
    const page: PageDocument = {
      title: "Recognition boundary regression", text: content,
      sections: [{ index: 1, content }], coverage: "full", wordCount: content.split(/\s+/).length, errors: [],
    };
    const tagged = tagPageDocument(page);
    assert.equal(tagged[0].stage, primary);
    const result = buildSectionIntelligence(page, tagged);
    assert.deepEqual(result.sections[0].stage_tags, stages, content);
    assert.equal(result.page_facts.last_recognition, stages.includes("R") ? "section-1" : null);
    assert.deepEqual(validateSectionIntelligenceResult(result), []);
  }
});

test("SectionIntelligence produces every required Part 1 section and material-line field", () => {
  const result = fixture();
  const requiredSectionFields = [
    "id", "position", "label", "stage_tags", "element_type", "elements_inside",
    "material_line_ids", "read_status", "mixed",
  ];
  const requiredLineFields = ["id", "type", "quote", "source_section_id", "position", "line_index"];

  assert.equal(result.sections.length, 7);
  for (const section of result.sections) {
    for (const field of requiredSectionFields) assert.ok(Object.hasOwn(section, field), `${field} exists`);
    assert.equal(typeof section.element_type, "string");
  }
  assert.equal(result.sections[0].position, 1);
  assert.equal(result.sections[0].element_type, "hero");
  assert.equal(result.sections[0].mixed, true);
  assert.ok(result.sections[0].elements_inside.some((element) => element.type === "hero"));
  assert.ok(result.sections[0].elements_inside.some((element) => element.type === "outcome"));
  assert.equal(result.sections[1].element_type, "outcome");
  assert.equal(result.sections[1].mixed, false);
  assert.equal(result.sections[6].element_type, "commit_button");
  assert.equal(result.sections[6].mixed, false);
  assert.equal(result.sections[5].element_type, "product");
  assert.equal(result.sections[5].mixed, true);
  assert.ok(result.sections[5].elements_inside.some((element) => element.type === "price"));
  assert.equal(result.page_facts.hero, result.sections[0].id);
  assert.equal(result.page_facts.first_commit, result.sections[6].id);
  assert.equal(result.page_facts.first_price, result.sections[5].id);
  assert.equal(result.page_facts.first_solution, result.sections[3].id);
  assert.equal(result.page_facts.last_recognition, result.sections[1].id);
  assert.equal(result.page_facts.first_mechanism, result.sections[3].id);
  assert.equal(result.page_facts.has_price, true);
  assert.ok(result.material_lines.some((line) => line.type === "pain"));
  assert.ok(result.material_lines.some((line) => line.type === "cost"));
  assert.ok(result.material_lines.some((line) => line.type === "step"));
  assert.ok(result.material_lines.some((line) => line.type === "result"));
  for (const line of result.material_lines) {
    for (const field of requiredLineFields) assert.ok(Object.hasOwn(line, field), `${field} exists`);
  }
  assert.deepEqual(validateSectionIntelligenceResult(result), []);
});

test("validator rejects an array element_type and mixed flags inconsistent with contained types", () => {
  const result = fixture();
  const arrayType: unknown = structuredClone(result);
  (arrayType as { sections: Array<Record<string, unknown>> }).sections[0].element_type = ["hero", "outcome"];
  assert.ok(validateSectionIntelligenceResult(arrayType).some((error) => error.includes("element_type is invalid")));

  const incorrectMixed: unknown = structuredClone(result);
  (incorrectMixed as { sections: Array<Record<string, unknown>> }).sections[0].mixed = false;
  assert.ok(validateSectionIntelligenceResult(incorrectMixed).some((error) => error.includes("mixed does not match")));
});

test("highest-priority detected type wins while all mixed types remain in elements_inside", () => {
  const page: PageDocument = {
    title: "Mixed section",
    text: "Hero. Founder story: our award-winning product is different from alternatives and helps you grow.",
    coverage: "full",
    wordCount: 14,
    errors: [],
    sections: [
      { index: 1, heading: "Hero", content: "Hero." },
      { index: 2, heading: "About", content: "Founder story: our award-winning product is different from alternatives and helps you grow." },
    ],
  };
  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: "Hero.", heading: "Hero", stage: "Recognition", confidence: "high" },
    { sectionIndex: 2, content: page.sections[1].content, heading: "About", stage: "Mechanism", confidence: "high" },
  ];

  const result = buildSectionIntelligence(page, tagged);
  const mixedSection = result.sections[1];

  assert.equal(mixedSection.element_type, "outcome");
  assert.equal(mixedSection.mixed, true);
  for (const type of ["outcome", "product", "authority", "positioning"] as const) {
    assert.ok(mixedSection.elements_inside.some((element) => element.type === type), `${type} is preserved`);
  }
});

test("primary element selection is deterministic for the same page input", () => {
  const page: PageDocument = {
    title: "Determinism",
    text: "Hero. Founder story: our award-winning product is different from alternatives and helps you grow.",
    coverage: "full",
    wordCount: 14,
    errors: [],
    sections: [
      { index: 1, heading: "Hero", content: "Hero." },
      { index: 2, heading: "About", content: "Founder story: our award-winning product is different from alternatives and helps you grow." },
    ],
  };
  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: "Hero.", heading: "Hero", stage: "Recognition", confidence: "high" },
    { sectionIndex: 2, content: page.sections[1].content, heading: "About", stage: "Ask", confidence: "low" },
  ];

  const first = buildSectionIntelligence(page, tagged);
  const second = buildSectionIntelligence(page, tagged);

  assert.deepEqual(first.sections, second.sections);
  assert.equal(first.sections[1].element_type, "outcome");
});

test("uses outcome as the fallback when no supported element type is detected", () => {
  const result = fixture();

  assert.equal(result.sections[1].element_type, "outcome");
  assert.equal(result.sections[1].mixed, false);
  assert.deepEqual(result.sections[1].elements_inside.map((element) => element.type), ["outcome"]);
});

test("SectionIntelligence rejects a missing required Part 1 field", () => {
  const result = fixture();
  const invalid: unknown = structuredClone(result);
  delete (invalid as { sections: Array<Record<string, unknown>> }).sections[0].mixed;

  assert.ok(validateSectionIntelligenceResult(invalid).some((error) => error.includes("missing required Part 1 fields")));
  assert.throws(() => assertValidSectionIntelligenceResult(invalid), /Invalid Section Intelligence contract/);
});

test("SectionIntelligence rejects a material line with an unknown source section ID", () => {
  const result = fixture();
  const invalid: unknown = structuredClone(result);
  (invalid as { material_lines: Array<Record<string, unknown>> }).material_lines[0].source_section_id = "missing-section";

  assert.ok(validateSectionIntelligenceResult(invalid).some((error) => error.includes("invalid source_section_id")));
});

test("SectionIntelligence rejects a page without the required hero section", () => {
  const emptyPage: PageDocument = {
    title: "Empty",
    text: "",
    sections: [],
    coverage: "not_read",
    wordCount: 0,
    errors: [],
  };
  assert.throws(() => buildSectionIntelligence(emptyPage, []), /hero position 1/);
});
