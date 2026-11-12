import { RULE_REGISTRY } from "./rule-list.js";

const RULES = Object.values(RULE_REGISTRY);

export const RECOMMENDED_SEQUENCE_CONFIG = {
  config_version: "v1",
  ask_gate: "C",
  j_rules: RULES.filter((rule) => rule.J).map((rule) => rule.rule_id),
  j_default_status: "possible",
  j_ops_until_confirmed: "none",
  disabled_rules: RULES.filter((rule) => !rule.active).map((rule) => rule.rule_id),
  cost_selector: "price_boundary",
  stage_phrases: {
    R: "a description of their own situation",
    P: "a name for what is going wrong",
    C: "the cost of the problem",
    Q: "the consequence of waiting",
    M: "how it works",
    F: "proof it worked for someone like them",
    D: "the result and the price",
    A: "a clear next step",
  },
} as const;

export type StageCode = keyof typeof RECOMMENDED_SEQUENCE_CONFIG.stage_phrases;