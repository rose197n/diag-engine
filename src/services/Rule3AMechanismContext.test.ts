import assert from "node:assert/strict";
import test from "node:test";

import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { readPageFromHtml } from "./PageReader.js";
import { containsRule3ASolutionIntroduction, rule3ASolutionSectionIndexes } from "./Rule3ASolutionEvidence.js";
import { tagPageDocument } from "./SectionTagger.js";

const offeredHeading = "The engine, for your offer";
const realDescription = "How YouTube, Instagram, stories and DMs would run for what you sell, and how every lead gets tracked back to the content that brought it.";
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function block(heading: string, description: string, before = "") {
  const extracted = readPageFromHtml(`<html><body><p>You post. Nobody buys.</p>${before}<h2>${escapeHtml(heading)}</h2><p>${escapeHtml(description)}</p></body></html>`);
  // Keep real heading/paragraph extraction while targeting 3A independently
  // of PageReader's minimum word count for these deliberately small fixtures.
  const page = { ...extracted, coverage: "full" as const };
  const tagged = tagPageDocument(page);
  return { page, tagged, evidence: rule3ASolutionSectionIndexes(tagged), breaks: findDecisionBreakCandidates(page, tagged, ["3A"]) };
}

const functions: Array<[string, string]> = [
  [offeredHeading, realDescription],
  [offeredHeading, "How messages get filtered and how every lead gets tracked back to the content that brought it."],
  [offeredHeading, "How records are processed and messages get routed."],
  [offeredHeading, "How messages get filtered and records get stored."],
  [offeredHeading, "How it tracks incoming messages."],
  [offeredHeading, "It tracks messages and filters records."],
  [offeredHeading, "Every lead gets tracked back to the content that brought it."],
  ["Our platform", "How messages get filtered."],
  ["The workflow, for your team", "How records get processed."],
  ["The pipeline, for your business", "It filters messages."],
  ["Our engine", "The engine tracks leads."],
  ["Our system", "Messages get filtered and records get stored."],
  [offeredHeading, "How records get processed by our platform."],
  [offeredHeading, "How the platform of our company filters messages."],
  [offeredHeading, "How our platform filters messages."],
  [offeredHeading, "How the engine filters messages."],
  [offeredHeading, "How records get processed."],
  [offeredHeading, "How the engine owned by our company filters messages."],
  [offeredHeading, "How our engine designed by a client filters messages."],
  [offeredHeading, "How our platform designed by another company filters messages."],
  [offeredHeading, "How the platform of our other company filters messages."],
  [offeredHeading, "How the engine we built filters messages."],
  [offeredHeading, "How the platform our team designed filters messages."],
  [offeredHeading, "How the system our company created filters messages."],
  [offeredHeading, "How the engine we have built filters messages."],
  [offeredHeading, "How the systems we built filter messages."],
  [offeredHeading, "How the engine that we built filters messages."],
  [offeredHeading, "How the engine that is owned by our company filters messages."],
  [offeredHeading, "How the engine whose owner is our company filters messages."],
  [offeredHeading, "How the engine that clients use filters messages."],
  [offeredHeading, "How our engine a client built filters messages."],
  [offeredHeading, "How the engine whose users own another company filters messages."],
];

for (const [heading, description] of functions) {
  test(`3A contextual mechanism: ${heading} / ${description}`, () => {
    const result = block(heading, description);
    const index = result.page.sections.findIndex((section) => section.content === description);
    assert.equal(result.page.sections[index - 1].heading, heading);
    assert.ok(result.evidence.has(index));
    assert.equal(result.breaks[0]?.rule_id, "3A");
    assert.equal(result.breaks[0]?.stage, "Cost");
    assert.equal(result.breaks[0]?.quote, description);
    const passing = block(heading, description, "<p>Another month costs 12 hours.</p>");
    assert.ok(passing.evidence.has(index + 1), "Cost does not change solution qualification");
    assert.deepEqual(passing.breaks, [], "The existing Cost window still controls the break");
  });
}

const exclusions: Array<[string, string]> = [
  [offeredHeading, "Step 1: enter your email address."],
  [offeredHeading, "Working together costs $497."],
  [offeredHeading, "How a client uses our program."],
  [offeredHeading, "How clients grew from $0 to $24k."],
  [offeredHeading, "How a client gets praised."],
  [offeredHeading, 'A client says, "It filters messages."'],
  [offeredHeading, "How our program received praise from industry leaders."],
  [offeredHeading, "How our program won three awards."],
  [offeredHeading, "How every lead increased revenue by 42%."],
  [offeredHeading, "How the engine costs $497."],
  [offeredHeading, "It was replaced by another platform."],
  [offeredHeading, "It works."],
  [offeredHeading, "How you sell."],
  [offeredHeading, "The content that brought it."],
  [offeredHeading, "How their engine filters messages."],
  [offeredHeading, "How a client’s engine filters messages."],
  [offeredHeading, "How a competitor’s platform filters messages."],
  [offeredHeading, "How every lead gets tracked by a client’s platform."],
  [offeredHeading, "How records get processed by a competitor’s system."],
  [offeredHeading, "How our customer’s engine filters messages."],
  [offeredHeading, "How the engine of a client filters messages."],
  [offeredHeading, "How the system of a client filters messages."],
  [offeredHeading, "How the platform of a competitor filters messages."],
  [offeredHeading, "How the system of our customer filters messages."],
  [offeredHeading, "How the engine of our rival filters messages."],
  [offeredHeading, "How a client's engine filters messages."],
  [offeredHeading, "How a competitor's platform filters messages."],
  [offeredHeading, "How our client's system filters messages."],
  [offeredHeading, "How the platform of the client's company filters messages."],
  [offeredHeading, "How records and the platform of a client filter messages."],
  ["A client’s engine", realDescription],
  ["Our customer’s system", "How every lead gets tracked."],
  ["A competitor’s engine, for your offer", realDescription],
  ["Their platform", "How records get processed."],
  ["Acme’s system", "How records get processed."],
  ["The engine", "How records get processed."],
  ["The engine, for a client’s offer", realDescription],
  ["Results", realDescription],
  ["Testimonials", "How every lead gets tracked."],
];

const explicitExternalDescriptions = [
  "How the engine of another company filters messages.",
  "How the engine owned by a client filters messages.",
  "How the engine of a third party filters messages.",
  "How the platform of another firm filters messages.",
  "How the system of a different organization filters messages.",
  "How the engine of an external business filters messages.",
  "How the platform owned by a customer filters messages.",
  "How the engine possessed by a competitor filters messages.",
  "How the engine owned by another company filters messages.",
  "How the platform owned by a third party filters messages.",
  "How the system of a third-party organization filters messages.",
  "How another company's engine filters messages.",
  "How a third party's platform filters messages.",
  "How our engine owned by a client filters messages.",
  "How the engine that is owned by a client filters messages.",
  "How the platform which is owned by a competitor filters messages.",
  "How the system that gets owned by a customer filters messages.",
  "How the engine which is possessed by a third party filters messages.",
  "How the engine whose owner is a client filters messages.",
  "How the platform whose owners are competitors filters messages.",
  "How the engine whose owner is a third party filters messages.",
  "How the engine that a client owns filters messages.",
  "How the platform which a customer owns filters messages.",
  "How the engine a client built filters messages.",
  "How the platform a customer designed filters messages.",
  "How the system a competitor created filters messages.",
  "How the engine that a client built filters messages.",
  "How the engine that another company built filters messages.",
];

for (const description of explicitExternalDescriptions) {
  test(`3A explicit ownership blocks heading context: ${description}`, () => {
    const extracted = block(offeredHeading, description);
    assert.equal(extracted.evidence.size, 0);
    assert.deepEqual(extracted.breaks, []);
    assert.equal(rule3ASolutionSectionIndexes([
      { content: "You post. Nobody buys." },
      { content: `${offeredHeading}\n${description}` },
    ]).size, 0, "Inline context obeys the same ownership precedence without section tags");
    assert.equal(rule3ASolutionSectionIndexes([
      { content: "You post. Nobody buys." },
      { content: suppliedSectionEight.replace(realDescription, description) },
    ]).size, 0, "Other material in the complete Section 8 block cannot promote external ownership");
  });
}

for (const heading of [
  "Our engine owned by a client",
  "Our platform owned by another company",
  "A third party's platform",
]) {
  test(`3A an explicitly external heading cannot lend page context: ${heading}`, () => {
    assert.equal(block(heading, "How messages get filtered.").evidence.size, 0);
  });
}

for (const [heading, description] of exclusions) {
  test(`3A context cannot supply missing evidence: ${heading} / ${description}`, () => {
    const result = block(heading, description);
    assert.equal(result.evidence.size, 0);
    assert.deepEqual(result.breaks, []);
  });
}

test("3A mechanism context works with an attached heading and does not qualify the heading alone", () => {
  const standalone = block(offeredHeading, "");
  assert.equal(standalone.evidence.size, 0);
  const attached = tagPageDocument({ ...standalone.page, sections: [
    standalone.page.sections[0], { index: 2, heading: offeredHeading, content: realDescription },
  ] });
  assert.deepEqual([...rule3ASolutionSectionIndexes(attached)], [1]);
});

test("3A does not borrow context from an unmarked paragraph, an intervening block, or a hero", () => {
  for (const html of [
    `<p>You post. Nobody buys.</p><p>${offeredHeading}</p><p>${realDescription}</p>`,
    `<p>You post. Nobody buys.</p><h2>${offeredHeading}</h2><p>Enter your email.</p><p>${realDescription}</p>`,
    `<p>You post. Nobody buys.</p><h2>${offeredHeading}</h2><h2>Results</h2><p>${realDescription}</p>`,
    `<h1>${offeredHeading}</h1><p>${realDescription}</p>`,
  ]) {
    const page = readPageFromHtml(`<html><body>${html}</body></html>`);
    assert.equal(rule3ASolutionSectionIndexes(tagPageDocument(page)).size, 0);
  }
});

test("3A still requires grounding without a mechanism heading, including get-passives", () => {
  assert.equal(containsRule3ASolutionIntroduction(realDescription), false);
  assert.equal(containsRule3ASolutionIntroduction("Every lead gets tracked."), false);
  assert.equal(containsRule3ASolutionIntroduction("Every lead gets tracked by a client’s platform."), false);
  assert.equal(containsRule3ASolutionIntroduction("Every lead gets tracked by our platform."), true);
  assert.equal(containsRule3ASolutionIntroduction("Our system tracks leads."), true);
});

test("3A contextual qualification leaves the existing proof-duration Cost behavior unchanged", () => {
  const result = block(offeredHeading, realDescription, "<p>followers in under 6 months</p>");
  assert.equal(result.tagged[1].stage, "Cost");
  assert.ok(result.evidence.has(3));
  assert.deepEqual(result.breaks, [], "This separate Cost-classification issue is intentionally not corrected here");
});

function inlineBlock(content: string, before?: string) {
  const contents = ["You post. Nobody buys.", ...(before ? [before] : []), content];
  const page = {
    title: "Inline mechanism context", text: contents.join("\n"), coverage: "full" as const,
    errors: [], wordCount: contents.join(" ").split(/\s+/).length,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
  };
  const tagged = tagPageDocument(page);
  return { evidence: rule3ASolutionSectionIndexes(tagged), breaks: findDecisionBreakCandidates(page, tagged, ["3A"]) };
}

const suppliedSectionEight = `THE CALL
A working session, not a pitch.
Your account, audited
I look at your profile and your last 30 posts before we speak, and show you where the views stop turning into anything.

The engine, for your offer
How YouTube, Instagram, stories and DMs would run for what you sell, and how every lead gets tracked back to the content that brought it.

A plan you keep
You leave with the first 90 days mapped out, whether or not we work together.

Working together is a four to five figure investment for 90 days. I give you the exact number on the call.
Apply for a call`;

for (const content of [
  suppliedSectionEight,
  `${offeredHeading}\n${realDescription}`,
  `${offeredHeading}\n\n${realDescription}`,
  `Our platform\r\nHow records get processed.`,
  `The workflow, for your team\nHow records get processed and messages get filtered.`,
]) {
  test(`3A establishes inline non-hero heading context: ${content.split(/\r?\n/)[0]}`, () => {
    const result = inlineBlock(content);
    assert.deepEqual([...result.evidence], [1]);
    assert.equal(result.breaks[0]?.rule_id, "3A");
    assert.equal(result.breaks[0]?.quote, content);
    const afterCost = inlineBlock(content, "Another month costs 12 hours.");
    assert.deepEqual([...afterCost.evidence], [2]);
    assert.deepEqual(afterCost.breaks, []);
  });
}

for (const content of [
  `${offeredHeading}\nHow the engine of a client filters messages.`,
  `${offeredHeading}\nHow the platform of a competitor filters messages.`,
  `${offeredHeading}\nHow a client's engine filters messages.`,
  `A client's engine\n${realDescription}`,
  `${offeredHeading}\nStep 1: enter your email address.`,
  `${offeredHeading}\nEnter your email.\n${realDescription}`,
  `${offeredHeading}\nA client's engine\n${realDescription}`,
  offeredHeading,
  `The engine\n${realDescription}`,
  `A client says, "\n${offeredHeading}\n${realDescription}\n"`,
]) {
  test(`3A inline context cannot override missing or external evidence: ${content.replace(/\n/g, " / ")}`, () => {
    const result = inlineBlock(content);
    assert.equal(result.evidence.size, 0);
    assert.deepEqual(result.breaks, []);
  });
}
