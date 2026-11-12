import assert from "node:assert/strict";
import test from "node:test";

import type { DecisionBreakRecord, DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { buildDiagnosticOutput } from "./DiagnosticOutputBuilder.js";

function makeCandidate(ruleId: string, priority: number, section: number): DecisionBreakRecord {
  const stage: DecisionStage = "Cost";
  return {
    rule_id: ruleId,
    stage,
    break_name: `Break ${ruleId}`,
    quote: `Exact quote ${ruleId}`,
    position: `Section ${section} (${stage})`,
    they_think_now: `Visitor thought ${ruleId}`,
    they_need_to_think: `Needed thought ${ruleId}`,
    missing: `Missing element ${ruleId}`,
    root_or_caused_by: "Independent break",
    priority_score: priority,
    fix_in_sequence: `Existing sequence fix ${ruleId}`,
  };
}

test("0 breaks returns empty free and paid sets with the locked no-break message", () => {
  const output = buildDiagnosticOutput([]);

  assert.deepEqual(output.free.breaks, []);
  assert.equal(output.free.message, "No significant decision breaks found.");
  assert.deepEqual(output.paid.breaks, []);
});

test("1 break is returned in both views", () => {
  const output = buildDiagnosticOutput([makeCandidate("1A", 9, 1)]);

  assert.equal(output.free.breaks.length, 1);
  assert.equal(output.paid.breaks.length, 1);
});

test("2 breaks are returned in both views", () => {
  const output = buildDiagnosticOutput([
    makeCandidate("3A", 8, 2),
    makeCandidate("4A", 7, 4),
  ]);

  assert.equal(output.free.breaks.length, 2);
  assert.equal(output.paid.breaks.length, 2);
});

test("3 breaks are returned in both views", () => {
  const output = buildDiagnosticOutput([
    makeCandidate("3A", 8, 2),
    makeCandidate("4A", 7, 4),
    makeCandidate("7B", 6, 6),
  ]);

  assert.equal(output.free.breaks.length, 3);
  assert.equal(output.paid.breaks.length, 3);
});

test("more than 3 breaks returns exactly the top 3 in free and the full set in paid", () => {
  const candidates = [
    makeCandidate("1A", 8, 1),
    makeCandidate("3A", 10, 2),
    makeCandidate("4A", 7, 4),
    makeCandidate("7B", 9, 6),
    makeCandidate("8B", 6, 8),
  ];
  const output = buildDiagnosticOutput(candidates);

  assert.deepEqual(output.free.breaks.map((candidate) => candidate.rule_id), ["3A", "7B", "1A"]);
  assert.equal(output.paid.breaks.length, 5);
});

test("paid output retains all 11 fields and free contains only its allowed projection", () => {
  const candidate = makeCandidate("1A", 9, 1);
  const output = buildDiagnosticOutput([candidate]);

  assert.deepEqual(Object.keys(output.paid.breaks[0]), [
    "rule_id",
    "stage",
    "break_name",
    "quote",
    "position",
    "they_think_now",
    "they_need_to_think",
    "missing",
    "root_or_caused_by",
    "priority_score",
    "fix_in_sequence",
  ]);
  assert.deepEqual(Object.keys(output.free.breaks[0]), [
    "rule_id",
    "stage",
    "break_name",
    "quote",
    "position",
    "they_think_now",
    "they_need_to_think",
    "priority_score",
  ]);
});

test("preserves priority ordering in both output views", () => {
  const output = buildDiagnosticOutput([
    makeCandidate("3A", 7, 2),
    makeCandidate("1A", 10, 4),
    makeCandidate("4A", 8, 6),
  ]);

  assert.deepEqual(output.free.breaks.map((candidate) => candidate.priority_score), [10, 8, 7]);
  assert.deepEqual(output.paid.breaks.map((candidate) => candidate.priority_score), [10, 8, 7]);
});

test("copies only existing diagnostic reasoning and rejects incomplete candidates", () => {
  const candidate = makeCandidate("3A", 8, 2);
  const output = buildDiagnosticOutput([candidate]);

  assert.equal(output.paid.breaks[0].quote, candidate.quote);
  assert.equal(output.paid.breaks[0].they_think_now, candidate.they_think_now);
  assert.equal(output.paid.breaks[0].they_need_to_think, candidate.they_need_to_think);
  assert.equal(output.paid.breaks[0].missing, candidate.missing);
  assert.equal(output.paid.breaks[0].fix_in_sequence, candidate.fix_in_sequence);
  assert.throws(
    () => buildDiagnosticOutput([{ ...candidate, fix_in_sequence: undefined }]),
    /complete 11-field record/,
  );
});