import type { RuleId } from "../config/rule-list.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { SectionElementType } from "../services/SectionIntelligence.js";

export type RecommendedSequenceStatus = "ok" | "no_change" | "needs_review";
export type SequenceOperation = "KEEP" | "MOVE" | "INSERT" | "EXTRACT" | "SPLIT" | "DEMOTE" | "ATTACH" | "DEFER" | "BRIEF" | "COLLECT";
export type RecommendedSequenceAction = "KEEP" | "MOVE" | "INSERT" | "EXTRACT" | "ATTACH" | "DEFER";

export interface CurrentSequenceEntry {
  order: number;
  section_id: string;
  label: string;
  stage_tags: StageCode[];
  element_type: SectionElementType;
  has: StageCode[];
  lacks: StageCode[];
  break_ids: RuleId[];
}

export interface RecommendedSequenceBreak {
  number: number;
  rule_id: RuleId;
  name: string;
  priority: number;
  status: CandidateBreak["status"];
  operation_ids: string[];
  verification: Array<{ outcome: "resolved" | "still_present" | "newly_introduced" }>;
}

export interface RecommendedSequenceRoot {
  rule_id: RuleId;
  name: string;
  resolves: RuleId[];
}

export interface RecommendedSequenceStep {
  order: number;
  action: RecommendedSequenceAction;
  section_id: string | null;
  new_block_id?: string;
  stage_tags: StageCode[];
  job: string;
  target_thought: string;
  source: string[] | "needs input";
  brief: string;
}

export interface RecommendedSequenceChange {
  id: string;
  op: SequenceOperation;
  rule_ids: RuleId[];
  status: "ready" | "needs_input";
  proposed: true;
  accepted: boolean;
  applied: boolean;
  verification_status: "verified" | "failed" | "not_verified";
  section_id: string | null;
  affected_section_ids: string[];
  affected_element_ids: string[];
  affected_material_line_ids: string[];
  from: number | null;
  to: number | null;
  anchor: string | null;
  reason: string;
  verification: Array<{ rule_id: RuleId; outcome: "resolved" | "still_present" | "newly_introduced" }>;
}

export interface ResultingPathStep {
  step: number;
  stage: StageCode[];
  section_ids: string[];
  state_after: StageCode[];
  target_thought: string;
}

export interface SequenceCollectItem {
  id: string;
  rule_id: RuleId;
  item: string;
}

export interface SequenceVerification {
  rechecked: RuleId[];
  violations_remaining: RuleId[];
  blocked_by_collect: RuleId[];
  findings: Array<{ rule_id: RuleId; outcome: "resolved" | "still_present" | "newly_introduced" }>;
}

export interface SequenceBrief {
  rule_id: RuleId;
  section_id: string;
  note: string;
}

export interface RecommendedSequenceOutput {
  engine_version: string;
  config_version: string;
  input_hash: string;
  status: RecommendedSequenceStatus;
  current_sequence: CurrentSequenceEntry[];
  breaks: RecommendedSequenceBreak[];
  root: RecommendedSequenceRoot | null;
  recommended_sequence: RecommendedSequenceStep[];
  changes: RecommendedSequenceChange[];
  resulting_path: ResultingPathStep[];
  collect: SequenceCollectItem[];
  verification: SequenceVerification;
  briefs: SequenceBrief[];
  review_reasons: string[];
  disabled_dropped: RuleId[];
}

export interface RecommendedSequenceInputContract {
  sections: import("../services/SectionIntelligence.js").IntelligenceSection[];
  material_lines: import("../services/SectionIntelligence.js").MaterialLine[];
  page_facts: import("../services/SectionIntelligence.js").SectionIntelligencePageFacts;
  breaks: CandidateBreak[];
}
