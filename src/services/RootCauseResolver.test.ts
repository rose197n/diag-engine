import assert from "node:assert/strict";
import test from "node:test";

import type { DecisionBreakRecord, DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { resolveRootCauses } from "./RootCauseResolver.js";

function makeCandidate(ruleId: string, stage: DecisionStage, section: number): DecisionBreakRecord {
  return {
    rule_id: ruleId,
    stage,
    break_name: `Rule ${ruleId}`,
    quote: `Evidence for ${ruleId}`,
    position: `Section ${section} (${stage})`,
    they_think_now: `Thought at ${ruleId}`,
    they_need_to_think: `Needed thought for ${ruleId}`,
    missing: `Missing element for ${ruleId}`,
    root_or_caused_by: "Pending root resolution (deferred)",
    fix_in_sequence: "Sequence fix deferred to later phase.",
  };
}

test("marks a configured later-stage break as caused by its earlier root", () => {
  const resolved = resolveRootCauses([
    makeCandidate("3A", "Cost", 2),
    makeCandidate("4A", "Consequence", 4),
  ]);

  assert.equal(resolved[0].root_or_caused_by, "Root break");
  assert.equal(resolved[1].root_or_caused_by, "Caused by 3A (Rule 3A)");
});

test("preserves explicitly independent breaks", () => {
  const resolved = resolveRootCauses([
    makeCandidate("3B", "Cost", 3),
    makeCandidate("7B", "Result and price", 7),
  ]);

  assert.deepEqual(resolved.map((candidate) => candidate.root_or_caused_by), [
    "Independent break",
    "Independent break",
  ]);
});

test("resolves multiple configured dependencies without linking unrelated roots", () => {
  const candidates = [
    makeCandidate("1A", "Recognition", 1),
    makeCandidate("8A", "Ask", 2),
    makeCandidate("5A", "Mechanism", 4),
    makeCandidate("6A", "Proof", 5),
    makeCandidate("3B", "Cost", 3),
  ];

  const resolved = resolveRootCauses(candidates);
  const byRule = new Map(resolved.map((candidate) => [candidate.rule_id, candidate]));

  assert.equal(byRule.get("1A")?.root_or_caused_by, "Root break");
  assert.equal(byRule.get("8A")?.root_or_caused_by, "Caused by 1A (Rule 1A)");
  assert.equal(byRule.get("5A")?.root_or_caused_by, "Root break");
  assert.equal(byRule.get("6A")?.root_or_caused_by, "Caused by 5A (Rule 5A)");
  assert.equal(byRule.get("3B")?.root_or_caused_by, "Independent break");
});

test("returns an empty result for a no-break page", () => {
  assert.deepEqual(resolveRootCauses([]), []);
});

test("selects the earliest configured root by decision stage, not candidate input order", () => {
  const dependentFirst = makeCandidate("4A", "Consequence", 2);
  const rootSecond = makeCandidate("3A", "Cost", 5);

  const resolved = resolveRootCauses([dependentFirst, rootSecond]);

  assert.equal(resolved[0].rule_id, "4A");
  assert.equal(resolved[0].root_or_caused_by, "Caused by 3A (Rule 3A)");
  assert.equal(resolved[1].root_or_caused_by, "Root break");
});

test("preserves every output field and does not calculate an existing priority score", () => {
  const candidate = makeCandidate("3B", "Cost", 3);
  candidate.priority_score = 6;

  const [resolved] = resolveRootCauses([candidate]);

  assert.deepEqual(
    { ...resolved, root_or_caused_by: candidate.root_or_caused_by },
    candidate,
  );
  assert.equal(resolved.priority_score, 6);
});