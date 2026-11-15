import assert from "node:assert/strict";
import test from "node:test";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";
import { tagPageDocument } from "./SectionTagger.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";
import type { PageDocument } from "../domain/page/PageDocument.js";

function pageWith(content: string, afterSolution = false): PageDocument {
  const contents = ["You post. Nobody buys.", content, "Our platform filters messages."];
  if (afterSolution) [contents[1], contents[2]] = [contents[2], contents[1]];
  const text = contents.join("\n\n");
  return { title: "Validated delay Cost", text, coverage: "full", errors: [], wordCount: text.split(/\s+/).length,
    sections: contents.map((content, index) => ({ index: index + 1, content })) };
}

for (const [qualifies, text] of [
  [true, "You spend 12 hours every month on posts that get views but no clients, published last year."],
  [true, "You spend 12 hours every month on posts that you published last year and that get views but no clients."],
  [true, "You frequently spend 12 hours every month on posts that get views but no clients."],
  [false, "Your team no longer devotes 8 hours each week to clips that get views but no leads."],
  [false, "“Another month costs 12 hours,” a customer said."],
  [false, "Another campaign costs $500."],
] as const) {
  test(`Cost eligibility agrees across evidence, classification and material: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost || evidence.hasVisitorLossCost, qualifies);
    const page = pageWith(text);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage === "Cost", qualifies);
    assert.deepEqual(buildSectionIntelligence(page, tagged).material_lines.filter((line) => line.type === "cost")
      .map((line) => line.quote), qualifies ? [text] : []);
  });
}

for (const text of [
  "Client result:\nLosing deals every month.",
  "Client story:\nWasting 12 hours every month.",
  "Our client reports:\nLosing deals every month.",
]) {
  test(`authoritative attribution also governs implicit loss: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorLossCost, false);
    assert.equal(evidence.hasVisitorResourceCost, false);
    const page = pageWith(text);
    const tagged = tagPageDocument(page);
    assert.notEqual(tagged[1].stage, "Cost");
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    const standalone = text.slice(text.indexOf("\n") + 1);
    assert.equal(visitorResourceCostContext(standalone).hasVisitorLossCost, true);
    const positivePage = pageWith(standalone);
    assert.ok(buildSectionIntelligence(positivePage, tagPageDocument(positivePage)).material_lines.some((line) => line.type === "cost"));
    positivePage.sections[1].heading = "Cost";
    assert.equal(visitorResourceCostContext(`Cost\n${standalone}`).hasVisitorLossCost, true);
    assert.ok(buildSectionIntelligence(positivePage, tagPageDocument(positivePage)).material_lines.some((line) => line.type === "cost"));
  });
}

const positiveDelayCosts = [
  "Another month costs 12 hours.",
  "Staying the same costs you $2,000.",
  "Another week without clients: $12k gone.",
  "Another day costs 30 minutes.",
  "Each week costs your team 8 hours.",
  "Every month costs your company $500.",
  "Another month of this costs 12 hours a week and $2,000 in missed sales.",
  "Continuing this workflow costs you 90 minutes.",
  "Continuing this handoff costs you 30 minutes.",
  "Continuing the same outreach routine costs your company $500.",
  "Continuing the same process costs your business 500 dollars.",
  "Staying the same is costing you $500 every month.",
  "Staying the same has been costing you 12 hours every month.",
  "Staying the same has not stopped costing you $500 every month.",
  "Staying the same has been costing you $500 since last year.",
  "Staying the same continues to cost you $500.",
  "Another month continues to cost you 12 hours.",
  "Staying the same has been costing you $500 since last month.",
  "Staying the same has been costing you $500 for 3 months.",
  "Another month costs 12 hours for your team.",
  "Another week without leads: 8 hours lost.",
  "Another week costs you missed sales.",
  "Another week without clients: missed sales.",
  "Another week without leads: lost deals.",
  "Another month\ncosts 12 hours.",
  "Staying the same costs you\n$2,000.",
  "Another week without clients:\n$12k gone.",
];

for (const text of positiveDelayCosts) {
  test(`delay cause, visitor bearer and current resource/loss qualify together: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.ok(evidence.hasVisitorResourceCost || evidence.hasVisitorLossCost);
    const page = pageWith(text);
    const costs = buildSectionIntelligence(page, tagPageDocument(page)).material_lines.filter((line) => line.type === "cost");
    assert.ok(costs.length > 0);
    assert.ok(costs.every((line) => text.includes(line.quote)), "Material must preserve source text");
  });
}

const negativeDelayCosts = [
  "Another month costs our client $500.",
  "Another month costs another company $500.",
  "Another month costs your client's team $500.",
  "It cost you $500 last year.",
  "It no longer costs you $500 every month.",
  "It used to cost you $500 every month.",
  "Another month costs.",
  "Client result: Sam stopped wasting time. Another month cost him $500 last year.",
  "Another month costs a customer $500.",
  "Another week costs Maya 12 hours.",
  "Another month costs your friend $500.",
  "Another month costs your friend's company $500.",
  "Another month costs 12 hours for our client.",
  "Another month costs $500 for another company.",
  "Another month cost you $500 last year.",
  "Staying the same was costing you $500 last year.",
  "Staying the same no longer costs you $500.",
  "Staying the same used to cost you $500.",
  "Staying the same has stopped costing you $500.",
  "Staying the same does not cost you $500.",
  "Another month costs you $0.",
  "Another week without clients: $0 gone.",
  "Another week without clients: $12k.",
  "Another week without clients: our client's $12k gone.",
  "Client result: Another month costs 12 hours.",
  "Client result:\nAnother month costs $500.",
  "Our client reports:\nAnother month costs 12 hours.",
  "Client result: Sam says it costs $500 and another month costs $500.",
  "Subscription price:\nAnother month costs $500.",
  "Staying the same had been costing you $500 since last year.",
  "Staying the same no longer continues to cost you $500.",
  "Staying the same used to continue to cost you $500.",
  "Another week without clients: clients.",
  "Staying the same costs time.",
  "Staying the same costs effort.",
  "Another meeting costs $500.",
  "Another campaign costs $500.",
  "Another product costs $500.",
  "A customer says, ‘Another month costs 12 hours.’",
  "‘Another month costs 12 hours,’ a client said.",
  "Our program costs $500.",
  "It costs you $500.",
  "12 hours",
  "197K to 700K followers in under 6 months",
  "1B views in six months",
];

for (const text of negativeDelayCosts) {
  test(`delay Cost cannot bypass cause, bearer, quantity, polarity or attribution: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost, false);
    assert.equal(evidence.hasVisitorLossCost, false);
    const page = pageWith(text);
    assert.ok(!buildSectionIntelligence(page, tagPageDocument(page)).material_lines.some((line) => line.type === "cost"));
  });
}

for (const text of [
  "You spend 12 hours every month on posts that get views but no clients.",
  "Your team devotes 8 hours every week to clips that get views without leads.",
  "Your company allocates $500 every month to ads that get views but no clients.",
  "You are losing deals every month.",
  "You have not stopped wasting time.",
  "You spend 12 hours on calculating costs but no clients.",
  "You are wasting 12 hours calculating costs.",
]) {
  test(`existing current expenditure/loss remains validated: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.ok(evidence.hasVisitorResourceCost || evidence.hasVisitorLossCost);
  });
}

for (const text of [
  "You spend 12 hours every month on posts published last year that get views but no clients.",
  "Your team devotes 8 hours each week to clips published last year that get views but no leads.",
  "Your company allocates $500 every month to ads created last year that get views without clients.",
  "You spend 12 hours every month on posts originally published last year that get views but no clients.",
  "You spend 12 hours every month on posts that were published last year and get views but no clients.",
  "You spend 12 hours every month on posts that were published last year and currently get views but no clients.",
  "Your company allocates $500 every month to ads previously created last year that get views without clients.",
  "Your company allocates $500 every month to ads that had been previously created last year and get views without clients.",
  "Your company allocates $500 every month to ads which your team published last year and which get views without clients.",
]) {
  test(`object-modifier timing does not erase current expenditure: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost, true);
    const page = pageWith(text);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage, "Cost");
    assert.deepEqual(buildSectionIntelligence(page, tagged).material_lines.filter((line) => line.type === "cost")
      .map((line) => line.quote), [text]);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(!output.breaks.some((candidate) => candidate.rule_id === "3A"));
    assert.ok(!output.verification.findings.some((finding) => finding.rule_id === "3A" && finding.outcome === "still_present"));
  });
}

for (const text of [
  "You spent 12 hours last year on posts that get views but no clients.",
  "You devoted 8 hours last year to clips that get views but no leads.",
  "Your team allocated $500 last year to ads that get views without clients.",
  "You spent 12 hours last year on posts published last year that get views but no clients.",
  "You spent 12 hours on posts that get views but no clients last year.",
]) {
  test(`historical expenditure cannot establish current Cost or repair 3A: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost, false);
    assert.equal(evidence.hasVisitorLossCost, false);
    for (const afterSolution of [false, true]) {
      const page = pageWith(text, afterSolution);
      const tagged = tagPageDocument(page);
      assert.notEqual(tagged[afterSolution ? 2 : 1].stage, "Cost");
      assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
      const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
      assert.ok(output.breaks.some((candidate) => candidate.rule_id === "3A" && candidate.status === "confirmed"));
      assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A") &&
        (change.op === "EXTRACT" || change.op === "MOVE")));
      assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "INSERT"));
      assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
      assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
    }
  });
}

for (const text of [
  "You have stopped wasting time.", "You have stopped losing deals.", "Your team has stopped losing deals.",
  "You wasted 12 hours last year.", "You were losing deals last year.",
  "Our client spends 12 hours every month on posts that get views without clients.",
]) {
  test(`existing historical, resolved and external loss stays rejected: ${text}`, () => {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost, false);
    assert.equal(evidence.hasVisitorLossCost, false);
  });
}

test("mixed Proof and delay Cost retain independent evidence", () => {
  const proof = "Client result: One founder grew from $0 to $24k in 90 days and reached 7M views.";
  const cost = "Staying the same costs you $2,000 every month.";
  const page = pageWith(`${proof}\n${cost}`);
  const tags = tagPageDocument(page);
  assert.equal(tags[1].stage, "Proof");
  const material = buildSectionIntelligence(page, tags).material_lines;
  assert.deepEqual(material.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
  assert.ok(material.some((line) => line.type === "result" && line.quote === proof));
});

test("external delay Cost cannot erase a separate current visitor Cost", () => {
  const invalid = "Another month costs our client $500.";
  const valid = "Staying the same costs you $2,000.";
  for (const text of [`${invalid} ${valid}`, `${valid} ${invalid}`]) {
    const evidence = visitorResourceCostContext(text);
    assert.equal(evidence.hasVisitorResourceCost, true);
    assert.ok(!evidence.scoringText.includes(invalid.slice(0, -1)));
    assert.ok(evidence.scoringText.includes(valid));
  }
});

test("legitimate delay Cost follows downstream MOVE/resolution without invented material", () => {
  const page = pageWith("Another month costs 12 hours.", true);
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "MOVE" && change.applied));
  assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "resolved");
  assert.ok(!output.collect.some((item) => item.rule_id === "3A"));
});

test("historical client proof still requests Cost material and cannot falsely resolve 3A", () => {
  const page = pageWith("Client result: Sam stopped wasting time. Another month cost him $500 last year.", true);
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "EXTRACT"));
  assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "INSERT"));
  assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
  assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
});
