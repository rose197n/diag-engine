export const DECISION_SEQUENCE = [
  "Recognition",
  "Pain",
  "Cost",
  "Consequence",
  "Mechanism",
  "Proof",
  "Result and price",
  "Ask",
] as const;

export type DecisionStage = (typeof DECISION_SEQUENCE)[number];

export const stageOrder = new Map<DecisionStage, number>(
  DECISION_SEQUENCE.map((stage, index) => [stage, index]),
);
