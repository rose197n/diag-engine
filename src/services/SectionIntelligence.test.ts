import assert from "node:assert/strict";
import test from "node:test";

import type { PageDocument } from "../domain/page/PageDocument.js";
import { tagPageDocument, type TaggedSection } from "./SectionTagger.js";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION, runRecommendedSequenceEngine } from "./RecommendedSequenceEngine.js";
import {
  assertValidSectionIntelligenceResult,
  buildSectionIntelligence,
  validateSectionIntelligenceResult,
} from "./SectionIntelligence.js";

function costMaterialPage(content: string): PageDocument {
  const contents = ["You post. Nobody buys.", content, "Our platform filters messages."];
  const text = contents.join("\n\n");
  return {
    title: "Cost material eligibility", text, coverage: "full", errors: [], wordCount: text.split(/\s+/).length,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
  };
}

function proofMaterial(content: string) {
  const page: PageDocument = {
    title: "Proof material segmentation", text: content,
    sections: [{ index: 1, content: "Welcome." }, { index: 2, content }],
    coverage: "full", wordCount: content.split(/\s+/).length, errors: [],
  };
  // Isolate material segmentation from primary-stage scoring.
  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: "Welcome.", stage: "Recognition", confidence: "low" },
    { sectionIndex: 2, content, stage: "Proof", confidence: "high" },
  ];
  const intelligence = buildSectionIntelligence(page, tagged);
  assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
  return intelligence.material_lines.filter((line) => line.source_section_id === "section-2");
}

test("Proof material preserves the complete decimal-abbreviated Brad Goh result", () => {
  const quote = "Brad Goh — 0 → 3.7M views from a clipping network I built";
  assert.deepEqual(proofMaterial(quote), [
    { id: "section-2:result:0", type: "result", quote, source_section_id: "section-2", position: 2, line_index: 0 },
  ]);
});

test("Proof material preserves a decimal percentage within its source quote", () => {
  const quote = "16 → 42.5% of reels cleared 3K views";
  assert.deepEqual(proofMaterial(quote).map((line) => line.quote), [quote]);
});

test("Proof material preserves a decimal abbreviated revenue value and its final period", () => {
  const quote = "Revenue increased to 1.25M.";
  assert.deepEqual(proofMaterial(quote).map((line) => line.quote), [quote]);
});

test("integer abbreviated Proof material remains unchanged", () => {
  const quote = "3M views";
  assert.deepEqual(proofMaterial(quote).map((line) => line.quote), [quote]);
});

test("material decimal boundaries are independent of numeric scale or suffix", () => {
  for (const token of ["3.7M", "2.5K", "1.25M", "0.5%"]) {
    const quote = `Result: ${token}`;
    assert.deepEqual(proofMaterial(quote).map((line) => line.quote), [quote], token);
  }
});

test("a sentence-ending period still splits after a decimal value", () => {
  for (const value of ["1.25M", "1.25"]) {
    const first = `Revenue increased to ${value}.`;
    const second = "Views reached 3M.";
    const lines = proofMaterial(`${first} ${second}`);
    assert.deepEqual(lines.map((line) => line.quote), [first, second]);
    assert.deepEqual(lines.map((line) => [line.id, line.line_index, line.position]), [
      ["section-2:result:0", 0, 2], ["section-2:result:1", 1, 2],
    ]);
  }
});

test("ordinary sentence and formatting boundaries retain their material segmentation", () => {
  const quotes = ["Results improved.", "Revenue grew!", "Leads increased?", "More sales;", "Better retention."];
  assert.deepEqual(proofMaterial(quotes.join("\n")).map((line) => line.quote), quotes);
});

test("decimal proof before genuine Cost preserves source quotes and Cost association", () => {
  const result = "Sam reached 3.7M views.";
  const cost = "You are losing deals every month.";
  const page = costMaterialPage(`${result}\n${cost}`);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  const lines = intelligence.material_lines.filter((line) => line.source_section_id === "section-2");
  assert.deepEqual(lines.map((line) => [line.type, line.quote]), [["result", result], ["cost", cost]]);
  assert.deepEqual(lines.map((line) => [line.position, line.line_index]), [[2, 0], [2, 1]]);
  assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
});

for (const [heading, content, qualifies] of [
  ["Client result", "Another month costs $500.", false],
  ["Subscription price", "Another month costs $500.", false],
  ["Our client reports", "Another month costs 12 hours.", false],
  ["Another month", "costs you $500.", true],
] as const) {
  test(`Cost material uses the original heading context: ${heading} / ${content}`, () => {
    const page = costMaterialPage(content);
    page.sections[1].heading = heading;
    const evidence = visitorResourceCostContext(`${heading}\n${content}`);
    assert.equal(evidence.hasVisitorLossCost || evidence.hasVisitorResourceCost, qualifies);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage === "Cost", qualifies);
    const intelligence = buildSectionIntelligence(page, tagged);
    assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote),
      qualifies ? [content] : []);
    assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
  });
}

test("heading context cannot promote unrelated content or reapply across independent statements", () => {
  const unrelated = costMaterialPage("Apply for a call.");
  unrelated.sections[1].heading = "Another month costs 12 hours.";
  assert.ok(!buildSectionIntelligence(unrelated, tagPageDocument(unrelated)).material_lines.some((line) => line.type === "cost"));
  const independent = costMaterialPage("Sam reached 7M views. You are losing deals every month.");
  independent.sections[1].heading = "Client result";
  assert.deepEqual(buildSectionIntelligence(independent, tagPageDocument(independent)).material_lines.filter((line) => line.type === "cost")
    .map((line) => line.quote), ["You are losing deals every month."]);
});

for (const content of [
  "Client result:\nAnother month costs $500.",
  "Our client reports:\nAnother month costs 12 hours.",
  "Subscription price:\nAnother month costs $500.",
  "Client result:\r\n\r\n  Another month costs $500.",
  "Subscription price:\r\n\r\n  Another month costs 12 hours.",
]) {
  test(`Cost material keeps authoritative source attribution when extracting a child: ${content}`, () => {
    const page = costMaterialPage(content);
    [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
    page.text = page.sections.map((section) => section.content).join("\n\n");
    const tagged = tagPageDocument(page);
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A") &&
      (change.op === "EXTRACT" || change.op === "MOVE")));
    assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
    assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
  });
}

for (const cost of ["Another month costs $500.", "Another month costs 12 hours."]) {
  test(`standalone delay Cost retains its source quote: ${cost}`, () => {
    const page = costMaterialPage(cost);
    const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
    assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
  });
}

for (const content of [
  "Another month costs $500\nfor our client.",
  "Another month costs 12 hours\nfor another company.",
  "Another month costs you $500\nlast year.",
]) {
  test(`Cost source scope retains a trailing ownership or historical modifier: ${content}`, () => {
    const page = costMaterialPage(content);
    [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
    page.text = page.sections.map((section) => section.content).join("\n\n");
    const tagged = tagPageDocument(page);
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "EXTRACT"));
    assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "INSERT"));
    assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
    assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
  });
}

test("source binding distinguishes repeated Cost quotes under different attribution", () => {
  const cost = "Another month costs $500";
  const page = costMaterialPage(`${cost}\nSubscription price:\n${cost}.`);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
});

test("source binding preserves genuine loss alongside a rejected amount-only expenditure", () => {
  const cost = "You spend $500 and are wasting 12 hours every month.";
  const page = costMaterialPage(cost);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
});

test("independent proof and commitment source units do not erase preceding genuine Cost", () => {
  for (const following of ["7M views.", "Apply for a call."]) {
    const cost = "Another month costs $500";
    const page = costMaterialPage(`${cost}\n${following}`);
    [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
    page.text = page.sections.map((section) => section.content).join("\n\n");
    const tagged = tagPageDocument(page);
    assert.deepEqual(buildSectionIntelligence(page, tagged).material_lines.filter((line) => line.type === "cost")
      .map((line) => line.quote), [cost]);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "resolved");
    assert.ok(!output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
  }
});

test("an independent authority claim does not erase preceding genuine Cost", () => {
  const cost = "Another month costs $500";
  const page = costMaterialPage(`${cost}\nTrusted by 12 founders.`);
  [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
  page.text = page.sections.map((section) => section.content).join("\n\n");
  const tagged = tagPageDocument(page);
  assert.deepEqual(buildSectionIntelligence(page, tagged).material_lines.filter((line) => line.type === "cost")
    .map((line) => line.quote), [cost]);
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "resolved");
  assert.ok(!output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
});

test("a trailing historical modifier stays with its Cost rather than the following current loss", () => {
  const current = "You miss sales every month.";
  const page = costMaterialPage(`Another month costs you $500\nlast year\n${current}`);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [current]);
});

for (const content of [
  "Another month costs our client $500.",
  "Another month costs another company $500.",
  "Another month costs your client's team $500.",
  "It cost you $500 last year.",
  "It no longer costs you $500 every month.",
  "It used to cost you $500 every month.",
  "Another month costs.",
  "Client result: Sam stopped wasting time. Another month cost him $500 last year.",
]) {
  test(`unvalidated continuing-Cost wording cannot become material or resolve 3A: ${content}`, () => {
    const page = costMaterialPage(content);
    // Put the invalid material after the solution so upstream Cost tags cannot
    // hide the material-generation defect by suppressing initial 3A detection.
    [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
    page.text = page.sections.map((section) => section.content).join("\n\n");
    const tagged = tagPageDocument(page);
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(!output.changes.some((change) => change.rule_ids.includes("3A") &&
      (change.op === "EXTRACT" || change.op === "MOVE")));
    // Existing upstream C tags can harden INSERT to BRIEF. The supplied
    // historical-proof regression has no C tag and must retain INSERT.
    if (tagged[2].stage !== "Cost") {
      assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "INSERT"));
    }
    assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
    assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
  });
}

for (const link of ["and you allocate", "You allocate", "Your team allocates"]) {
  test(`independent newline-spanning expenditure frames retain their own validated material: ${link}`, () => {
    const first = "You spend\n12 hours every month on posts that get views without clients";
    const second = `${link}\n8 hours every month to clips that get views without leads.`;
    const page = costMaterialPage(`${first}\n${second}`);
    const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
    const costs = intelligence.material_lines.filter((line) => line.type === "cost");
    assert.deepEqual(costs.map((line) => line.quote), [first, second]);
    assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
  });
}

test("validated current Cost still follows the legitimate downstream MOVE and resolution path", () => {
  const page = costMaterialPage("Your team spends 12 hours every month on posts that get views without clients.");
  [page.sections[1].content, page.sections[2].content] = [page.sections[2].content, page.sections[1].content];
  page.text = page.sections.map((section) => section.content).join("\n\n");
  const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
  assert.ok(output.changes.some((change) => change.rule_ids.includes("3A") && change.op === "MOVE" && change.applied));
  assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "resolved");
  assert.ok(!output.collect.some((item) => item.rule_id === "3A"));
});

for (const content of [
  "You have stopped wasting time.",
  "You have stopped losing deals.",
  "Your team has stopped losing deals.",
  "You wasted 12 hours last year.",
  "You were losing deals last year.",
]) {
  test(`ineligible Cost material cannot be extracted or falsely resolve 3A: ${content}`, () => {
    const page = costMaterialPage(content);
    const tagged = tagPageDocument(page);
    const intelligence = buildSectionIntelligence(page, tagged);
    assert.equal(intelligence.material_lines.filter((line) => line.type === "cost").length, 0);
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1);
    const output = runRecommendedSequenceEngine(page, DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION);
    assert.ok(output.breaks.some((candidate) => candidate.rule_id === "3A" && candidate.status === "confirmed"));
    assert.ok(!output.changes.some((change) => change.op === "EXTRACT" && change.rule_ids.includes("3A")));
    assert.ok(output.changes.some((change) => change.op === "INSERT" && change.rule_ids.includes("3A")));
    assert.ok(output.collect.some((item) => item.rule_id === "3A" && item.item === "cost_line"));
    assert.equal(output.verification.findings.find((finding) => finding.rule_id === "3A")?.outcome, "still_present");
  });
}

for (const content of [
  "Our client is losing deals every month.",
  "Your client's team is wasting 12 hours every month.",
  "You are no longer losing deals.",
  "You have ceased wasting 12 hours every month.",
  "You lost deals previously.",
  "You spend $500.",
  "12 hours",
  "$500",
  "197K to 700K followers in under 6 months",
]) {
  test(`Cost material requires more than external, historical, resolved or numeric cues: ${content}`, () => {
    const page = costMaterialPage(content);
    const tagged = tagPageDocument(page);
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    const costTagged = tagged.map((section, index) => index === 1 ? { ...section, stage: "Cost" as const } : section);
    assert.ok(!buildSectionIntelligence(page, costTagged).material_lines.some((line) => line.type === "cost"),
      "A section-level Cost label cannot independently qualify its material");
  });
}

for (const content of [
  "You are losing deals every month.",
  "You are wasting 12 hours every month on content that gets views but no clients.",
  "You have not stopped losing deals.",
  "Losing deals to less qualified competitors.",
  "Your team spends 12 hours every month on posts that get views but no clients.",
  "You devote 8 hours each week to clips that get views but no sales.",
  "Your team allocates $500 every month to ads that get views without leads.",
  "You spend 30 minutes on posts that get views but no clients.",
  "Another month costs 12 hours and $2,000.",
  "Another week without clients: $12k gone.",
  "Staying the same costs you $2,000 every month.",
  "You spend 12 hours every month\ncreating posts that get views but no clients.",
  "You spend\n12 hours every month creating posts that get views but no clients.",
]) {
  test(`current visitor Cost remains available as material: ${content}`, () => {
    const page = costMaterialPage(content);
    const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
    assert.ok(intelligence.material_lines.some((line) => line.source_section_id === "section-2" && line.type === "cost"));
    assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
  });
}

for (const cost of [
  "You are losing deals every month.",
  "You spend 12 hours every month on posts that get views but no clients.",
  "Staying the same costs you $2,000 every month.",
]) {
  test(`mixed Proof preserves genuine Cost material and excludes resolved neighbouring lines: ${cost}`, () => {
    const proof = "Client result: One founder grew from $0 to $24k in 90 days and reached 7M views.";
    const historical = "You have stopped wasting time.";
    const page = costMaterialPage(`${proof}\n${cost}\n${historical}`);
    const tagged = tagPageDocument(page);
    assert.equal(tagged[1].stage, "Proof");
    const intelligence = buildSectionIntelligence(page, tagged);
    assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
    assert.ok(intelligence.material_lines.some((line) => line.type === "result" && line.quote === proof));
    assert.deepEqual(validateSectionIntelligenceResult(intelligence), []);
  });
}

test("resource context cannot lend Cost to unrelated proof or resolved loss across newlines", () => {
  const cost = "You spend 12 hours every month on posts that get views but no clients";
  const proof = "Sam reached 7M views in 90 days";
  const resolved = "You have stopped wasting time";
  const page = costMaterialPage(`${cost}\n${proof}\n${resolved}`);
  const intelligence = buildSectionIntelligence(page, tagPageDocument(page));
  assert.deepEqual(intelligence.material_lines.filter((line) => line.type === "cost").map((line) => line.quote), [cost]);
});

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
