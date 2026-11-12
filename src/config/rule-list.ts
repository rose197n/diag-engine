export const RULE_LIST_VERSION = "v1";

export type RuleClass = "sequence" | "brief-only";

interface RuleDefinition {
  rule_id: string;
  name: string;
  class: RuleClass;
  active: boolean;
  J: boolean;
  verified: boolean;
}

export const RULE_REGISTRY = {
  "1A": { rule_id: "1A", name: "Outcome before recognition", class: "sequence", active: true, J: false, verified: true },
  "1B": { rule_id: "1B", name: "Recognition about others", class: "brief-only", active: true, J: true, verified: false },
  "1C": { rule_id: "1C", name: "Story, comparison or positioning before need", class: "sequence", active: true, J: false, verified: true },
  "2A": { rule_id: "2A", name: "Label, not scene", class: "brief-only", active: true, J: true, verified: false },
  "3A": { rule_id: "3A", name: "No cost before the solution", class: "sequence", active: true, J: false, verified: true },
  "3B": { rule_id: "3B", name: "Cost after the price", class: "sequence", active: true, J: false, verified: true },
  "4A": { rule_id: "4A", name: "Stable problem", class: "sequence", active: true, J: false, verified: true },
  "5A": { rule_id: "5A", name: "Method hidden", class: "sequence", active: true, J: false, verified: true },
  "5B": { rule_id: "5B", name: "Steps not linked to pains", class: "sequence", active: true, J: false, verified: true },
  "5C": { rule_id: "5C", name: "Feature stack dilutes the mechanism", class: "sequence", active: false, J: false, verified: false },
  "6A": { rule_id: "6A", name: "Proof before mechanism", class: "sequence", active: true, J: false, verified: true },
  "6B": { rule_id: "6B", name: "Promise and proof don't match", class: "brief-only", active: true, J: false, verified: false },
  "6C": { rule_id: "6C", name: "Proof the visitor can't read", class: "brief-only", active: true, J: false, verified: false },
  "6D": { rule_id: "6D", name: "Small number shown too early", class: "sequence", active: true, J: true, verified: false },
  "7A": { rule_id: "7A", name: "Result is not one number and one time frame", class: "brief-only", active: true, J: false, verified: false },
  "7B": { rule_id: "7B", name: "Price weighed against the wrong thing", class: "sequence", active: true, J: false, verified: true },
  "8A": { rule_id: "8A", name: "Ask before the problem", class: "sequence", active: true, J: false, verified: true },
  "8B": { rule_id: "8B", name: "Choice with no rule", class: "sequence", active: true, J: false, verified: true },
  "8C": { rule_id: "8C", name: "Unknown after the click", class: "sequence", active: true, J: false, verified: true },
  "8D": { rule_id: "8D", name: "Form asks what the page never answered", class: "sequence", active: true, J: false, verified: true },
  "8E": { rule_id: "8E", name: "Commitment before value", class: "sequence", active: true, J: true, verified: false },
} as const satisfies Record<string, RuleDefinition>;

export type RuleId = keyof typeof RULE_REGISTRY;

export const RULE_IDS = Object.keys(RULE_REGISTRY) as RuleId[];

export const RULE_LIST = Object.fromEntries(
  Object.entries(RULE_REGISTRY).map(([ruleId, definition]) => [ruleId, definition.name]),
) as Record<RuleId, string>;