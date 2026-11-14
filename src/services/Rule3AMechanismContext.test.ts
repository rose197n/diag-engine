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
