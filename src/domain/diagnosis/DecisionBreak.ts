export type DecisionStage =
  | "Recognition"
  | "Pain"
  | "Cost"
  | "Consequence"
  | "Mechanism"
  | "Proof"
  | "Result and price"
  | "Ask";

export interface DecisionBreakRecord {
  rule_id: string;
  stage: DecisionStage;
  break_name: string;
  quote: string;
  position: string;
  they_think_now: string;
  they_need_to_think: string;
  missing: string;
  root_or_caused_by: string;
  priority_score?: number;
  fix_in_sequence?: string;
}

export interface DiagnosticResult {
  breaks: DecisionBreakRecord[];
  note?: string;
}
