import type { DiagnosticResult, DecisionBreakRecord } from "../domain/diagnosis/DecisionBreak.js";

export interface DiagnosticPipelineInput {
  sections: string[];
  pageUrl?: string;
}

export function runDiagnosticPipeline(_: DiagnosticPipelineInput): DiagnosticResult {
  return {
    breaks: [],
    note: "Architecture complete. Diagnosis logic is intentionally deferred until the framework contract and execution pipeline are implemented.",
  };
}

export function rankBreaks(breaks: DecisionBreakRecord[]): DecisionBreakRecord[] {
  return [...breaks].sort((a, b) => {
    const aPriority = a.priority_score ?? 1;
    const bPriority = b.priority_score ?? 1;
    return bPriority - aPriority;
  });
}
