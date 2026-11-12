export const PRIORITY_WEIGHTS_VERSION = "1.0.0";

export const PRIORITY_SCORE_FORMULA = {
  description:
    "Score = round(1 + 9 × (0.25×F1 + 0.30×F2 + 0.25×F3 + 0.20×F4))",
  weights: {
    F1: 0.25,
    F2: 0.3,
    F3: 0.25,
    F4: 0.2,
  },
  ruleWeightDefaults: {
    rootHigh: 1.0,
    standardHigh: 0.8,
    standardLow: 0.6,
  },
  hesitationStrength: {
    rules: {
      "1A": 1.0,
      "3A": 1.0,
      "3B": 1.0,
      "8A": 1.0,
      "4A": 0.8,
      "5A": 0.8,
      "6A": 0.8,
      "7B": 0.8,
      "8B": 0.8,
    },
    default: 0.6,
  },
  downstreamBreaks: {
    divisor: 3,
    cap: 1,
  },
  blocksAsk: {
    atOrBeforeFirstCommitOrPrice: 1,
    afterFirstCommitOrPrice: 0.5,
  },
  scoreBounds: {
    minimum: 1,
    maximum: 10,
  },
  stageReach: "(9 − stage number) ÷ 8",
  maxBreaks: 4,
};
