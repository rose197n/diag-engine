import assert from "node:assert/strict";
import test from "node:test";

import { RULE_IDS } from "../config/rule-list.js";
import type { DecisionBreakRecord, DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { DECISION_SEQUENCE } from "../domain/diagnosis/DecisionSequence.js";
import {
  calculatePriorityFactors,
  calculatePriorityScore,
  rankPriorityBreaks,
  scorePriorityBreaks,
  scoreAndRankPriorityBreaks,
} from "./PriorityScorer.js";

function makeCandidate(
  ruleId: string,
  stage: DecisionStage,
  section: number,
  root = "Root break",
): DecisionBreakRecord {
  return {
    rule_id: ruleId,
    stage,
    break_name: `Rule ${ruleId}`,
    quote: `Evidence for ${ruleId}`,
    position: `Section ${section} (${stage})`,
    they_think_now: `Thought at ${ruleId}`,
    they_need_to_think: `Needed thought for ${ruleId}`,
    missing: `Missing element for ${ruleId}`,
    root_or_caused_by: root,
    priority_score: 1,
    fix_in_sequence: `Fix for ${ruleId}`,
  };
}

function causedBy(ruleId: string): string {
  return `Caused by ${ruleId} (Rule ${ruleId})`;
}

test("uses the configured F2 rule-weight buckets exactly", () => {
  const high = new Set(["1A", "3A", "3B", "8A"]);
  const medium = new Set(["4A", "5A", "6A", "7B", "8B"]);

  for (const ruleId of RULE_IDS) {
    const factors = calculatePriorityFactors(
      makeCandidate(ruleId, "Recognition", 1),
      [],
      { firstCommitOrPriceSection: 10 },
    );
    const expected = high.has(ruleId) ? 1 : medium.has(ruleId) ? 0.8 : 0.6;
    assert.equal(factors.hesitationStrength, expected, `${ruleId} F2 weight`);
  }
});

test("normalizes F1 across the canonical eight decision stages", () => {
  const expected = [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125];

  DECISION_SEQUENCE.forEach((stage, index) => {
    const factors = calculatePriorityFactors(
      makeCandidate("3A", stage, index + 1),
      [],
      { firstCommitOrPriceSection: 20 },
    );
    assert.equal(factors.sequenceReach, expected[index], `${stage} F1 reach`);
  });
});

test("caps F3 at one when caused-by breaks exceed three", () => {
  const root = makeCandidate("3A", "Cost", 2);
  const dependents = Array.from({ length: 5 }, (_, index) =>
    makeCandidate("4A", "Consequence", index + 3, causedBy("3A")),
  );

  assert.equal(calculatePriorityFactors(root, [root, ...dependents]).downstreamBreaks, 1);
});

test("sets F4 to one at the first commit/price position and 0.5 after it", () => {
  const before = makeCandidate("3A", "Cost", 4);
  const at = makeCandidate("7B", "Result and price", 5);
  const after = makeCandidate("6A", "Proof", 6);
  const candidates = [before, at, after];
  const context = { firstCommitOrPriceSection: 5 };

  assert.equal(calculatePriorityFactors(before, candidates, context).blocksAsk, 1);
  assert.equal(calculatePriorityFactors(at, candidates, context).blocksAsk, 1);
  assert.equal(calculatePriorityFactors(after, candidates, context).blocksAsk, 0.5);
});

test("infers the first price/ask anchor from the candidate positions when context is omitted", () => {
  const before = makeCandidate("3A", "Cost", 2);
  const price = makeCandidate("7B", "Result and price", 4);
  const after = makeCandidate("6A", "Proof", 6);
  const candidates = [before, price, after];

  assert.equal(calculatePriorityFactors(before, candidates).blocksAsk, 1);
  assert.equal(calculatePriorityFactors(price, candidates).blocksAsk, 1);
  assert.equal(calculatePriorityFactors(after, candidates).blocksAsk, 0.5);
});

test("matches the 3A root with one dependent benchmark score of 8", () => {
  const root = makeCandidate("3A", "Cost", 2);
  const dependent = makeCandidate("4A", "Consequence", 4, causedBy("3A"));

  const scored = scorePriorityBreaks([root, dependent], { firstCommitOrPriceSection: 8 });

  assert.equal(scored.find((candidate) => candidate.rule_id === "3A")?.priority_score, 8);
});

test("matches the 1A root with two dependent benchmark score of 9", () => {
  const root = makeCandidate("1A", "Recognition", 1);
  const dependentOne = makeCandidate("8A", "Ask", 3, causedBy("1A"));
  const dependentTwo = {
    ...makeCandidate("8A", "Ask", 5, causedBy("1A")),
    quote: "Second commitment point",
  };

  const scored = scorePriorityBreaks([root, dependentOne, dependentTwo], { firstCommitOrPriceSection: 3 });

  assert.equal(scored.find((candidate) => candidate.rule_id === "1A")?.priority_score, 9);
});

test("uses the configured rounding rule", () => {
  assert.equal(calculatePriorityScore({
    sequenceReach: 0.5,
    hesitationStrength: 0.5,
    downstreamBreaks: 0.5,
    blocksAsk: 0.5,
  }), 6);
});

test("keeps scores within the configured 1-to-10 bounds", () => {
  assert.equal(calculatePriorityScore({
    sequenceReach: -10,
    hesitationStrength: -10,
    downstreamBreaks: -10,
    blocksAsk: -10,
  }), 1);
  assert.equal(calculatePriorityScore({
    sequenceReach: 10,
    hesitationStrength: 10,
    downstreamBreaks: 10,
    blocksAsk: 10,
  }), 10);
});

test("scores each break independently and preserves the 11-field output contract", () => {
  const root = makeCandidate("3A", "Cost", 2);
  const dependent = makeCandidate("4A", "Consequence", 4, causedBy("3A"));
  const scored = scorePriorityBreaks([root, dependent], { firstCommitOrPriceSection: 8 });
  const scoredRoot = scored[0];

  assert.notEqual(scoredRoot.priority_score, root.priority_score);
  assert.deepEqual({ ...scoredRoot, priority_score: root.priority_score }, root);
  assert.equal(Object.keys(scoredRoot).length, 11);
});

test("orders by score, then root status, then earlier position for equal scores", () => {
  const low = { ...makeCandidate("3B", "Cost", 2, "Independent break"), priority_score: 5 };
  const tiedLaterRoot = { ...makeCandidate("3A", "Cost", 7), priority_score: 8 };
  const tiedLater = { ...makeCandidate("4A", "Consequence", 5, "Independent break"), priority_score: 8 };
  const tiedEarlier = { ...makeCandidate("5A", "Mechanism", 3, "Independent break"), priority_score: 8 };

  const ranked = rankPriorityBreaks([low, tiedLaterRoot, tiedLater, tiedEarlier]);

  assert.deepEqual(ranked.map((candidate) => candidate.rule_id), ["3A", "5A", "4A", "3B"]);
});

test("returns no scored or ranked breaks for the no-break case", () => {
  assert.deepEqual(scoreAndRankPriorityBreaks([]), []);
});