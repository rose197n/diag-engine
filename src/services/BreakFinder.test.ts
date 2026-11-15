import assert from "node:assert/strict";
import test from "node:test";

import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { DECISION_SEQUENCE } from "../domain/diagnosis/DecisionSequence.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { breakFinderRuleIds, findDecisionBreakCandidates } from "./BreakFinder.js";
import { tagPageDocument, type TaggedSection } from "./SectionTagger.js";
import { buildSectionIntelligence } from "./SectionIntelligence.js";
import { lookupAnchor } from "./AnchorResolver.js";

test("detects decision breaks when outcome and proof arrive before the required sequence", () => {
  const page: PageDocument = {
    title: "Bad sequence",
    text: "Learn the framework. Book a call. We got one client to $30k.",
    coverage: "full",
    wordCount: 14,
    errors: [],
    sections: [
      { index: 1, content: "Learn the framework" },
      { index: 2, content: "One client got to $30k in 90 days" },
      { index: 3, content: "Book a strategy call now" },
    ],
  };

  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: "One client got to $30k in 90 days", stage: "Proof", confidence: "high" },
    { sectionIndex: 2, content: "Learn the framework", stage: "Mechanism", confidence: "medium" },
    { sectionIndex: 3, content: "Book a strategy call now", stage: "Ask", confidence: "high" },
  ];

  const breaks = findDecisionBreakCandidates(page, tagged);
  const ruleIds = breaks.map((candidate) => candidate.rule_id);

  assert.ok(!ruleIds.includes("1A"), "Proof and mechanism alone do not meet the locked 1A condition");
  assert.ok(ruleIds.includes("6A"));
  assert.ok(breaks.length > 0);
  assert.ok(breaks.every((candidate) => candidate.quote.length > 0));
});

test("returns no break candidates when the page sequence is healthy", () => {
  const page: PageDocument = {
    title: "Healthy sequence",
    text: "You post. You get views. Nobody buys. This is the problem. Another month costs 12 hours. The longer it continues, the worse it gets. We use a framework. One founder grew from $0 to $24k in 90 days. The program is $1,497 and one new client covers the price. Book a call. After booking, you will receive a confirmation and the free first call lasts 30 minutes.",
    coverage: "full",
    wordCount: 48,
    errors: [],
    sections: [
      { index: 1, content: "You post. You get views. Nobody buys." },
      { index: 2, content: "Another month costs 12 hours and $2,000 in lost revenue." },
      { index: 3, content: "The longer it continues, the worse it gets." },
      { index: 4, content: "We use a 3-step framework that maps the problem to the fix." },
      { index: 5, content: "One founder grew from $0 to $24k in 90 days." },
      { index: 6, content: "The program is $1,497 and one new client covers the price." },
      { index: 7, content: "Book a strategy call now." },
      { index: 8, content: "After booking, you will receive a confirmation and the free first call lasts 30 minutes." },
    ],
  };

  const tagged: TaggedSection[] = [
    { sectionIndex: 1, content: "You post. You get views. Nobody buys.", stage: "Recognition", confidence: "high" },
    { sectionIndex: 2, content: "Another month costs 12 hours and $2,000 in lost revenue.", stage: "Cost", confidence: "high" },
    { sectionIndex: 3, content: "The longer it continues, the worse it gets.", stage: "Consequence", confidence: "high" },
    { sectionIndex: 4, content: "We use a 3-step framework that maps the problem to the fix.", stage: "Mechanism", confidence: "high" },
    { sectionIndex: 5, content: "One founder grew from $0 to $24k in 90 days.", stage: "Proof", confidence: "high" },
    { sectionIndex: 6, content: "The program is $1,497 and one new client covers the price.", stage: "Result and price", confidence: "high" },
    { sectionIndex: 7, content: "Book a strategy call now.", stage: "Ask", confidence: "high" },
    { sectionIndex: 8, content: "After booking, you will receive a confirmation and the free first call lasts 30 minutes.", stage: "Ask", confidence: "high" },
  ];

  const breaks = findDecisionBreakCandidates(page, tagged);
  assert.deepEqual(breaks, []);
});

test("returns no break candidates when the page is unreadable or the evidence is missing", () => {
  const page: PageDocument = {
    title: "Unreadable",
    text: "",
    coverage: "not_read",
    wordCount: 0,
    errors: ["Page could not be read."],
    sections: [],
  };

  const breaks = findDecisionBreakCandidates(page, []);
  assert.deepEqual(breaks, []);
});

interface RuleFixtureSection {
  stage: DecisionStage;
  content: string;
}

interface RuleFixture {
  id: (typeof breakFinderRuleIds)[number];
  breaking: RuleFixtureSection[];
  passing: RuleFixtureSection[];
  humanCheck?: boolean;
}

function runRuleFixture(sections: RuleFixtureSection[]) {
  const tagged: TaggedSection[] = sections.map((section, index) => ({
    ...section,
    sectionIndex: index + 1,
    confidence: "high",
  }));
  const page: PageDocument = {
    title: "Rule fixture",
    text: sections.map((section) => section.content).join(" "),
    coverage: "full",
    wordCount: sections.map((section) => section.content.split(/\s+/).length).reduce((total, count) => total + count, 0),
    errors: [],
    sections: sections.map((section, index) => ({ index: index + 1, content: section.content })),
  };

  return findDecisionBreakCandidates(page, tagged);
}

function detectPage(contents: string[]) {
  const text = contents.join("\n");
  const page: PageDocument = {
    title: "Break detection regression",
    text,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
    coverage: "full",
    wordCount: text.split(/\s+/).length,
    errors: [],
  };
  const tagged = tagPageDocument(page);
  return { page, tagged, breaks: findDecisionBreakCandidates(page, tagged) };
}

test("fallback Recognition labels and unrelated solution material do not create 1A", () => {
  const result = detectPage([
    "Sam Zia",
    "Email",
    "Last name",
    "Our platform uses a three-step framework.",
    "Client result: exceptional growth.",
  ]);
  assert.ok(result.tagged.slice(0, 3).every((section) => section.stage === "Recognition" && section.confidence === "low"));
  assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "1A" || candidate.rule_id === "1C"));
});

test("1A requires context beyond brand names, labels, metrics, and procedural contrast words", () => {
  for (const content of [
    "Versus Gravity",
    "Versus Studio",
    "Revenue versus profit",
    "16% versus 42%",
    "Founder story",
    "Positioning",
    "Form field: alternative contact",
    "Email instead of phone",
    "Complete the form rather than booking twice.",
    "Our platform asks for email instead of phone.",
    "We use a form instead of other options.",
    "This field is used instead of other options.",
    "I read every application before the call, so we spend it on your account instead of on introductions.",
  ]) {
    for (const contents of [[content], [content, "You post. Nobody buys."]]) {
      assert.ok(!detectPage(contents).breaks.some((candidate) => candidate.rule_id === "1A"), content);
    }
  }
});

test("a topical positioning statement is not a 1A assertion about an offer", () => {
  for (const content of ["Positioning works.", "Our positioning works.", "Positioning works for our system."]) {
    assert.ok(!detectPage([content]).breaks.some((candidate) => candidate.rule_id === "1A"), content);
  }
  const comparison = "Our system works, unlike alternatives.";
  const candidate = detectPage([comparison]).breaks.find((candidate) => candidate.rule_id === "1A");
  assert.equal(candidate?.quote, comparison);
});

test("1A preserves actual comparison, positioning, and founder narrative before Recognition", () => {
  for (const content of [
    "Unlike alternatives, our system maps the bottleneck.",
    "Compared with traditional agencies, we map each pain to its fix.",
    "Instead of offering motivational shortcuts, the masterclass provides a framework.",
    "Our positioning is different from other options.",
    "Our founder story explains why we built this system.",
    "Why we built this system: we started with a broken process.",
    "Why I started: I left my agency to build this program.",
  ]) {
    const { breaks } = detectPage(["A calendar full of qualified calls.", content, "You post. Nobody buys."]);
    const candidate = breaks.find((candidate) => candidate.rule_id === "1A");
    assert.equal(candidate?.quote, content);
    assert.match(candidate?.position ?? "", /^Section 2 /);
  }
});

test("fallback R cannot establish Recognition or hide positioning before genuine Recognition", () => {
  const result = detectPage([
    "Welcome aboard.",
    "Our positioning is different from other options.",
    "You post. Nobody buys.",
  ]);
  assert.equal(result.tagged[0].confidence, "low");
  assert.equal(result.tagged[1].stage, "Recognition");
  assert.equal(result.tagged[1].confidence, "low");
  const recognitionBreaks = result.breaks.filter((candidate) => candidate.rule_id === "1A" || candidate.rule_id === "1C");
  assert.deepEqual(recognitionBreaks.map((candidate) => candidate.rule_id), ["1A"]);
  assert.equal(recognitionBreaks[0].quote, "Our positioning is different from other options.");
  assert.match(recognitionBreaks[0].position, /^Section 2 /);
});

test("1A and 1C use distinct Recognition/Cost intervals, including absent boundaries", () => {
  const story = "Our founder story explains why we built this system.";
  const recognition = "You post. Nobody buys.";
  const cost = "Another month costs 12 hours.";
  for (const [contents, expected] of [
    [[story, recognition, cost], ["1A"]],
    [[story], ["1A"]],
    [[recognition, story, cost], ["1C"]],
    [[recognition, story], ["1C"]],
    [[recognition, cost, story], []],
    [[story, recognition, "Unlike alternatives, we map the bottleneck.", cost], ["1A", "1C"]],
  ] as Array<[string[], string[]]>) {
    const result = detectPage(contents).breaks.filter((candidate) => candidate.rule_id === "1A" || candidate.rule_id === "1C");
    assert.deepEqual(result.map((candidate) => candidate.rule_id), expected, contents.join("\n"));
  }
});

test("a confident R tag or visitor pronoun alone is not Recognition evidence", () => {
  for (const content of ["We help you build your business.", "You will generate qualified leads.", "Your success starts here."]) {
    const result = runRuleFixture([
      { stage: "Recognition", content },
      { stage: "Mechanism", content: "Our founder story explains why we built this system." },
    ]);
    assert.ok(result.some((candidate) => candidate.rule_id === "1A"), content);
    assert.ok(!result.some((candidate) => candidate.rule_id === "1C"), content);
  }
});

test("Recognition evidence in a mixed section counts even when the primary tag differs", () => {
  const result = runRuleFixture([
    { stage: "Mechanism", content: "You keep posting but nobody buys. Our founder story explains why we built this system." },
    { stage: "Cost", content: "Another month costs 12 hours." },
  ]);
  assert.ok(!result.some((candidate) => candidate.rule_id === "1A"));
  const story = result.find((candidate) => candidate.rule_id === "1C");
  assert.equal(story?.quote, "Our founder story explains why we built this system.");
  assert.match(story?.position ?? "", /^Section 1 /);

  const mixedCost = runRuleFixture([
    { stage: "Cost", content: "You keep posting but nobody buys. Our founder story explains why we built this system. Another month costs 12 hours." },
  ]);
  assert.ok(mixedCost.some((candidate) => candidate.rule_id === "1C"));
});

test("positioning and Recognition in one sentence follow their actual order", () => {
  const before = runRuleFixture([
    { stage: "Recognition", content: "Unlike alternatives, you keep posting but nobody buys." },
  ]);
  assert.deepEqual(before.filter((candidate) => ["1A", "1C"].includes(candidate.rule_id)).map((candidate) => candidate.rule_id), ["1A"]);
  const after = runRuleFixture([
    { stage: "Recognition", content: "You keep posting but nobody buys, unlike alternatives." },
  ]);
  assert.deepEqual(after.filter((candidate) => ["1A", "1C"].includes(candidate.rule_id)).map((candidate) => candidate.rule_id), ["1C"]);
});

test("T11 outcome-only hero needs no particular outcome verb", () => {
  const result = detectPage([
    "A calendar full of qualified calls.",
    "You post. Nobody buys.",
    "Another month costs 12 hours.",
    "Book a strategy call now.",
  ]);
  assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "1A" || candidate.rule_id === "8A"));
});

test("T13 CTA before Recognition is 8A without manufacturing a 1A hero break", () => {
  for (const contents of [
    ["A calendar full of qualified calls.", "Book a strategy call now.", "You post. Nobody buys."],
    ["A calendar full of qualified calls. Book a strategy call now. You post. Nobody buys."],
    ["Book a strategy call now. You post. Nobody buys. Another month costs 12 hours."],
    ["A calendar full of qualified calls. Book a strategy call now. You post. Nobody buys. Another month costs 12 hours."],
    ["A calendar full of qualified calls.", "Book a strategy call now."],
  ]) {
    const result = detectPage(contents).breaks;
    assert.ok(result.some((candidate) => candidate.rule_id === "8A"), contents.join("\n"));
    assert.ok(!result.some((candidate) => candidate.rule_id === "1A"), contents.join("\n"));
  }
});

test("Recognition before a CTA inside the hero passes while navigation does not count as a CTA", () => {
  for (const contents of [
    ["A calendar full of qualified calls. You post. Nobody buys. Book a strategy call now."],
    ["Navigation menu: Book a call.", "You post. Nobody buys.", "Book a strategy call now."],
    ["A calendar full of qualified calls.", "You keep posting; book a strategy call now."],
  ]) {
    assert.ok(!detectPage(contents).breaks.some((candidate) => candidate.rule_id === "8A"), contents.join("\n"));
  }
});

test("detection returns every candidate before selection, including filtered verification checks", () => {
  const { page, tagged, breaks } = detectPage([
    "This is the problem. Only 8 members.",
    "Overthinking, procrastination, imposter syndrome.",
    "Our process uses a three-step framework.",
    "Book a strategy call now.",
  ]);
  assert.ok(breaks.length > 4);
  assert.ok(breaks.some((candidate) => candidate.rule_id === "3A" && candidate.position.startsWith("Section 3 ")));
  assert.deepEqual(findDecisionBreakCandidates(page, tagged, ["3A", "8C"]).map((candidate) => candidate.rule_id), ["3A", "8C"]);
  assert.deepEqual(findDecisionBreakCandidates(page, tagged, breakFinderRuleIds), breaks);
});

test("3A keeps a valid Cost-before-solution pass when Recognition appears again later", () => {
  const result = detectPage([
    "You post. Nobody buys.",
    "Another month costs 12 hours.",
    "Our system maps the workflow.",
    "You keep posting but nobody buys.",
  ]);
  assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"));
});

test("3A ignores fallback R labels between a valid cost line and the solution", () => {
  const result = detectPage([
    "You post. Nobody buys.",
    "Another month costs 12 hours.",
    "Trusted by",
    "Email",
    "Our system maps the workflow.",
  ]);
  assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"));
});

test("3A excludes the live hero text and intervening proof from the solution boundary", () => {
  const hero = "I install the organic engine behind founders doing $100k+ per month that turns content into calls.";
  const solution = "Our system maps the workflow.";
  const passing = detectPage([
    hero,
    "You post. Nobody buys.",
    "One founder grew from $0 to $24k in 90 days.",
    "Another month costs 12 hours.",
    solution,
  ]);
  assert.equal(passing.tagged[0].stage, "Proof");
  assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"));

  const breaking = detectPage([hero, "You post. Nobody buys.", solution]);
  const candidate = breaking.breaks.find((candidate) => candidate.rule_id === "3A");
  assert.equal(candidate?.quote, solution);
  assert.match(candidate?.position ?? "", /^Section 3 /);
});

test("3A requires a solution introduction rather than proof, price, CTA, or a niche label", () => {
  for (const content of [
    "Versus GravityCalisthenics coaches",
    "One founder grew from $0 to $24k in 90 days.",
    "The program is $497.",
    "Book a strategy call now.",
    "One founder grew from $0 to $24k in 90 days after joining our program.",
    "Book a call to learn about the program.",
  ]) {
    const result = detectPage(["Hello.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A recognizes mixed solution evidence despite a primary Price, Proof, or Ask tag", () => {
  const cases: Array<{ content: string; primary: DecisionStage }> = [
    { content: "Our program is $497 and includes a practical framework.", primary: "Result and price" },
    { content: "Price: $497. Our framework maps each pain to a repair.", primary: "Result and price" },
    { content: "Founder case study: our program includes personal coaching and daily practice.", primary: "Proof" },
    { content: "Founder case study: our system maps each missed follow-up to a repair.", primary: "Proof" },
    { content: "Book a call now. Schedule your place. Our product automates your follow-up.", primary: "Ask" },
    { content: "Book a call now. Schedule your place. Our system maps the workflow.", primary: "Ask" },
    { content: "Book a call now. Schedule your place. Step 1: Our program audits your workflow. Step 2: Our program repairs your workflow.", primary: "Ask" },
  ];
  for (const { content, primary } of cases) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.tagged[1].stage, primary, content);
    const candidate = breaking.breaks.find((candidate) => candidate.rule_id === "3A");
    assert.equal(candidate?.quote, content);
    assert.match(candidate?.position ?? "", /^Section 2 /);

    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A recognizes both description orders in mixed Price, Proof, and Ask solution sections", () => {
  const cases: Array<{ prefix: string; primary: DecisionStage }> = [
    { prefix: "Price: $497.", primary: "Result and price" },
    { prefix: "Founder case study.", primary: "Proof" },
    { prefix: "Book a call now. Schedule your place.", primary: "Ask" },
  ];
  for (const { prefix, primary } of cases) {
    for (const description of ["Our framework maps each pain to a repair.", "We use a three-step framework."]) {
      const content = `${prefix} ${description}`;
      const breaking = detectPage(["You post. Nobody buys.", content]);
      assert.equal(breaking.tagged[1].stage, primary, content);
      const intelligence = buildSectionIntelligence(breaking.page, breaking.tagged);
      assert.equal(lookupAnchor(intelligence.sections, "FIRST_SOLUTION")?.section_id, "section-2", content);
      const candidate = breaking.breaks.find((candidate) => candidate.rule_id === "3A");
      assert.equal(candidate?.quote, content);
      assert.match(candidate?.position ?? "", /^Section 2 /);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
    }
  }
});

test("3A excludes client usage and result stories from reverse solution evidence", () => {
  for (const content of [
    "One founder uses our program and grew from $0 to $24k in 90 days.",
    "A customer uses our system and grew from $0 to $24k in 90 days.",
    "One founder uses a three-step framework and grew from $0 to $24k in 90 days.",
    "Founder case study: a client uses our program.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.tagged[1].stage, "Proof", content);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A does not attach a client-subject verb to a program mentioned as a usage object", () => {
  for (const content of [
    "One founder joined our program, works with 12 clients and grew from $0 to $24k in 90 days.",
    "One founder uses our program and works with 12 clients.",
    "A customer joined our platform, works with 12 clients and grew from $0 to $24k in 90 days.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.tagged[1].stage, "Proof", content);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A rejects coordinated client actions regardless of the preceding usage verb", () => {
  for (const content of [
    "A client joined our program and works with 12 clients.",
    "A client completed our program and works with 12 clients.",
    "A client tried our program and works with 12 clients.",
    "A client finished our practical program and now works with 12 clients.",
    "A client attended the course, works with 12 clients and grew from $0 to $24k.",
    "A customer subscribed to our platform and now uses a larger team.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const result = detectPage(["You post. Nobody buys.", `${prefix}${content}`]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), `${prefix}${content}`);
    }
  }
});

test("3A keeps intervening modifiers inside the client's coordinated action", () => {
  for (const content of [
    "A client completed our program last year and works with 12 clients.",
    "A client tried our program recently and now works with 12 clients.",
    "A client completed our program at her own pace and works with 12 clients.",
    "A client finished our program with a mentor and now works with 12 clients.",
    "A client completed our program independently but still works with 12 clients.",
    "A client completed our program without outside assistance, then works with 12 clients.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const contentWithContext = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", contentWithContext]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), contentWithContext);
    }
  }
});

test("3A does not treat noun-phrase complements as descriptive verbs", () => {
  for (const content of [
    "A client completed our program without extra help, then works with 12 clients.",
    "A client completed our program without help, then works with 12 clients.",
    "A client completed our program with some help, then works with 12 clients.",
    "A client completed our program without detailed maps, then works with 12 clients.",
    "A client completed our program after several turns, then works with 12 clients.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A classifies open-vocabulary modifiers before nominal cue words", () => {
  for (const content of [
    "A client completed our program without expert help, then works with 12 clients.",
    "A client completed our program without specialist help, then works with 12 clients.",
    "A client completed our program without skilled help, then works with 12 clients.",
    "A client completed our program without professional help, then works with 12 clients.",
    "A client completed our program without professional maps, then works with 12 clients.",
    "A client completed our program without detailed maps, then works with 12 clients.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A distinguishes completed noun phrases from adjective modifiers before predicates", () => {
  for (const content of [
    "Our program designed by a professional works with your existing tools.",
    "Our program designed by an expert works with your existing tools.",
    "Our program designed by a committed professional works with your existing tools.",
    "Our program supported by a professional helps you follow up.",
    "Our services supported by a professional help you follow up.",
    "Our program designed by a professional maps your workflow.",
    "Our program runs without professional help and works with your existing tools.",
    "Our program runs without expert help and works with your existing tools.",
    "Our program with professional help can automate your workflow.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A retains predicates after definite and indefinite completed noun phrases", () => {
  for (const content of [
    "Our program designed by the professional works with your existing tools.",
    "Our program designed by a professional works with your existing tools.",
    "Our program designed by an expert works with your existing tools.",
    "Our program designed by the experienced professional works with your existing tools.",
    "Our program designed by the professional works with your existing tools and reduces delays.",
    "Our program with the professional works with your existing tools and reduces delays.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A keeps complements attached to nominal cues before client coordination", () => {
  for (const content of [
    "A client completed our program without expert maps with captions, then works with 12 clients.",
    "A client completed our program without expert maps of local areas, then works with 12 clients.",
    "A client completed our program without expert maps for each route, then works with 12 clients.",
    "A client completed our program without expert maps with captions of local areas, then works with 12 clients.",
    "A client completed our program without the expert maps with captions, then works with 12 clients.",
    "A client completed our program without professional maps with captions, then works with 12 clients.",
    "A client completed our program without expert help with setup, then works with 12 clients.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A gives completed nominal object phrases precedence over agreement without coordination", () => {
  for (const content of [
    "A client completed our program without the professional maps.",
    "A client completed our program without expert maps with captions.",
    "A client completed our program without the detailed maps of local areas.",
    "A client completed our program without specialist maps for each route.",
    "A client completed our program without expert turns of phrase.",
    "A client completed our program without the valuable offers.",
    "A client completed our program without professional help.",
    "A client completed our program without expert maps with captions, ready for the next project.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A preserves nominal product-object phrases across temporal adjuncts", () => {
  for (const content of [
    "A client completed our program without expert maps yesterday.",
    "A client completed our program without expert maps recently.",
    "A client completed our program without expert maps last year.",
    "A client completed our program without expert maps earlier this month.",
    "A client completed our program without expert maps a long time ago.",
    "A client completed our program without expert maps at midnight.",
    "A client completed our program without the professional maps last week.",
    "A client completed our program without expert maps with captions yesterday.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A recognizes the product subject inside reported content clauses", () => {
  for (const content of [
    "A client says our program designed by a professional works with your existing tools.",
    "A client reports our program designed by the professional works with your existing tools.",
    "A founder confirmed our program supported by a professional helps you follow up.",
    "A client told us our program designed by an expert works with your existing tools.",
    "A customer explains our framework maps each pain to a repair.",
    "A member notes our services help you follow up.",
    "A client discovered that our program designed by a professional works with your existing tools.",
    "A client reports our program launched last year and works with your existing tools.",
    "A client says our program works with your existing tools and reduces delays.",
    "A client reports that we use a three-step framework.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A retains embedded product subjects through completed prepositional modifiers", () => {
  for (const content of [
    "A client says our program with expert support works with your existing tools.",
    "A customer reports our program with professional coaching works with your existing tools.",
    "A founder confirms our system for independent teams maps your workflow.",
    "A client explains our program under specialist supervision works with your existing tools.",
    "A member notes our program with ongoing support for your team works with your existing tools.",
    "A client says our program with expert help works with your existing tools.",
    "A client reports our program for founders works with your existing tools.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A resolves modifier heads from the attached predicate rather than suffixes", () => {
  const cases = [
    { content: "A client reports our program without detailed street maps yesterday.", solution: false },
    { content: "A customer mentions our system without annotated route maps recently.", solution: false },
    { content: "A client says our program with support works with your existing tools.", solution: true },
    { content: "A client says our program with a professional works with your existing tools.", solution: true },
    { content: "A founder explains our framework with guidance maps each pain to a repair.", solution: true },
    { content: "A customer confirms our program with the specialist works with your existing tools.", solution: true },
  ];
  for (const { content, solution } of cases) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.equal(result.breaks.some((candidate) => candidate.rule_id === "3A"), solution, input);
      if (solution) {
        const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", input]);
        assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), input);
      }
    }
  }
});

test("3A gives relative clauses their own subject scope and restores the parent scope", () => {
  for (const content of [
    "Our program, whose students work with 12 clients, has many alumni.",
    "Our platform, which customers use each day, has many fans.",
    "Our program, where students work with 12 clients, has many alumni.",
    "Our program, whose students, as a group, work with 12 clients, has many alumni.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of [
    "Our program, whose students work with 12 clients, includes personal coaching.",
    "Our platform, which customers use each day, automates follow-up.",
    "Our program, which includes personal coaching, works with your existing tools.",
    "A client joined our program, which includes personal coaching.",
  ]) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A resolves compound nominal heads independently of the attaching preposition", () => {
  for (const content of [
    "Use cases for our platform.",
    "Work samples from our program.",
    "Work examples in our program.",
    "Use-case examples for our framework.",
    "A client reports use cases for our platform.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of ["Use our framework to qualify leads.", "Our program works with our platform.", "We use examples from our framework.", "We use a mix of services."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A resolves noun objects and adjuncts from word roles rather than suffixes", () => {
  for (const content of [
    "A client says our program with support automates assembly.",
    "A customer reports our platform with guidance maps supply.",
    "A founder confirms our program with support includes assembly.",
    "A client says our program with support automates local assembly.",
    "A client says our program with support automates assembly daily.",
  ]) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of [
    "A client reports our program without detailed street maps recently.",
    "A client reports our program without detailed street maps particularly recently.",
    "A client reports our program without detailed street maps last week.",
    "A client reports our program without detailed street maps yesterday.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A preserves comma-separated nominal modifiers while retaining clause boundaries", () => {
  for (const owner of ["Our small, family-owned company’s", "Our young, privately held agency's", "Our small, independent, family-owned company’s"]) {
    const introduction = `${owner} program is a six-week course for qualifying leads.`;
    const breaking = detectPage(["You post. Nobody buys.", introduction]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);

    const testimonial = `A client completed ${owner.toLowerCase()} program and works with 12 clients.`;
    const result = detectPage(["You post. Nobody buys.", testimonial]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), testimonial);
  }
  const introduction = "A founder joined last year, our program is a six-week course for qualifying leads.";
  assert.equal(detectPage(["You post. Nobody buys.", introduction]).breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
  const testimonial = "A client completed Acme’s program, works with 12 clients.";
  assert.ok(!detectPage(["You post. Nobody buys.", testimonial]).breaks.some((candidate) => candidate.rule_id === "3A"));
});

test("3A does not attach a possessed subject's predicate to its product possessor", () => {
  for (const content of [
    "Our program’s students work with 12 clients.",
    "Our platform's customers work with 12 clients.",
    "Our course’s graduates work with 12 clients.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of [
    "Our program is a six-week course for qualifying leads.",
    "Our company’s program works with your existing tools.",
    "Our program’s framework maps each pain to a repair.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A rejects compound nominal heads before of while preserving verbal object phrases", () => {
  for (const content of [
    "Use cases of our platform.",
    "Work samples of our program.",
    "Use-case examples of our framework.",
    "A client reports use cases of our platform.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of ["We use examples of our framework.", "We use a mix of services.", "We use our complete range of services."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A accepts ordinary bare objects across predicate cues without promoting adjuncts", () => {
  for (const content of [
    "A client says our program with support maps workflows.",
    "A customer reports our program with guidance offers coaching.",
    "A founder confirms our program with support uses exercises.",
    "A client explains our platform with guidance connects teams.",
    "A member states our method with support turns problems into solutions.",
    "A client says our program with support maps yesterday’s workflows.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
  for (const content of [
    "A client reports our program without detailed street maps yesterday.",
    "A client reports our program without detailed street maps recently.",
    "A client reports our program without detailed street maps last week.",
    "A client reports our program without detailed street maps 2 days ago.",
    "A client reports our program without detailed street maps a long time ago.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A keeps compound and adjectival possessor modifiers outside predicate evidence", () => {
  for (const owner of ["Our small family-owned company’s", "Our large employee-owned agency's", "Our small established company’s", "Our small well-established Orion’s"]) {
    const introduction = `${owner} program is a six-week course for qualifying leads.`;
    const breaking = detectPage(["You post. Nobody buys.", introduction]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);

    const testimonial = `A client completed ${owner.toLowerCase()} program and works with 12 clients.`;
    const result = detectPage(["You post. Nobody buys.", testimonial]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), testimonial);
  }
  const testimonial = "A full-time client recently completed Acme’s program and works with 12 clients.";
  assert.ok(!detectPage(["You post. Nobody buys.", testimonial]).breaks.some((candidate) => candidate.rule_id === "3A"));
});

test("3A preserves reverse predicates through phrase-level author subject modifiers", () => {
  for (const content of [
    "We as a team use a three-step framework.",
    "We in our work use a three-step framework.",
    "We with our in-house team use a three-step framework.",
    "We as an agency consistently use a three-step framework.",
    "A client reports that we as a team use a three-step framework.",
  ]) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of ["A client with a team uses our program.", "A client reports use cases of our platform."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A keeps prepositional product mentions attached to the client subject", () => {
  for (const content of [
    "A client from our program works with 12 clients.",
    "A founder in our course works with 12 clients.",
    "A customer of our platform works with 12 clients.",
    "A client with our program works with 12 clients.",
    "A client from Acme’s program works with 12 clients.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of [
    "A client reports our program works with your existing tools.",
    "A client from our program, which includes personal coaching.",
    "Our program with expert support works with your existing tools.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A follows prepositional material through coordinated nominal heads", () => {
  for (const content of [
    "Uses for and benefits of our program.",
    "Works from and examples of our program.",
    "Uses in daily practice and benefits of our platform.",
    "Uses with and limitations of our services.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of ["We use a mix of services.", "We consistently use a three-step framework.", "Our program works with our platform."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A recognizes bare-plural offer complements without accepting predicative proof", () => {
  for (const content of [
    "Our services are managed follow-up services.",
    "Our modules are self-paced courses for qualifying leads.",
    "Our features are integrated workflow tools.",
    "A client reports our services are managed follow-up services.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
  for (const content of ["Our services are popular with platforms.", "Our modules are trusted by founders with programs.", "The program is $497."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A supports bare objects of embedded action predicates without promoting nominal cues", () => {
  for (const content of [
    "A client says our program with support automates follow-up.",
    "A customer reports our program with guidance provides coaching.",
    "A founder confirms our program with support includes exercises.",
    "A client explains our platform with guidance contains resources.",
    "A member states our program with support delivers training.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
  for (const content of [
    "A client reports our program without detailed street maps yesterday.",
    "A client completed our program without expert help recently.",
    "A client uses our program with support and works with 12 clients.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A includes nominal modifiers in possessive subjects without absorbing client actions", () => {
  for (const owner of ["Our new company’s", "Our established coaching agency's", "Our newly formed company’s", "Our growing support team’s"]) {
    const introduction = `${owner} program is a six-week course for qualifying leads.`;
    const breaking = detectPage(["You post. Nobody buys.", introduction]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);

    const object = `A client completed ${owner.toLowerCase()} program and works with 12 clients.`;
    const result = detectPage(["You post. Nobody buys.", object]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), object);
  }
  for (const content of [
    "A client completed Acme’s program and works with 12 clients.",
    "A client recently completed North Star’s program and works with 12 clients.",
    "Our newly established Acme’s program is a six-week course for qualifying leads.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.some((candidate) => candidate.rule_id === "3A"), content.startsWith("Our"), content);
  }
});

test("3A rejects full coordinated nominal of constructions while preserving verbal objects", () => {
  for (const content of [
    "Uses and benefits of our program.",
    "Uses, benefits and limitations of our platform.",
    "Uses & benefits of our program.",
    "Works or examples of our program.",
    "Uses as well as benefits of our services.",
    "A client reports uses and benefits of our program.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of ["We use a mix of services.", "We use a mix of services.", "We use and maintain a three-step framework."]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
  }
});

test("3A distinguishes possessive product objects from possessive product subjects", () => {
  for (const [owner, pageOwned] of [
    ["Acme’s", false], ["Orion's", false], ["North Star’s", false],
    ["the clients’", false], ["my client’s", false],
    ["our company’s", true], ["our agency’s", true],
  ] as const) {
    const testimonial = `A client completed ${owner} program and works with 12 clients.`;
    const result = detectPage(["You post. Nobody buys.", testimonial]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), testimonial);

    const introduction = `${owner} program works with your existing tools.`;
    const breaking = detectPage(["You post. Nobody buys.", introduction]);
    assert.equal(breaking.breaks.some((candidate) => candidate.rule_id === "3A"), pageOwned, introduction);

    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
  }
});

test("3A recognizes copular product descriptions without promoting price or client predicates", () => {
  for (const content of [
    "Our program is a six-week course for qualifying leads.",
    "Our tool is a managed platform for follow-up.",
    "Our services are a managed follow-up service.",
    "A client confirms our program is a six-week course for qualifying leads.",
    "Our program is a $497 course for qualifying leads.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);
      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
  for (const content of [
    "The program is $497.",
    "Our program is popular with clients.",
    "A client completed our program and is now a course creator.",
    "A client who completed our program is a course creator.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A recognizes adverb-modified reverse introductions and preserves client exclusions", () => {
  for (const content of [
    "We consistently use a three-step framework.",
    "We frequently offer a product for reaching buyers.",
    "We also use a three-step framework.",
    "We carefully map each pain through our framework.",
    "A client reports that we consistently use a three-step framework.",
  ]) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);
    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
  for (const content of [
    "A client consistently uses our program.",
    "A founder frequently uses our framework and works with 12 clients.",
    "A client reports consistent use of our program.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A rejects reported nominal usage instead of promoting it to a reverse introduction", () => {
  for (const content of [
    "A client reports use of our program.",
    "A customer mentions offers of our services.",
    "A founder notes works from our program.",
    "A member reports uses for our platform.",
    "Use of our program.",
    "Works of our program.",
    "A client reports our program without expert maps yesterday.",
    "A client reports our program without the professional maps.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A preserves genuine reverse introductions in author and reported author clauses", () => {
  for (const content of [
    "We use a three-step framework.",
    "Use our three-step framework.",
    "We offer a product for reaching buyers.",
    "Our program works with our platform.",
    "A client reports that we use a three-step framework.",
    "A customer explains we offer a product for reaching buyers.",
    "A founder notes that we provide a platform for follow-up.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A does not mistake a reporting predicate's nominal object for an embedded product subject", () => {
  for (const content of [
    "A client reports our program without expert maps yesterday.",
    "A client mentioned our program without expert maps with captions.",
    "A client says a founder completed our program without expert maps recently.",
    "A client explained that a founder completed our program without the professional maps last year.",
    "A client completed our program last year and works with 12 clients.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const input = `${prefix}${content}`;
      const result = detectPage(["You post. Nobody buys.", input]);
      assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), input);
    }
  }
});

test("3A finds genuine agreeing predicates after a testimonial's nominal object phrase", () => {
  for (const testimonial of [
    "A client completed our program without the professional maps.",
    "A client completed our program without expert maps with captions.",
  ]) {
    for (const description of [
      "Our program maps your workflow.",
      "Our system works with your existing tools.",
      "Our services help you follow up.",
      "Our program designed by the professional works with your existing tools.",
      "Our program with expert guidance works with your existing tools.",
      "We use a three-step framework.",
    ]) {
      const breaking = detectPage(["You post. Nobody buys.", testimonial, description]);
      const candidate = breaking.breaks.find((candidate) => candidate.rule_id === "3A");
      assert.equal(candidate?.quote, description, `${testimonial} ${description}`);
      assert.match(candidate?.position ?? "", /^Section 3 /);

      const passing = detectPage(["You post. Nobody buys.", testimonial, "Another month costs 12 hours.", description]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), description);
    }
  }
});

test("3A continues to genuine product predicates after nominal cues with complements", () => {
  for (const content of [
    "Our program runs without expert maps with captions, then works with your existing tools.",
    "Our program runs without expert maps of local areas, then works with your existing tools.",
    "Our program runs without expert help with setup, then works with your existing tools.",
    "A client completed our program without expert maps with captions, then works with 12 clients. Our program automates follow-up.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A finds genuine predicates after skipping noun uses of descriptive cue words", () => {
  for (const content of [
    "Our program helps teams reach buyers.",
    "Our services help teams reach buyers.",
    "Our program is designed to help teams reach buyers.",
    "Our program runs without extra help and works with your existing tools.",
    "Our program launched last year and works with your existing tools.",
    "Our program, without detailed maps, automates follow-up.",
    "We use a three-step framework.",
    "A client completed our program without extra help. Our program automates follow-up.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A retains product-subject coordination after intervening modifiers", () => {
  for (const content of [
    "Our program launched last year and works with 12 clients.",
    "Our program launched recently and now works with 12 clients.",
    "Our program runs at your own pace and works with your existing tools.",
    "Our program runs independently but still works with your existing tools.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A preserves product-subject and relative-clause descriptions beside client actions", () => {
  for (const content of [
    "Our program works with your existing tools.",
    "Our practical program works with your existing tools.",
    "Our program is $497 and works with your existing tools.",
    "A client completed our program, which includes personal coaching.",
    "A client tried our program that automates follow-up.",
    "A client tried our program and works with 12 clients. Our program automates follow-up.",
    "A client completed our program and works with 12 clients. We use a three-step framework.",
  ]) {
    for (const prefix of ["", "Founder case study. ", "Price: $497. ", "Book a call now. Schedule your place. "]) {
      const introduction = `${prefix}${content}`;
      const breaking = detectPage(["You post. Nobody buys.", introduction]);
      assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, introduction);

      const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", introduction]);
      assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
    }
  }
});

test("3A preserves offer-subject descriptions independently of nearby testimonial usage", () => {
  for (const content of [
    "Founder case study: our practical framework maps each pain to a repair.",
    "Founder case study: a founder joined last year, our framework maps each pain to a repair.",
    "One founder joined our program, which includes personal coaching.",
    "One founder joined our program, works with 12 clients and grew from $0 to $24k in 90 days. Our framework maps each pain to a repair.",
  ]) {
    const breaking = detectPage(["You post. Nobody buys.", content]);
    assert.equal(breaking.tagged[1].stage, "Proof", content);
    assert.equal(breaking.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, content);

    const passing = detectPage(["You post. Nobody buys.", "Another month costs 12 hours.", content]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A still finds an actual introduction following client usage evidence", () => {
  const proof = "One founder uses our program and grew from $0 to $24k in 90 days.";
  for (const introduction of ["Our framework maps each pain to a repair.", "We use a three-step framework."]) {
    const breaking = detectPage(["You post. Nobody buys.", proof, introduction]);
    const candidate = breaking.breaks.find((candidate) => candidate.rule_id === "3A");
    assert.equal(candidate?.quote, introduction);
    assert.match(candidate?.position ?? "", /^Section 3 /);

    const mixed = `${proof} ${introduction}`;
    const mixedResult = detectPage(["You post. Nobody buys.", mixed]);
    assert.equal(mixedResult.tagged[1].stage, "Proof");
    assert.equal(mixedResult.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, mixed);

    const passing = detectPage(["You post. Nobody buys.", proof, "Another month costs 12 hours.", introduction]);
    assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"), introduction);
  }
});

test("3A excludes client usage under fallback Recognition, Proof, Price, and Ask tags", () => {
  const usage = "A client joined our program and works with 12 clients.";
  const cases: Array<{ prefix: string; primary: DecisionStage }> = [
    { prefix: "", primary: "Recognition" },
    { prefix: "Founder case study. ", primary: "Proof" },
    { prefix: "Price: $497. ", primary: "Result and price" },
    { prefix: "Book a call now. Schedule your place. ", primary: "Ask" },
  ];
  for (const { prefix, primary } of cases) {
    const content = `${prefix}${usage}`;
    const result = detectPage(["You post. Nobody buys.", content]);
    assert.equal(result.tagged[1].stage, primary, content);
    if (!prefix) assert.equal(result.tagged[1].confidence, "low");
    assert.ok(!result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

test("3A retains both product-description orders even when they receive fallback Recognition", () => {
  for (const product of ["Our product helps you reach buyers.", "We offer a product for reaching buyers."]) {
    const result = detectPage(["You post. Nobody buys.", product]);
    assert.equal(result.tagged[1].stage, "Recognition", product);
    assert.equal(result.tagged[1].confidence, "low", product);
    assert.equal(result.breaks.find((candidate) => candidate.rule_id === "3A")?.quote, product);
  }
});

test("3A solution qualification is independent of the primary section tag", () => {
  const cases = [
    { content: "A client joined our program and works with 12 clients.", solution: false },
    { content: "Our framework maps each pain to a repair.", solution: true },
    { content: "We use a three-step framework.", solution: true },
  ];
  for (const { content, solution } of cases) {
    const { page, tagged } = detectPage(["You post. Nobody buys.", content]);
    for (const stage of DECISION_SEQUENCE) {
      const retagged = tagged.map((section, index) => index === 1 ? { ...section, stage } : section);
      const candidates = findDecisionBreakCandidates(page, retagged, ["3A"]);
      assert.equal(candidates.some((candidate) => candidate.rule_id === "3A"), solution, `${stage}: ${content}`);
    }
  }
});

test("3A does not mistake proof metrics, price, or call duration for the cost of staying the same", () => {
  for (const content of [
    "One founder grew from $0 to $24k in 90 days.",
    "The program is $497.",
    "Book a strategy call. The call is 30 minutes.",
  ]) {
    const result = detectPage(["You post. Nobody buys.", content, "Our system maps the workflow."]);
    assert.ok(result.breaks.some((candidate) => candidate.rule_id === "3A"), content);
  }
});

for (const proof of [
  "Client result: Sam stopped wasting time.",
  "Client result: Sam stopped losing deals.",
]) {
  test(`3A historical proof cannot establish visitor Cost: ${proof}`, () => {
    const { page, tagged } = detectPage(["You post. Nobody buys.", proof, "Our platform filters messages."]);
    assert.equal(tagged[1].stage, "Proof");
    assert.ok(!buildSectionIntelligence(page, tagged).material_lines.some((line) => line.type === "cost"));
    const candidates = findDecisionBreakCandidates(page, tagged, ["3A"]);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].quote, "Our platform filters messages.");
  });
}

test("3A Cost fallback rejects external, resolved, negated and unresolved loss cues across non-Cost tags", () => {
  for (const content of [
    "Client result: Sam stopped wasting 12 hours a week and reached 7M views in 90 days.",
    "Client result: Sam is losing deals.",
    "You are not losing deals.",
    "Sam wasting time.",
  ]) {
    const { page, tagged } = detectPage(["You post. Nobody buys.", content, "Our platform filters messages."]);
    for (const stage of ["Recognition", "Mechanism", "Proof", "Result and price", "Ask"] as const) {
      const retagged = tagged.map((section, index) => index === 1 ? { ...section, stage } : section);
      assert.equal(findDecisionBreakCandidates(page, retagged, ["3A"]).length, 1, `${stage}: ${content}`);
    }
  }
});

test("3A Cost fallback preserves real visitor loss and resource Cost within mixed sections", () => {
  for (const cost of [
    "You are losing deals.",
    "You are wasting time.",
    "You spend 30 minutes on posts that get views but no clients.",
  ]) {
    const content = `Client result: Sam grew from $0 to $24k in 90 days. ${cost}`;
    const { page, tagged } = detectPage(["You post. Nobody buys.", content, "Our platform filters messages."]);
    assert.equal(tagged[1].stage, "Proof", "Real Cost must survive a stronger primary Proof classification");
    for (const stage of ["Recognition", "Mechanism", "Proof", "Result and price", "Ask"] as const) {
      const retagged = tagged.map((section, index) => index === 1 ? { ...section, stage } : section);
      assert.deepEqual(findDecisionBreakCandidates(page, retagged, ["3A"]), [], `${stage}: ${cost}`);
    }
  }
});

for (const historical of [
  "You wasted time previously.",
  "You lost deals previously.",
  "You lost deals last year.",
  "Client result: You lost deals last year.",
  "Client result: You wasted time previously.",
  "Client result: You previously lost deals.",
  "Client result: You formerly wasted time.",
  "Client result: You were losing deals.",
  "Client result: You were losing deals last month.",
  "Client result: You were losing deals years ago.",
  "Client result: You used to lose deals.",
  "Client result: You stopped wasting time.",
  "Client result: You stopped losing deals.",
  "Client result: You are no longer wasting time.",
  "Client result: You are no longer losing deals.",
  "Client result: You saved time.",
  "Client result: You recovered time lost previously.",
  "Client result: Sam lost deals last year.",
  "Client result: Our customer was losing deals last year.",
  "Client result: Your friend's company lost deals previously.",
]) {
  test(`3A fallback does not promote historical visitor loss into current Cost: ${historical}`, () => {
    const { page, tagged } = detectPage(["You post. Nobody buys.", historical, "Our platform filters messages."]);
    assert.notEqual(tagged[1].stage, "Cost", "Exercise the fallback rather than upstream Cost classification");
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1);
  });
}

for (const current of [
  "You are losing deals every month.",
  "You are wasting 12 hours every month on content that gets views but no clients.",
  "You lose deals every month.",
  "Your team is losing deals every month.",
]) {
  test(`3A fallback preserves current visitor loss regardless of primary tag: ${current}`, () => {
    const { page, tagged } = detectPage(["You post. Nobody buys.", current, "Our platform filters messages."]);
    for (const stage of ["Recognition", "Mechanism", "Proof", "Result and price", "Ask"] as const) {
      const retagged = tagged.map((section, index) => index === 1 ? { ...section, stage } : section);
      assert.deepEqual(findDecisionBreakCandidates(page, retagged, ["3A"]), [], stage);
    }
  });
}

for (const [content, hasCurrentCost] of [
  ["Client result: Sam reached 7M views. You lost deals last year.", false],
  ["Client result: Sam saved time, but you were losing deals last year.", false],
  ["Client result: You lost deals last year. You are losing deals every month.", true],
  ["Client result: You lost deals last year, but you are losing deals every month.", true],
  ["Client result: You lost deals last year\nYou are losing deals every month.", true],
  ["Client result: Sam saved time and you are losing deals.", true],
  ["Client result: You stopped wasting time. Your team is losing deals.", true],
] as const) {
  test(`3A fallback resolves historical and current loss within mixed proof independently: ${content}`, () => {
    const { page, tagged } = detectPage(["You post. Nobody buys.", content, "Our platform filters messages."]);
    // Isolate the fallback; upstream Cost tags remain authoritative and are
    // deliberately outside this correction.
    const proof = tagged.map((section, index) => index === 1 ? { ...section, stage: "Proof" as const } : section);
    assert.equal(findDecisionBreakCandidates(page, proof, ["3A"]).length, hasCurrentCost ? 0 : 1);
  });
}

test("3A fallback honors corrected upstream eligibility for resolved and historical loss", () => {
  for (const content of [
    "You have stopped wasting time.",
    "You have stopped losing deals.",
    "Your team has stopped losing deals.",
    "You wasted 12 hours last year.",
    "You were losing deals last year.",
  ]) {
    const { page, tagged } = detectPage(["You post. Nobody buys.", content, "Our platform filters messages."]);
    assert.notEqual(tagged[1].stage, "Cost", content);
    assert.equal(findDecisionBreakCandidates(page, tagged, ["3A"]).length, 1, content);
  }
});

test("3A counts qualitative cost inside problem cards and rejects cost first appearing after the solution", () => {
  const passing = detectPage([
    "Hello.",
    "You keep losing deals to less-qualified competitors.",
    "Our system maps the workflow.",
  ]);
  assert.ok(!passing.breaks.some((candidate) => candidate.rule_id === "3A"));

  const breaking = detectPage([
    "You post. Nobody buys.",
    "Our system maps the workflow.",
    "Another month costs 12 hours.",
    "You keep posting but nobody buys.",
  ]);
  assert.ok(breaking.breaks.some((candidate) => candidate.rule_id === "3A"));
});

const ruleFixtures: RuleFixture[] = [
  {
    id: "1A",
    breaking: [{ stage: "Mechanism", content: "Unlike alternatives, our program uses a proprietary framework." }],
    passing: [
      { stage: "Recognition", content: "You keep posting, but qualified buyers still do not respond." },
      { stage: "Mechanism", content: "The program uses a three-step framework." },
    ],
  },
  {
    id: "1B",
    breaking: [
      { stage: "Recognition", content: "Most coaches struggle to stand out online." },
      { stage: "Pain", content: "They refresh their feeds between client calls." },
    ],
    passing: [
      { stage: "Recognition", content: "You are copying trends and still not getting qualified leads." },
      { stage: "Pain", content: "You refresh LinkedIn between client calls." },
    ],
    humanCheck: true,
  },
  {
    id: "1C",
    breaking: [
      { stage: "Recognition", content: "You are still trying to find customers." },
      { stage: "Mechanism", content: "Our founder story explains why we built this system." },
    ],
    passing: [
      { stage: "Cost", content: "Another month without a clear process costs missed inquiries." },
      { stage: "Mechanism", content: "Our founder story explains why we built this system." },
    ],
  },
  {
    id: "2A",
    breaking: [{ stage: "Recognition", content: "Overthinking, procrastination, imposter syndrome." }],
    passing: [
      { stage: "Recognition", content: "You feel overwhelmed by the work." },
      { stage: "Pain", content: "You reopen the same draft every night and delete it again." },
    ],
    humanCheck: true,
  },
  {
    id: "3A",
    breaking: [
      { stage: "Recognition", content: "A clearer workflow." },
      { stage: "Mechanism", content: "Our tool automates your entire workflow." },
    ],
    passing: [
      { stage: "Pain", content: "You keep losing deals to less-qualified competitors." },
      { stage: "Mechanism", content: "Our system maps each deal to a clear next step." },
    ],
  },
  {
    id: "3B",
    breaking: [{ stage: "Result and price", content: "The program costs $497. Book your place today." }],
    passing: [
      { stage: "Cost", content: "Another month of manual work costs you 12 hours." },
      { stage: "Result and price", content: "The program costs $497." },
    ],
  },
  {
    id: "4A",
    breaking: [{ stage: "Recognition", content: "Your current workflow keeps you stuck and frustrated." }],
    passing: [
      { stage: "Recognition", content: "You keep losing clients to faster competitors." },
      { stage: "Consequence", content: "As the gap compounds, those clients keep renewing elsewhere." },
    ],
  },
  {
    id: "5A",
    breaking: [{ stage: "Proof", content: "Clients report stronger results after joining." }],
    passing: [
      { stage: "Mechanism", content: "First we map the bottleneck, then we fix the follow-up sequence." },
      { stage: "Proof", content: "One client gained 20 qualified leads." },
    ],
  },
  {
    id: "5B",
    breaking: [{ stage: "Mechanism", content: "Step 1: profile. Step 2: content. Step 3: scale." }],
    passing: [{ stage: "Mechanism", content: "Step 1 fixes the late-reply pain; Step 2 solves the missed-follow-up problem." }],
  },
  {
    id: "5C",
    breaking: [
      { stage: "Mechanism", content: "Our three-step lead-to-call process establishes how the result is produced." },
      { stage: "Mechanism", content: "Features include templates, dashboards, analytics, integrations, reports, and automations." },
    ],
    passing: [
      { stage: "Mechanism", content: "Our three-step lead-to-call process establishes how the result is produced." },
      { stage: "Mechanism", content: "Templates create ready-to-send outreach; dashboards show qualified leads; analytics reveal booked calls; integrations connect each response to the follow-up workflow." },
    ],
  },
  {
    id: "6A",
    breaking: [
      { stage: "Proof", content: "One client grew from $0 to $30k in 90 days." },
      { stage: "Mechanism", content: "We use a three-step framework." },
    ],
    passing: [
      { stage: "Mechanism", content: "The three steps map the offer, reach buyers, and improve follow-up." },
      { stage: "Proof", content: "One client grew from $0 to $30k in 90 days." },
    ],
  },
  {
    id: "6B",
    breaking: [
      { stage: "Recognition", content: "Promise: We will generate 40 qualified leads every month." },
      { stage: "Proof", content: "A client grew from 1,000 to 10,000 followers in 90 days." },
    ],
    passing: [
      { stage: "Recognition", content: "Promise: We will generate 40 qualified leads every month." },
      { stage: "Proof", content: "A client generated 40 qualified leads in 30 days." },
    ],
  },
  {
    id: "6C",
    breaking: [
      { stage: "Recognition", content: "You keep losing deals to slower follow-up." },
      { stage: "Cost", content: "Each month without a change costs you missed deals." },
      { stage: "Consequence", content: "The gap compounds as buyers choose faster competitors." },
      { stage: "Mechanism", content: "First we map the follow-up, then we remove the delay." },
      { stage: "Proof", content: "Clients got amazing results." },
    ],
    passing: [{ stage: "Proof", content: "A member grew from 0 to 350k followers in 90 days." }],
  },
  {
    id: "6D",
    breaking: [
      { stage: "Recognition", content: "Only 8 members have joined so far; you keep losing deals to competitors." },
      { stage: "Consequence", content: "The gap gets worse each month." },
      { stage: "Mechanism", content: "Our process maps each follow-up step." },
    ],
    passing: [
      { stage: "Recognition", content: "You are looking for a practical way to improve your client pipeline." },
      { stage: "Mechanism", content: "The process shows each step before the case studies." },
      { stage: "Proof", content: "Eight members completed the program." },
    ],
    humanCheck: true,
  },
  {
    id: "7A",
    breaking: [
      { stage: "Recognition", content: "You keep losing qualified leads." },
      { stage: "Cost", content: "Another month costs you missed sales." },
      { stage: "Consequence", content: "The missed opportunities compound." },
      { stage: "Mechanism", content: "We map the follow-up steps to the lead's situation." },
      { stage: "Proof", content: "Our students achieve 10x." },
    ],
    passing: [{ stage: "Proof", content: "One founder grew from $0 to $24k in 90 days." }],
  },
  {
    id: "7B",
    breaking: [
      { stage: "Recognition", content: "You keep losing qualified deals." },
      { stage: "Cost", content: "Each month without a change costs you missed sales." },
      { stage: "Consequence", content: "The gap compounds as competitors move faster." },
      { stage: "Mechanism", content: "We map the lead journey and repair the follow-up steps." },
      { stage: "Result and price", content: "The program is $197, compared with two days of workshops." },
    ],
    passing: [{ stage: "Result and price", content: "The program is $1,497; one new client worth $2,000 covers the price." }],
  },
  {
    id: "8A",
    breaking: [{ stage: "Ask", content: "Book your strategy interview now." }],
    passing: [
      { stage: "Ask", content: "Navigation menu: Contact and About." },
      { stage: "Recognition", content: "You are posting every week but nobody buys." },
      { stage: "Ask", content: "Book a strategy interview now." },
    ],
  },
  {
    id: "8B",
    breaking: [
      { stage: "Recognition", content: "You keep losing qualified deals." },
      { stage: "Cost", content: "Each month without a change costs you missed sales." },
      { stage: "Consequence", content: "The gap compounds as competitors move faster." },
      { stage: "Mechanism", content: "We map the lead journey and repair the follow-up steps." },
      { stage: "Result and price", content: "Starter: $497 for one result within 90 days, or Pro: $997 for one result within 90 days. Choose either one." },
    ],
    passing: [{ stage: "Result and price", content: "If you are new, choose Starter; if you are scaling, choose Pro." }],
  },
  {
    id: "8C",
    breaking: [{ stage: "Ask", content: "Book a strategy call now." }],
    passing: [
      { stage: "Ask", content: "Book a strategy call now." },
      { stage: "Ask", content: "After booking, we will reply within 24 hours. The first call is free and lasts 30 minutes." },
    ],
  },
  {
    id: "8D",
    breaking: [{ stage: "Ask", content: "Form field: What does success look like in the next 3 months?" }],
    passing: [{ stage: "Ask", content: "Form fields: Name and email address." }],
  },
  {
    id: "8E",
    breaking: [
      { stage: "Recognition", content: "You want to know whether this approach fits your current audience." },
      { stage: "Cost", content: "Another month without a clear process costs missed inquiries." },
      { stage: "Consequence", content: "The gap compounds while competitors keep reaching buyers." },
      { stage: "Ask", content: "Create an account to see your full results." },
    ],
    passing: [
      { stage: "Mechanism", content: "The AI preview displays your page analysis." },
      { stage: "Proof", content: "The preview shows three actionable recommendations for your page." },
      { stage: "Ask", content: "Create an account to save your full results." },
    ],
  },
];

test("covers a true-break and pass case for every canonical DIAG rule", () => {
  assert.deepEqual(ruleFixtures.map((fixture) => fixture.id), breakFinderRuleIds);

  for (const fixture of ruleFixtures) {
    const breaking = runRuleFixture(fixture.breaking);
    const candidate = breaking.find((item) => item.rule_id === fixture.id);
    assert.ok(candidate, `${fixture.id} should detect the defined break`);
    assert.ok(candidate.quote.length > 0, `${fixture.id} should include exact evidence`);
    assert.match(candidate.position, /^Section \d+/);
    if (fixture.humanCheck) {
      assert.match(candidate.break_name, /^Possible break — human check required:/);
    }

    const passing = runRuleFixture(fixture.passing);
    assert.ok(!passing.some((item) => item.rule_id === fixture.id), `${fixture.id} should pass its non-break case`);
  }
});

test("does not mistake an early navigation link for a commitment ask", () => {
  const result = runRuleFixture([
    { stage: "Ask", content: "Navigation menu: Home, About, Contact." },
    { stage: "Recognition", content: "You are posting every week but nobody buys." },
  ]);

  assert.ok(!result.some((item) => item.rule_id === "8A" || item.rule_id === "8C"));
});

test("preserves the hero-outcome exception and rejects seller urgency as consequence", () => {
  const heroOutcome = runRuleFixture([
    { stage: "Mechanism", content: "Grow your revenue with a better process." },
    { stage: "Recognition", content: "You keep posting but still do not get qualified leads." },
    { stage: "Ask", content: "Book a strategy call." },
  ]);
  assert.ok(!heroOutcome.some((item) => item.rule_id === "1A"));

  const sellerUrgency = runRuleFixture([
    { stage: "Recognition", content: "You keep losing qualified deals." },
    { stage: "Consequence", content: "Discount ends tonight; only 3 seats left." },
  ]);
  assert.ok(sellerUrgency.some((item) => item.rule_id === "4A"));
});

test("finds a feature stack after the mechanism section", () => {
  const result = runRuleFixture([
    { stage: "Mechanism", content: "Our mechanism maps each lead to the next best follow-up." },
    { stage: "Mechanism", content: "Features include templates, dashboards, analytics, integrations, and reports." },
  ]);

  assert.ok(result.some((item) => item.rule_id === "5C"));
});

test("does not flag a feature stack when at least one feature is explicitly tied to a result", () => {
  const result = runRuleFixture([
    { stage: "Mechanism", content: "Our three-step lead-to-call process establishes how the result is produced." },
    { stage: "Mechanism", content: "Templates create ready-to-send outreach; dashboards include several views; analytics include weekly charts; integrations include a CRM connection." },
  ]);

  assert.ok(!result.some((item) => item.rule_id === "5C"));
});

test("flags unreadable or audience-mismatched proof, but not proof for a similar visitor", () => {
  const mismatchedProof = runRuleFixture([
    { stage: "Recognition", content: "You are a coach who keeps losing qualified leads." },
    { stage: "Cost", content: "Each month without a change costs missed sales." },
    { stage: "Consequence", content: "The gap compounds as competitors move faster." },
    { stage: "Mechanism", content: "We map the lead journey and repair follow-up." },
    { stage: "Proof", content: "A student grew from $0 to $24k revenue in 90 days." },
  ]);
  assert.ok(mismatchedProof.some((item) => item.rule_id === "6C"));

  const readableProof = runRuleFixture([
    { stage: "Recognition", content: "You are a coach who keeps losing qualified leads." },
    { stage: "Cost", content: "Each month without a change costs missed sales." },
    { stage: "Consequence", content: "The gap compounds as competitors move faster." },
    { stage: "Mechanism", content: "We map the lead journey and repair follow-up." },
    { stage: "Proof", content: "A coach grew from $0 to $24k revenue in 90 days." },
  ]);
  assert.ok(!readableProof.some((item) => item.rule_id === "6C"));
});

test("detects unrouted choices split across sections", () => {
  const result = runRuleFixture([
    { stage: "Recognition", content: "You keep losing qualified deals." },
    { stage: "Cost", content: "Each month without a change costs you missed sales." },
    { stage: "Consequence", content: "The gap compounds as competitors move faster." },
    { stage: "Mechanism", content: "We map the lead journey and repair the follow-up steps." },
    { stage: "Result and price", content: "Starter plan: $497 for one client result within 90 days." },
    { stage: "Result and price", content: "Pro plan: $997 for one client result within 90 days." },
  ]);

  assert.ok(result.some((item) => item.rule_id === "8B"));
});

test("does not treat a free-call label as post-click instructions or a displayed sample as gated value", () => {
  const freeCall = runRuleFixture([{ stage: "Ask", content: "Book your free call." }]);
  assert.ok(freeCall.some((item) => item.rule_id === "8C"));

  const sampleDelivered = runRuleFixture([
    { stage: "Recognition", content: "You want to know whether this approach fits your audience." },
    { stage: "Cost", content: "Another month without a clear process costs missed inquiries." },
    { stage: "Consequence", content: "The gap compounds while competitors keep reaching buyers." },
    { stage: "Mechanism", content: "Try the AI tool to generate a sample result." },
    { stage: "Mechanism", content: "The preview shows three useful recommendations before signup." },
    { stage: "Ask", content: "Create an account to save the full report." },
  ]);
  assert.ok(!sampleDelivered.some((item) => item.rule_id === "8E"));
});

test("a testimonial is not a real sample of value before a login or payment gate", () => {
  const testimonialOnly = runRuleFixture([
    { stage: "Recognition", content: "You want to know whether this approach fits your current audience." },
    { stage: "Cost", content: "Another month without a clear process costs missed inquiries." },
    { stage: "Consequence", content: "The gap compounds while competitors keep reaching buyers." },
    { stage: "Mechanism", content: "Try the AI tool to generate your page analysis." },
    { stage: "Proof", content: "A customer saved 10 hours and increased revenue last quarter." },
    { stage: "Ask", content: "Create an account to see your full results." },
  ]);
  assert.ok(testimonialOnly.some((item) => item.rule_id === "8E"));

  const paywall = runRuleFixture([
    { stage: "Recognition", content: "You want to know whether this approach fits your current audience." },
    { stage: "Cost", content: "Another month without a clear process costs missed inquiries." },
    { stage: "Consequence", content: "The gap compounds while competitors keep reaching buyers." },
    { stage: "Mechanism", content: "The tool starts analyzing your page." },
    { stage: "Ask", content: "Pay $49 to see your full analysis." },
  ]);
  assert.ok(paywall.some((item) => item.rule_id === "8E"));
});

test("recognition about the seller is not recognition of the visitor", () => {
  const result = runRuleFixture([
    { stage: "Recognition", content: "We help coaches get noticed online." },
    { stage: "Pain", content: "They watch competitors win the clients they wanted." },
  ]);

  assert.ok(result.some((item) => item.rule_id === "1B"));
});

test("finds a promised result with no method even when no proof block is tagged", () => {
  const result = runRuleFixture([
    { stage: "Recognition", content: "We guarantee you will generate 40 qualified leads each month." },
    { stage: "Ask", content: "Book a strategy call." },
  ]);

  assert.ok(result.some((item) => item.rule_id === "5A"));
});

test("does not treat a seller deadline as consequence when visitor-world worsening is also stated", () => {
  const result = runRuleFixture([
    { stage: "Recognition", content: "You keep losing qualified deals." },
    { stage: "Consequence", content: "The discount ends tonight, but the gap compounds as competitors keep reaching buyers." },
  ]);

  assert.ok(!result.some((item) => item.rule_id === "4A"));
});

test("accepts an explicit post-click fee and commitment as known next steps", () => {
  const result = runRuleFixture([
    { stage: "Recognition", content: "You are comparing ways to fix your follow-up." },
    { stage: "Cost", content: "Each month without a fix costs missed sales." },
    { stage: "Consequence", content: "The gap compounds as buyers choose faster competitors." },
    { stage: "Mechanism", content: "We map the lead journey and repair the follow-up steps." },
    { stage: "Ask", content: "Apply now." },
    { stage: "Ask", content: "After you apply, the fee is $49 and the agreement term is 6 months." },
  ]);

  assert.ok(!result.some((item) => item.rule_id === "8C"));
});

test("allows pain mapping to appear in the section following the step list", () => {
  const result = runRuleFixture([
    { stage: "Mechanism", content: "Step 1: profile. Step 2: content. Step 3: follow-up." },
    { stage: "Mechanism", content: "Step 1 ends the profile pain; Step 2 fixes the inconsistent-content problem; Step 3 solves missed follow-ups." },
  ]);

  assert.ok(!result.some((item) => item.rule_id === "5B"));
});

test("keeps 5B when one listed step still has no pain mapping", () => {
  const result = runRuleFixture([
    { stage: "Mechanism", content: "Step 1: profile. Step 2: content. Step 3: follow-up." },
    { stage: "Mechanism", content: "Step 1 ends the profile pain; Step 2 fixes the inconsistent-content problem; Step 3 improves the workflow." },
  ]);

  assert.ok(result.some((item) => item.rule_id === "5B"));
});
