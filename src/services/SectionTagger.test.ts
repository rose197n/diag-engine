import assert from "node:assert/strict";
import test from "node:test";

import type { PageDocument } from "../domain/page/PageDocument.js";
import { classifySection, tagPageDocument } from "./SectionTagger.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";

test("classifySection maps a clear recognition section to the Recognition stage", () => {
  const stage = classifySection("You post. You get views. Nobody buys.");
  assert.equal(stage, "Recognition");
});

test("classifySection maps a cost section to the Cost stage", () => {
  const stage = classifySection("Another month of this costs 12 hours a week and $2,000 in missed sales.");
  assert.equal(stage, "Cost");
});

test("Calisthenics does not supply a Mechanism sequencing cue", () => {
  assert.notEqual(classifySection("Calisthenics"), "Mechanism");
});

test("authority copy containing Calisthenics does not supply an M stage", () => {
  const content = "TRUSTED BY\nVersus Gravity Calisthenics coaches\nBrad Goh / Trading educator";
  const page: PageDocument = {
    title: "Authority boundary regression",
    text: content,
    coverage: "full",
    wordCount: content.split(/\s+/).length,
    errors: [],
    sections: [
      { index: 1, content: "Hello." },
      { index: 2, content: "Welcome." },
      { index: 3, content },
    ],
  };
  const tagged = tagPageDocument(page);
  const intelligence = buildSectionIntelligence(page, tagged);

  assert.notEqual(tagged[2].stage, "Mechanism");
  assert.ok(!intelligence.sections[2].stage_tags.includes("M"));
  assert.ok(!intelligence.sections[2].elements_inside.some((element) => element.type === "mechanism"));
});

test("sequencing cues embedded in ordinary words do not supply Mechanism", () => {
  for (const content of ["Firsthand observations.", "Nextdoor.", "Thenceforth."]) {
    assert.notEqual(classifySection(content), "Mechanism", content);
  }
});

test("standalone sequencing cues retain their existing Mechanism classification", () => {
  for (const cue of ["First", "Next", "Then", "Finally", "Step 1", "Step 2", "Phase 1", "Phase 2"]) {
    assert.equal(classifySection(`${cue}, we group the records.`), "Mechanism", cue);
  }
});

test("an existing method and framework description remains Mechanism", () => {
  assert.equal(
    classifySection("The method is a 3-step framework that maps the problem to the fix and ends with the result."),
    "Mechanism",
  );
});

test("Cost eligibility retains heading/source boundaries and authoritative attribution", () => {
  assert.equal(classifySection("Another month costs 12 hours.", "Cost"), "Cost");
  assert.equal(classifySection("costs you $500.", "Another month"), "Cost");
  assert.notEqual(classifySection("Another month costs 12 hours.", "Our client reports"), "Cost");
});

test("tagPageDocument tags each section with one DIAG stage in order", () => {
  const page: PageDocument = {
    title: "Decision Flow Demo",
    text: "Example page text",
    coverage: "full",
    wordCount: 30,
    errors: [],
    sections: [
      { index: 1, heading: "Recognition", content: "You post. You get views. Nobody buys." },
      { index: 2, heading: "Pain", content: "200 likes, mostly from peers. You refresh LinkedIn between client calls." },
      { index: 3, heading: "Cost", content: "Another month of this costs 12 hours a week and $2,000 in missed sales." },
      { index: 4, heading: "Consequence", content: "The longer it continues, the more competitors move faster and the worse the pipeline gets." },
      { index: 5, heading: "Mechanism", content: "The method is a 3-step framework that maps the problem to the fix and ends with the result." },
      { index: 6, heading: "Proof", content: "After 90 days, one founder went from 0 to $24k in client revenue." },
      { index: 7, heading: "Result and price", content: "The program is $1,497 and one new client covers the price." },
      { index: 8, heading: "Ask", content: "Book a strategy call now and get started today." },
    ],
  };

  const tagged = tagPageDocument(page);

  assert.deepEqual(
    tagged.map((item) => item.stage),
    [
      "Recognition",
      "Pain",
      "Cost",
      "Consequence",
      "Mechanism",
      "Proof",
      "Result and price",
      "Ask",
    ],
  );
});
