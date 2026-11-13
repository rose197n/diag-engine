import assert from "node:assert/strict";
import test from "node:test";

import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { breakFinderRuleIds, findDecisionBreakCandidates } from "./BreakFinder.js";
import { tagPageDocument, type TaggedSection } from "./SectionTagger.js";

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
    breaking: [{ stage: "Mechanism", content: "Our tool automates your entire workflow." }],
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
