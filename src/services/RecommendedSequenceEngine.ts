import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import { isCandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { RecommendedSequenceInputContract } from "../contracts/RecommendedSequenceOutput.js";
import { assertValidSectionIntelligenceResult, validateSectionIntelligenceResult } from "./SectionIntelligence.js";
import { runRecommendedSequenceStateMachine, type StateMachineResult } from "./RecommendedSequenceStateMachine.js";

export type PhaseOneEngineStatus = "validation_failed" | "no_violations" | "violations_found";

export interface PhaseOneEngineResult {
  status: PhaseOneEngineStatus;
  validation: { valid: boolean; errors: string[] };
  state_machine: StateMachineResult | null;
  confirmed_break_ids: CandidateBreak["rule_id"][];
  possible_break_ids: CandidateBreak["rule_id"][];
  operations: readonly [];
}

export function runRecommendedSequenceEnginePhaseOne(
  input: RecommendedSequenceInputContract,
): PhaseOneEngineResult {
  const validationErrors = validateSectionIntelligenceResult({
    sections: input.sections,
    material_lines: input.material_lines,
    page_facts: input.page_facts,
  });

  if (!Array.isArray(input.breaks)) {
    validationErrors.push("breaks must be an array.");
  } else {
    if (input.breaks.length > 4) validationErrors.push("breaks must not exceed the maximum of 4.");
    input.breaks.forEach((candidate, index) => {
      if (!isCandidateBreak(candidate)) validationErrors.push(`breaks[${index}] does not satisfy the CandidateBreak contract.`);
    });
  }

  if (validationErrors.length > 0) {
    return {
      status: "validation_failed",
      validation: { valid: false, errors: validationErrors },
      state_machine: null,
      confirmed_break_ids: [],
      possible_break_ids: [],
      operations: [],
    };
  }

  assertValidSectionIntelligenceResult({
    sections: input.sections,
    material_lines: input.material_lines,
    page_facts: input.page_facts,
  });
  const stateMachine = runRecommendedSequenceStateMachine({
    sections: input.sections,
    material_lines: input.material_lines,
    page_facts: input.page_facts,
  });

  return {
    status: stateMachine.violations.length === 0 ? "no_violations" : "violations_found",
    validation: { valid: true, errors: [] },
    state_machine: stateMachine,
    confirmed_break_ids: input.breaks.filter((candidate) => candidate.status === "confirmed").map((candidate) => candidate.rule_id),
    possible_break_ids: input.breaks.filter((candidate) => candidate.status === "possible").map((candidate) => candidate.rule_id),
    operations: [],
  };
}