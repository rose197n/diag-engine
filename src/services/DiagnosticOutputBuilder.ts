import type {
  CompleteBreakOutput,
  FinalDiagnosticOutput,
  FreeBreakOutput,
} from "../contracts/DiagnosticOutput.js";
import type { DecisionBreakRecord } from "../domain/diagnosis/DecisionBreak.js";
import { rankPriorityBreaks } from "./PriorityScorer.js";

const FREE_BREAK_LIMIT = 3;
const NO_BREAKS_MESSAGE = "No significant decision breaks found.";

function toCompleteBreakOutput(candidate: DecisionBreakRecord): CompleteBreakOutput {
  if (candidate.priority_score === undefined || candidate.fix_in_sequence === undefined) {
    throw new Error("Diagnostic output requires scored candidates with a complete 11-field record.");
  }

  return {
    rule_id: candidate.rule_id,
    stage: candidate.stage,
    break_name: candidate.break_name,
    quote: candidate.quote,
    position: candidate.position,
    they_think_now: candidate.they_think_now,
    they_need_to_think: candidate.they_need_to_think,
    missing: candidate.missing,
    root_or_caused_by: candidate.root_or_caused_by,
    priority_score: candidate.priority_score,
    fix_in_sequence: candidate.fix_in_sequence,
  };
}

function toFreeBreakOutput(candidate: CompleteBreakOutput): FreeBreakOutput {
  return {
    rule_id: candidate.rule_id,
    stage: candidate.stage,
    break_name: candidate.break_name,
    quote: candidate.quote,
    position: candidate.position,
    they_think_now: candidate.they_think_now,
    they_need_to_think: candidate.they_need_to_think,
    priority_score: candidate.priority_score,
  };
}

export function buildDiagnosticOutput(candidates: DecisionBreakRecord[]): FinalDiagnosticOutput {
  const ranked = rankPriorityBreaks(candidates).map(toCompleteBreakOutput);
  const freeBreaks = ranked.slice(0, FREE_BREAK_LIMIT).map(toFreeBreakOutput);

  return {
    free: {
      breaks: freeBreaks,
      ...(ranked.length === 0 ? { message: NO_BREAKS_MESSAGE } : {}),
    },
    paid: { breaks: ranked },
  };
}