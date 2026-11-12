export interface BreakOutput {
  rule_id: string;
  stage: string;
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

export type CompleteBreakOutput = Omit<BreakOutput, "priority_score" | "fix_in_sequence"> & {
  priority_score: number;
  fix_in_sequence: string;
};

export type FreeBreakOutput = Pick<
  CompleteBreakOutput,
  | "rule_id"
  | "stage"
  | "break_name"
  | "quote"
  | "position"
  | "they_think_now"
  | "they_need_to_think"
  | "priority_score"
>;

export interface FreeDiagnosisOutput {
  breaks: FreeBreakOutput[];
  message?: string;
}

export interface PaidDiagnosisOutput {
  breaks: CompleteBreakOutput[];
}

export interface FinalDiagnosticOutput {
  free: FreeDiagnosisOutput;
  paid: PaidDiagnosisOutput;
}

export interface DiagnosticsResponse {
  breaks: BreakOutput[];
  freeView?: BreakOutput[];
  paidView?: BreakOutput[];
  message?: string;
}
