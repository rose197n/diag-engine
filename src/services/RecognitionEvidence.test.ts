import assert from "node:assert/strict";
import test from "node:test";

import { hasRecognitionEvidence, recognitionEvidenceOffset } from "./RecognitionEvidence.js";

test("bare application and booking states do not establish Recognition", () => {
  for (const content of ["You are applying.", "You are booking.", "You're booking.", "You are currently applying."]) {
    assert.equal(recognitionEvidenceOffset(content), -1, content);
    assert.equal(hasRecognitionEvidence(content), false, content);
  }
});

test("genuine Recognition is retained in ordinary, contextual, and mixed-stage text", () => {
  for (const content of [
    "You post. Nobody buys.",
    "You keep losing deals every month and wasting 12 hours.",
    "You are applying for jobs but nobody replies.",
  ]) {
    assert.equal(recognitionEvidenceOffset(content), 0, content);
    assert.equal(hasRecognitionEvidence(content), true, content);
  }
});
