import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { PageDocument } from "../domain/page/PageDocument.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";
import { rule3ASolutionSectionIndexes } from "./Rule3ASolutionEvidence.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { classifySection, tagPageDocument } from "./SectionTagger.js";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";

const measuredResults = [
  "Sam Zia — 197K → 700K followers in under 6 months",
  "followers in under 6 months",
  "Brad Goh — 0 → 3.7M views in 90 days",
  "Shelley Young — 16% → 42% of reels clearing 3K views in 8 weeks",
  "One founder grew from $0 to $24k in 90 days.",
  "The result was $20,000 in 3 months.",
  "Client result: 40 hours saved in 30 days.",
  "One customer reached $30,000 in revenue in 6 months.",
  "197K to 700K followers in under 6 months",
  "3.7M views",
  "1B views in six months",
  "7M views in 30 minutes",
  "Client result: 7M views in 30 minutes",
  "Maya — 10K → 80K reach in 6 months.",
  "Maya reached 200000 people in 6 months.",
  "Sam — 16% → 42% in 90 days.",
  "Lina — 4% to 20% in 8 weeks.",
  "Sam: 16% → 42% in 90 days.",
  "Acme reached 80000 readers in 90 days.",
  "Ravi grew to 20000 readers in 3 months.",
];

function pageWith(contents: string[]): PageDocument {
  const text = contents.join("\n");
  return {
    title: "Cost classification", text, coverage: "full", errors: [], wordCount: text.split(/\s+/).length,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
  };
}

for (const text of [
  "You have stopped wasting time.",
  "You have stopped losing deals.",
  "Your team has stopped losing deals.",
  "You wasted 12 hours last year.",
  "You were losing deals last year.",
  "You have completely stopped wasting 12 hours every month.",
  "You have ceased losing deals.",
  "Your team has finally quit wasting 12 hours every month.",
  "You had already stopped losing deals.",
  "You have stopped losing deals every month.",
  "You lost 12 hours last month.",
  "Your team was wasting 12 hours a week last year.",
  "You had been losing deals in the past.",
  "You wasted 12 hours two years ago.",
  "You were losing deals previously.",
  "Our client has stopped wasting 12 hours every month.",
  "Your client's team has stopped losing deals.",
]) {
  test(`resolved or historical loss is ineligible for Cost scoring: ${text}`, () => {
    assert.equal(visitorResourceCostContext(text).hasVisitorLossCost, false);
    assert.notEqual(classifySection(text), "Cost");
    const page = pageWith(["You post. Nobody buys.", text, "Our platform filters messages."]);
    const tagged = tagPageDocument(page);
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1);
  });
}

for (const text of [
  "You are losing deals every month.",
  "You are wasting 12 hours every month on content that gets views but no clients.",
  "You have been wasting 12 hours every month.",
  "Your team has been losing deals every month.",
  "You have not stopped losing deals.",
  "You have been losing deals since last year.",
  "You have stopped wasting time. You are losing deals every month.",
  "You wasted 12 hours last year and you are losing deals every month.",
]) {
  test(`current unresolved visitor loss remains eligible for Cost scoring: ${text}`, () => {
    assert.equal(visitorResourceCostContext(text).hasVisitorLossCost, true);
    assert.equal(classifySection(text), "Cost");
    const page = pageWith(["You post. Nobody buys.", text, "Our platform filters messages."]);
    assert.deepEqual(findDecisionBreakCandidates(page, tagPageDocument(page), ["3A"]), []);
  });
}

for (const result of measuredResults) {
  test(`measured results do not establish visitor Cost: ${result}`, () => {
    const page = pageWith(["You post. Nobody buys.", result, "Our system tracks leads."]);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage, "Proof");
    const intelligence = buildSectionIntelligence(page, tagged);
    assert.ok(!intelligence.sections[1].stage_tags.includes("C"));
    assert.ok(!intelligence.material_lines.some((line) => line.source_section_id === "section-2" && line.type === "cost"));
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"])[0]?.rule_id, "3A");
  });
}

for (const result of [
  "Client result: Sam stopped wasting 12 hours a week and reached 7M views in 90 days.",
  "Client result: Maya no longer loses $1000 each month and gets 7M views.",
  "Client result: Sam ceased losing $2000 a week after reaching 7M views.",
]) {
  test(`historical client improvement supplies no visitor Cost: ${result}`, () => {
    const page = pageWith(["You post. Nobody buys.", result, "Our system tracks leads."]);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage, "Proof");
    const intelligence = buildSectionIntelligence(page, tagged);
    assert.ok(!intelligence.sections[1].stage_tags.includes("C"));
    assert.ok(!intelligence.material_lines.some((line) => line.source_section_id === "section-2" && line.type === "cost"));
  });
}

for (const cost of [
  "Another month of this costs 12 hours a week and $2,000 in missed sales.",
  "You are wasting 12 hours every month.",
  "You are losing $2,000 every month.",
  "Losing deals to less qualified competitors.",
  "Another week without clients: $12k gone.",
  "Sam reached 700K followers in 6 months. You are wasting 12 hours every month.",
  "You spend 12 hours every month on posts that get views but no clients.",
  "You are spending 8 hours each week on clips that produce views but no sales.",
  "You spend 90 minutes every month on content that never converts views into clients.",
  "You spend $600 every month on ads that get views without leads.",
  "You spend 12 hours every month creating posts that get views but no clients.",
  "Your team spends 12 hours every month on posts that get views but no clients.",
  "You devote 12 hours every month to posts that get views but no clients.",
  "You allocate 12 hours every month to posts that get views but no clients.",
  "Your marketing team allocates $600 every month for ads that get views without leads.",
  "Your team is devoting 8 hours each week to creating clips that get views but no sales.",
  "You spend $500 and are wasting 12 hours every month.",
  "You spend 12 hours every month on posts that get views and are not generating clients.",
  "You devote 8 hours each week to videos which get views and do not bring clients.",
  "Your team allocates $600 every month to ads that get views and are not producing leads.",
  "You spend 12 hours every month\ncreating posts that get views but no clients.",
  "You spend 12 hours every month\r\ncreating posts that get views but no clients.",
  "You spend\n12 hours every month creating posts that get views but no clients.",
  "You spend 12\thours every month\n\tcreating posts that get views but no clients.",
  "You spend 12 hours every month\ncreating posts without clients.",
  "You spend 12 hours every month on posts that\nget views without clients.",
  "You spend 12 hours every month on posts that get views and never bring clients.",
  "You spend 30 minutes on posts that get views but no clients.",
  "You spend 30 minutes every week on posts that get views but no clients.",
  "Your team allocates 15 minutes to posts that get views without leads.",
  "You spend 12 hours every month on posts that get views but bring no clients.",
  "You devote 8 hours each week to clips that reach 100000 people but generate no leads.",
  "Your team allocates $500 every month to clips that get views but produce no sales.",
  "You spend 30 minutes on content that generates almost no leads.",
  "You lose 12 hours every month on posts that get views but no clients.",
  "Your company's team allocates 12 hours every month to posts that get views but no clients.",
  "Your company's marketing team's staff spends 12 hours every month on posts that get views but no clients.",
  "Maya reached 80000 readers in 3 months. You are wasting 12 hours every month.",
]) {
  test(`genuine visitor Cost remains a boundary: ${cost}`, () => {
    assert.equal(classifySection(cost), "Cost");
    const page = pageWith(["You post. Nobody buys.", cost, "Our system tracks leads."]);
    const tagged = tagPageDocument(page);
    assert.ok(rule3ASolutionSectionIndexes(tagged).has(2));
    assert.deepEqual(findDecisionBreakCandidates(page, tagged, ["3A"]), []);
    assert.ok(buildSectionIntelligence(page, tagged).material_lines.some((line) => line.source_section_id === "section-2" && line.type === "cost"));
  });
}

for (const text of [
  "You spend time on posts that get views but no clients.",
  "You spend 12 hours on content that gets views and brings clients.",
  "A client spends 12 hours every month on posts that get views but no clients.",
  "You spend time on posts without clients. Sam gained 700K followers in 6 months.",
  "You spend. Sam gained 700K followers in 12 hours.",
  "You spend $500.",
  "You allocate $500.",
  "You devote 12 hours.",
  "Our client spends 12 hours every month creating content.",
  "A customer devotes 12 hours each week to content that gets views without clients.",
  "Their team allocates $600 every month to ads that get views without leads.",
  "Your client's team spends 12 hours every month on posts that get views but no clients.",
  "You spend 12 hours on posts that get views and our client works without clients.",
  "You refresh notifications. You spend 12 hours every month on posts that get views and our client works without clients.",
  "You spend 12 hours on posts that get views, but our client works without clients.",
  "Your team devotes 12 hours to posts that get views while our client works without clients.",
  "You spend 12 hours on posts that get views. Our client works without clients.",
  "Our client spends 12 hours creating content. You get views but no clients.",
  "Our client and your team spend 12 hours every month on posts that get views but no clients.",
  "You spend 12 hours on posts that get views where our client works without clients.",
  "Our client spends $500 and is wasting 12 hours every month.",
  "You spend 12 hours on posts that get views and Maya works without clients.",
  "You spend 12 hours on posts that get views, and Acme works without clients.",
  "You spend 12 hours on posts that get views and lina works without clients.",
  "You spend 12 hours on posts that get views and Maya Chen works without clients.",
  "You spend 12 hours on posts that get views and Acme is operating without clients.",
  "You spend 12 hours on posts that get views.\nMaya works without clients.",
  "You spend 12 hours on posts that get views;\nMaya works without clients.",
  "You spend minutes creating content.",
  "You spend minutes on posts that get views but no clients.",
  "Our client spends 30 minutes on posts that get views without clients.",
  "A call takes 30 minutes.",
  "Book a call lasting 30 minutes.",
  "You spend 12 hours on posts that get views and Maya went without clients.",
  "You spend 12 hours on posts that get views and Acme grew without sales.",
  "You spend 12 hours on posts that get views and Maya saw no clients.",
  "You spend 12 hours on posts that get views and Maya brings no clients.",
  "Your friend Maya's company spends 12 hours every month on posts that get views but no clients.",
  "Your colleague Jordan's team devotes 12 hours every month to posts that get views but no clients.",
  "Your team's client's company allocates $500 every month to ads that get views without leads.",
  "You spend 12 hours on posts that get views;Maya went without clients.",
  "You spend 12 hours on posts that get views\nMaya went without clients.",
  "You stopped wasting 12 hours on posts that get views.",
  "You are not losing $500 every month.",
]) {
  test(`expenditure protection requires a connected visitor resource and ineffective activity: ${text}`, () => {
    assert.notEqual(classifySection(text), "Cost");
  });
}

for (const boundary of ["; ", ";", ". ", ".", "\n", ", and ", " and "]) {
  test(`resource Cost cannot borrow a different actor's outcome across ${JSON.stringify(boundary)}`, () => {
    const text = `You spend 12 hours on posts that get views${boundary}our client works without clients.`;
    assert.notEqual(classifySection(text), "Cost");
  });
}

test("proof classification does not erase an explicit visitor-Cost cue in mixed material", () => {
  const mixed = "One founder grew from $0 to $24k in 90 days. Staying the same costs you $2,000 every month.";
  const page = pageWith(["You post. Nobody buys.", mixed, "Our system tracks leads."]);
  const tagged = tagPageDocument(page);
  assert.equal(tagged[1].stage, "Proof", "Preserve the existing primary classification of mixed proof");
  assert.deepEqual(findDecisionBreakCandidates(page, tagged, ["3A"]), []);
});

test("the exact supplied 12-section replay keeps Section 8 solution evidence without a proof-card Cost boundary", () => {
  // User-supplied structured input, not a captured live extraction. Preserve all
  // twelve sections, their content, and the absence of heading metadata.
  const page: PageDocument = JSON.parse(readFileSync(new URL("./fixtures/xyzastrategies-apply-supplied-12.json", import.meta.url), "utf8"));
  assert.equal(page.sections.length, 12);
  assert.ok(page.sections.every((section) => section.heading === undefined));
  const tagged = tagPageDocument(page);
  assert.equal(tagged[1].stage, "Proof");
  assert.ok(!tagged.slice(0, 7).some((section) => section.stage === "Cost"));
  assert.ok(rule3ASolutionSectionIndexes(tagged).has(7), "Section 8 must still pass the mandatory 3A evidence gate");
  const candidates = findDecisionBreakCandidates(page, tagged, ["3A"]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].position, "Section 8 (Result and price)");
  const intelligence = buildSectionIntelligence(page, tagged);
  assert.ok(!intelligence.material_lines.some((line) => line.source_section_id === "section-2" && line.type === "cost"));
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(output.breaks.some((entry) => entry.rule_id === "3A" && entry.status === "confirmed"));
});
