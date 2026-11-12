import { RULE_REGISTRY, type RuleId } from "../../config/rule-list.js";
import { RECOMMENDED_SEQUENCE_CONFIG } from "../../config/recommended-sequence.js";
import type { DecisionBreakRecord, DecisionStage } from "./DecisionBreak.js";

export type CandidateBreakStatus = "confirmed" | "possible";
const DECISION_STAGES = new Set<DecisionStage>([
  "Recognition", "Pain", "Cost", "Consequence", "Mechanism", "Proof", "Result and price", "Ask",
]);

export interface CandidateBreak {
  rule_id: RuleId;
  name: string;
  stage: DecisionStage;
  quote: string;
  position: string;
  they_think_now: string;
  they_need_to_think: string;
  missing: string;
  priority: number;
  root_or_caused_by: string;
  status: CandidateBreakStatus;
}

export function isCandidateBreak(value: unknown): value is CandidateBreak {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.rule_id === "string" && candidate.rule_id in RULE_REGISTRY &&
    typeof candidate.name === "string" && typeof candidate.stage === "string" && DECISION_STAGES.has(candidate.stage as DecisionStage) &&
    typeof candidate.quote === "string" && typeof candidate.position === "string" &&
    typeof candidate.they_think_now === "string" && typeof candidate.they_need_to_think === "string" &&
    typeof candidate.missing === "string" && typeof candidate.priority === "number" && Number.isFinite(candidate.priority) &&
    typeof candidate.root_or_caused_by === "string" &&
    (candidate.status === "confirmed" || candidate.status === "possible");
}

export function adaptDecisionBreak(
  record: DecisionBreakRecord,
  status?: CandidateBreakStatus,
): CandidateBreak {
  if (!(record.rule_id in RULE_REGISTRY)) {
    throw new Error(`Unknown canonical rule ID: ${record.rule_id}`);
  }
  if (record.priority_score === undefined || !Number.isFinite(record.priority_score)) {
    throw new Error(`Candidate ${record.rule_id} is missing its Phase 5 priority score.`);
  }

  const rule = RULE_REGISTRY[record.rule_id as RuleId];
  const resolvedStatus = status ?? (rule.J
    ? RECOMMENDED_SEQUENCE_CONFIG.j_default_status
    : "confirmed");

  return {
    rule_id: record.rule_id as RuleId,
    name: record.break_name,
    stage: record.stage,
    quote: record.quote,
    position: record.position,
    they_think_now: record.they_think_now,
    they_need_to_think: record.they_need_to_think,
    missing: record.missing,
    priority: record.priority_score,
    root_or_caused_by: record.root_or_caused_by,
    status: resolvedStatus,
  };
}