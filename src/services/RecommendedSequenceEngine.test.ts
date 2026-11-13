import assert from "node:assert/strict";
import test from "node:test";

import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { TaggedSection } from "./SectionTagger.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { runRecommendedSequenceEnginePhaseOne } from "./RecommendedSequenceEngine.js";

function passingPage() {
  const page: PageDocument = {
    title: "Passing DIAG sequence",
    text: "Grow your audience. You post each week. Another month costs 12 hours. The gap compounds while competitors move ahead. Step 1: map the offer. A founder grew from $0 to $24k revenue in 90 days. The program is $1,497. Book a call now.",
    coverage: "full",
    wordCount: 34,
    errors: [],
    sections: [
      { index: 1, heading: "Grow your audience", content: "Grow your audience." },
      { index: 2, heading: "Recognition", content: "You post each week." },
      { index: 3, heading: "Cost", content: "Another month costs 12 hours." },
      { index: 4, heading: "Consequence", content: "The gap compounds while competitors move ahead." },
      { index: 5, heading: "Mechanism", content: "Step 1: map the offer." },
      { index: 6, heading: "Proof", content: "A founder grew from $0 to $24k revenue in 90 days." },
      { index: 7, heading: "Price", content: "The program is $1,497." },
      { index: 8, heading: "Ask", content: "Book a call now." },
    ],
  };
  const stages: TaggedSection["stage"][] = [
    "Recognition", "Recognition", "Cost", "Consequence", "Mechanism", "Proof", "Result and price", "Ask",
  ];
  const tagged: TaggedSection[] = page.sections.map((section, index) => ({
    sectionIndex: section.index,
    heading: section.heading,
    content: section.content,
    stage: stages[index],
    confidence: "high",
  }));
  const intelligence = buildSectionIntelligence(page, tagged);
  return { sections: intelligence.sections, material_lines: intelligence.material_lines, page_facts: intelligence.page_facts };
}

function possibleBreak(): CandidateBreak {
  return {
    rule_id: "1B",
    name: "Recognition about others",
    stage: "Recognition",
    quote: "Most coaches struggle to stand out online.",
    position: "Section 2 (Recognition)",
    they_think_now: "I can nod without feeling personally seen.",
    they_need_to_think: "This is my situation.",
    missing: "Visitor as subject",
    priority: 4,
    root_or_caused_by: "Independent break",
    status: "possible",
  };
}

test("T1 passing page validates, emits zero violations, and records the no-change foundation", () => {
  const input = { ...passingPage(), breaks: [] };
  const original = structuredClone(input);
  const result = runRecommendedSequenceEnginePhaseOne(input);

  assert.equal(result.validation.valid, true);
  assert.equal(result.status, "no_violations");
  assert.equal(result.state_machine?.violations.length, 0);
  assert.deepEqual(result.state_machine?.sections[0].state_before, []);
  assert.deepEqual(result.state_machine?.sections[0].state_after, []);
  assert.deepEqual(result.state_machine?.sections[1].state_after, ["R"]);
  assert.deepEqual(result.operations, []);
  assert.deepEqual(input, original);
});

test("T10 possible-only breaks produce no operations or manufactured breaks", () => {
  const input = { ...passingPage(), breaks: [possibleBreak()] };
  const result = runRecommendedSequenceEnginePhaseOne(input);

  assert.equal(result.validation.valid, true);
  assert.equal(result.status, "no_violations");
  assert.deepEqual(result.confirmed_break_ids, []);
  assert.deepEqual(result.possible_break_ids, ["1B"]);
  assert.deepEqual(result.operations, []);
  assert.deepEqual(result.state_machine?.violations, []);
});

test("T11 hero outcome is allowed and the hero remains first and unmodified", () => {
  const input = { ...passingPage(), breaks: [] };
  const result = runRecommendedSequenceEnginePhaseOne(input);
  const hero = result.state_machine?.sections[0];

  assert.equal(result.validation.valid, true);
  assert.equal(hero?.section_id, input.sections[0].id);
  assert.equal(hero?.position, 1);
  assert.deepEqual(hero?.state_before, []);
  assert.deepEqual(hero?.violations, []);
  assert.deepEqual(result.operations, []);
});

test("T16 missing Part 1 field fails validation and prevents state-machine execution", () => {
  const valid = passingPage();
  const invalidSections = structuredClone(valid.sections) as unknown as Array<Record<string, unknown>>;
  delete invalidSections[2].read_status;
  const result = runRecommendedSequenceEnginePhaseOne({
    ...valid,
    sections: invalidSections as unknown as typeof valid.sections,
    breaks: [],
  });

  assert.equal(result.status, "validation_failed");
  assert.equal(result.validation.valid, false);
  assert.ok(result.validation.errors.some((error) => error.includes("missing required Part 1 fields")));
  assert.equal(result.state_machine, null);
  assert.deepEqual(result.operations, []);
});
