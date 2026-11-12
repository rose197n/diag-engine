import assert from "node:assert/strict";
import test from "node:test";

import { RULE_IDS, RULE_REGISTRY } from "../../config/rule-list.js";
import { RECOMMENDED_SEQUENCE_CONFIG } from "../../config/recommended-sequence.js";
import type { DecisionBreakRecord } from "./DecisionBreak.js";
import { adaptDecisionBreak, isCandidateBreak } from "./CandidateBreak.js";

function makeDecisionBreak(ruleId: string): DecisionBreakRecord {
  return {
    rule_id: ruleId,
    stage: "Recognition",
    break_name: `Break ${ruleId}`,
    quote: "Exact page quote",
    position: "Section 2 (Recognition)",
    they_think_now: "Visitor thought",
    they_need_to_think: "Needed thought",
    missing: "Missing requirement",
    root_or_caused_by: "Root break",
    priority_score: 9,
    fix_in_sequence: "Existing fix field",
  };
}

test("CandidateBreak requires a confirmed or possible status", () => {
  const valid = adaptDecisionBreak(makeDecisionBreak("1A"));
  const withoutStatus: unknown = { ...valid, status: undefined };

  assert.equal(isCandidateBreak(valid), true);
  assert.equal(isCandidateBreak(withoutStatus), false);
});

test("CandidateBreak adapter applies the configured possible default to J rules", () => {
  assert.equal(adaptDecisionBreak(makeDecisionBreak("1B")).status, "possible");
  assert.equal(adaptDecisionBreak(makeDecisionBreak("1B"), "confirmed").status, "confirmed");
  assert.equal(adaptDecisionBreak(makeDecisionBreak("1A")).status, "confirmed");
  assert.throws(() => adaptDecisionBreak({ ...makeDecisionBreak("1A"), priority_score: undefined }), /missing its Phase 5 priority score/);
});

test("canonical registry includes the 21 rules and all locked metadata fields", () => {
  assert.deepEqual(RULE_IDS, [
    "1A", "1B", "1C", "2A", "3A", "3B", "4A", "5A", "5B", "5C", "6A",
    "6B", "6C", "6D", "7A", "7B", "8A", "8B", "8C", "8D", "8E",
  ]);
  assert.equal(RULE_IDS.length, 21);
  assert.equal(RULE_IDS.filter((ruleId) => RULE_REGISTRY[ruleId].active).length, 20);
  for (const ruleId of RULE_IDS) {
    const rule = RULE_REGISTRY[ruleId];
    assert.equal(rule.rule_id, ruleId);
    assert.equal(typeof rule.name, "string");
    assert.ok(rule.class === "sequence" || rule.class === "brief-only");
    assert.equal(typeof rule.active, "boolean");
    assert.equal(typeof rule.J, "boolean");
    assert.equal(typeof rule.verified, "boolean");
  }
  assert.equal(RULE_REGISTRY["5C"].active, false);
});

test("v1 configuration is versioned and has the exact locked gate and J settings", () => {
  assert.equal(RECOMMENDED_SEQUENCE_CONFIG.config_version, "v1");
  assert.equal(RECOMMENDED_SEQUENCE_CONFIG.ask_gate, "C");
  assert.deepEqual(RECOMMENDED_SEQUENCE_CONFIG.j_rules, ["1B", "2A", "6D", "8E"]);
  assert.equal(RECOMMENDED_SEQUENCE_CONFIG.j_default_status, "possible");
  assert.equal(RECOMMENDED_SEQUENCE_CONFIG.j_ops_until_confirmed, "none");
  assert.deepEqual(RECOMMENDED_SEQUENCE_CONFIG.disabled_rules, ["5C"]);
  assert.equal(RECOMMENDED_SEQUENCE_CONFIG.cost_selector, "price_boundary");
  assert.deepEqual(Object.keys(RECOMMENDED_SEQUENCE_CONFIG.stage_phrases), ["R", "P", "C", "Q", "M", "F", "D", "A"]);
});
