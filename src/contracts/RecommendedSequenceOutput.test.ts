import assert from "node:assert/strict";
import test from "node:test";

import type { RecommendedSequenceOutput } from "./RecommendedSequenceOutput.js";

const emptyOutput = {
  engine_version: "v1",
  config_version: "v1",
  input_hash: "sha256:test",
  status: "no_change",
  current_sequence: [],
  breaks: [],
  root: null,
  recommended_sequence: [],
  changes: [],
  resulting_path: [],
  collect: [],
  verification: { rechecked: [], violations_remaining: [], blocked_by_collect: [], findings: [] },
  briefs: [],
  review_reasons: [],
  disabled_dropped: [],
} satisfies RecommendedSequenceOutput;

test("Part 8 output contract exposes all required paid sequence sections", () => {
  assert.deepEqual(Object.keys(emptyOutput), [
    "engine_version",
    "config_version",
    "input_hash",
    "status",
    "current_sequence",
    "breaks",
    "root",
    "recommended_sequence",
    "changes",
    "resulting_path",
    "collect",
    "verification",
    "briefs",
    "review_reasons",
    "disabled_dropped",
  ]);
});
