import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import { isCandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { RecommendedSequenceInputContract } from "../contracts/RecommendedSequenceOutput.js";
import type { RecommendedSequenceOutput } from "../contracts/RecommendedSequenceOutput.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { adaptDecisionBreak } from "../domain/diagnosis/CandidateBreak.js";
import { createTransformationState, type SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { generateSequenceOperations, type OperationTableResult } from "./OperationTable.js";
import { buildRecommendedSequenceOutput } from "./RecommendedSequenceOutputBuilder.js";
import { scoreAndRankPriorityBreaks } from "./PriorityScorer.js";
import { resolveRootCauses } from "./RootCauseResolver.js";
import { buildSectionIntelligence, assertValidSectionIntelligenceResult, validateSectionIntelligenceResult, type SectionIntelligenceResult } from "./SectionIntelligence.js";
import { tagPageDocument, type TaggedSection } from "./SectionTagger.js";
import { runRecommendedSequenceStateMachine, type StateMachineResult } from "./RecommendedSequenceStateMachine.js";
import { applySequenceOperation } from "./TransformationPrimitives.js";
import { verifyRecommendedSequence } from "./Verification.js";
import { RULE_REGISTRY } from "../config/rule-list.js";
import type { RuleId } from "../config/rule-list.js";
import { RECOMMENDED_SEQUENCE_CONFIG } from "../config/recommended-sequence.js";
import { RECOMMENDED_SEQUENCE_ENGINE_VERSION } from "../config/engine-version.js";
import { PRIORITY_SCORE_FORMULA } from "../config/priority-weights.js";

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function validatePageDocument(page: PageDocument): string[] {
  const errors: string[] = [];
  if (!page || typeof page !== "object") return ["PageDocument must be an object."];
  if (typeof page.title !== "string") errors.push("PageDocument.title must be a string.");
  if (typeof page.text !== "string") errors.push("PageDocument.text must be a string.");
  if (!Array.isArray(page.sections)) errors.push("PageDocument.sections must be an array.");
  if (page.coverage !== "full" && page.coverage !== "partial" && page.coverage !== "not_read") errors.push("PageDocument.coverage is invalid.");
  if (typeof page.wordCount !== "number" || !Number.isInteger(page.wordCount) || page.wordCount < 0) errors.push("PageDocument.wordCount must be a non-negative integer.");
  if (!Array.isArray(page.errors)) errors.push("PageDocument.errors must be an array.");
  else if (!page.errors.every((error) => typeof error === "string")) errors.push("PageDocument.errors must contain only strings.");
  if (page.sourceUrl !== undefined && typeof page.sourceUrl !== "string") errors.push("PageDocument.sourceUrl must be a string when present.");
  if (Array.isArray(page.sections)) {
    if (page.sections.length === 0) errors.push("PageDocument.sections must include the hero section at position 1.");
    page.sections.forEach((section, index) => {
      if (!section || typeof section !== "object") {
        errors.push(`PageDocument.sections[${index}] must be an object.`);
        return;
      }
      if (!Number.isInteger(section.index) || section.index !== index + 1) errors.push(`PageDocument.sections[${index}].index must match reading order.`);
      if (typeof section.content !== "string") errors.push(`PageDocument.sections[${index}].content must be a string.`);
      if (section.heading !== undefined && typeof section.heading !== "string") errors.push(`PageDocument.sections[${index}].heading must be a string when present.`);
    });
  }
  return errors;
}

function emptyOperationResult(reviewReasons: string[]): OperationTableResult {
  return {
    operations: [],
    collect: [],
    possible_break_ids: [],
    disabled_dropped: [],
    issues: [...reviewReasons],
    status: "needs_review",
    review_reasons: [...reviewReasons],
    blocked_operation_ids: [],
  };
}

function validationFailureOutput(page: PageDocument, errors: string[]): RecommendedSequenceOutput {
  const section_intelligence = { sections: [], material_lines: [], page_facts: {} } as unknown as SectionIntelligenceResult;
  const emptyState = createTransformationState([]);
  return buildRecommendedSequenceOutput({
    page,
    tagged_sections: [],
    section_intelligence,
    state_machine: { sections: [], violations: [] },
    breaks: [],
    operation_result: emptyOperationResult(errors),
    final_state: emptyState,
    verification: { status: "needs_review", rechecked: [], findings: [], review_reasons: [...errors] },
  });
}

function operationCycleReview(operationResult: OperationTableResult): boolean {
  return operationResult.review_reasons.some((reason) => reason.startsWith("Operation cycle detected:"));
}

function applyAcceptedOperations(
  intelligence: SectionIntelligenceResult,
  operationResult: OperationTableResult,
): { state: ReturnType<typeof createTransformationState>; lifecycle: Array<{ operation_id: string; accepted: boolean; applied: boolean }>; applied: SequenceOperation[]; reviewReasons: string[] } {
  const state = createTransformationState(intelligence.sections);
  const blocked = new Set(operationResult.blocked_operation_ids);
  const stopAll = operationCycleReview(operationResult);
  let transformed = state;
  const lifecycle: Array<{ operation_id: string; accepted: boolean; applied: boolean }> = [];
  const applied: SequenceOperation[] = [];
  const reviewReasons: string[] = [];

  for (const operation of operationResult.operations) {
    const accepted = !stopAll && !blocked.has(operation.operation_id);
    if (!accepted) {
      lifecycle.push({ operation_id: operation.operation_id, accepted: false, applied: false });
      continue;
    }
    const beforeIssueCount = transformed.issues.length;
    const next = applySequenceOperation(transformed, operation, intelligence.material_lines);
    const newIssues = next.issues.slice(beforeIssueCount);
    if (newIssues.length > 0) {
      const reason = `Operation ${operation.operation_id} could not be applied: ${newIssues.join(" ")}`;
      reviewReasons.push(reason);
      lifecycle.push({ operation_id: operation.operation_id, accepted: false, applied: false });
      transformed = { ...transformed, issues: [...transformed.issues, reason] };
      continue;
    }
    transformed = next;
    applied.push(operation);
    lifecycle.push({ operation_id: operation.operation_id, accepted: true, applied: true });
  }
  return { state: transformed, lifecycle, applied, reviewReasons };
}

export interface RecommendedSequenceArtifacts {
  page: PageDocument;
  tagged_sections: TaggedSection[];
  section_intelligence: SectionIntelligenceResult;
  state_machine: StateMachineResult;
  breaks: CandidateBreak[];
  operation_result: OperationTableResult;
  section_contract_validated?: true;
}

export interface RecommendedSequenceEngineConfiguration {
  engine_version: typeof RECOMMENDED_SEQUENCE_ENGINE_VERSION;
  config_version: typeof RECOMMENDED_SEQUENCE_CONFIG.config_version;
  confirmed_j_rule_ids?: readonly RuleId[];
}

export const DEFAULT_RECOMMENDED_SEQUENCE_ENGINE_CONFIGURATION: RecommendedSequenceEngineConfiguration = Object.freeze({
  engine_version: RECOMMENDED_SEQUENCE_ENGINE_VERSION,
  config_version: RECOMMENDED_SEQUENCE_CONFIG.config_version,
  confirmed_j_rule_ids: Object.freeze([]),
});

export class RecommendedSequenceEngineExecutionError extends Error {
  readonly phase: string;

  constructor(phase: string, cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    super(`Recommended Sequence Engine failed during ${phase}: ${detail}`, { cause });
    this.name = "RecommendedSequenceEngineExecutionError";
    this.phase = phase;
  }
}

function runPhase<T>(phase: string, action: () => T): T {
  try {
    return action();
  } catch (cause) {
    throw new RecommendedSequenceEngineExecutionError(phase, cause);
  }
}

function validateEngineConfiguration(configuration: unknown): string[] {
  if (typeof configuration !== "object" || configuration === null) return ["Engine configuration must be an object."];
  const config = configuration as Record<string, unknown>;
  const errors: string[] = [];
  if (config.engine_version !== RECOMMENDED_SEQUENCE_ENGINE_VERSION) errors.push("Engine configuration version does not match the implementation.");
  if (config.config_version !== RECOMMENDED_SEQUENCE_CONFIG.config_version) errors.push("Recommended Sequence config version does not match the implementation.");
  if (config.confirmed_j_rule_ids !== undefined) {
    if (!Array.isArray(config.confirmed_j_rule_ids)) {
      errors.push("confirmed_j_rule_ids must be an array when provided.");
    } else {
      const seen = new Set<string>();
      config.confirmed_j_rule_ids.forEach((value, index) => {
        if (typeof value !== "string" || !Object.hasOwn(RULE_REGISTRY, value)) {
          errors.push(`confirmed_j_rule_ids[${index}] is not a registered rule ID.`);
          return;
        }
        if (!RULE_REGISTRY[value as RuleId].J) errors.push(`confirmed_j_rule_ids[${index}] is not a J-rule.`);
        if (seen.has(value)) errors.push(`confirmed_j_rule_ids[${index}] is duplicated.`);
        seen.add(value);
      });
    }
  }
  return errors;
}

export function finalizeRecommendedSequenceArtifacts(artifacts: RecommendedSequenceArtifacts): RecommendedSequenceOutput {
  const { page, tagged_sections, section_intelligence, state_machine, breaks, operation_result: generated } = artifacts;
  const possibleJ = breaks.filter((candidate) => candidate.status === "possible" && RULE_REGISTRY[candidate.rule_id].J);
  const statusReasons = [
    ...generated.issues,
    ...generated.review_reasons,
    ...possibleJ.map((candidate) => `Possible J-rule break ${candidate.rule_id} remains unconfirmed and requires review.`),
    ...generated.disabled_dropped.map((ruleId) => `Disabled rule ${ruleId} was dropped and requires review.`),
  ];
  const operationResult: OperationTableResult = {
    ...generated,
    status: statusReasons.length > 0 ? "needs_review" : generated.status,
    review_reasons: unique(statusReasons),
  };
  const applied = runPhase("phase6_operation_application", () => applyAcceptedOperations(section_intelligence, operationResult));
  const reviewReasons = unique([...operationResult.review_reasons, ...applied.reviewReasons]);
  const finalStatus = reviewReasons.length > 0 ? "needs_review"
    : operationResult.operations.length === 0 ? "no_change" : "ok";
  const verification = runPhase("phase4_verification", () => verifyRecommendedSequence({
    original_page: page,
    original_tagged_sections: tagged_sections,
    section_intelligence,
    original_breaks: breaks,
    final_state: applied.state,
    operations: applied.applied,
    prior_status: finalStatus,
    review_reasons: reviewReasons,
  }));

  return runPhase("phase5_output", () => buildRecommendedSequenceOutput({
    page,
    tagged_sections,
    section_intelligence,
    state_machine,
    breaks,
    operation_result: operationResult,
    final_state: applied.state,
    verification,
    operation_lifecycle: applied.lifecycle,
    ...(artifacts.section_contract_validated ? { section_contract_validated: true as const } : {}),
  }));
}

export function runRecommendedSequenceEngine(
  page: PageDocument,
  configuration: RecommendedSequenceEngineConfiguration,
): RecommendedSequenceOutput {
  const configErrors = runPhase("configuration_validation", () => validateEngineConfiguration(configuration));
  if (configErrors.length > 0) return validationFailureOutput(page, configErrors);
  const pageErrors = runPhase("page_validation", () => validatePageDocument(page));
  if (pageErrors.length > 0) return validationFailureOutput(page, pageErrors);

  const taggedSections = runPhase("section_tagging", () => tagPageDocument(page));
  const intelligence = runPhase("section_intelligence", () => buildSectionIntelligence(page, taggedSections));

  const detected = runPhase("break_detection", () => findDecisionBreakCandidates(page, taggedSections));
  const rooted = runPhase("dependency_resolution", () => resolveRootCauses(detected));
  const ranked = runPhase("priority_scoring", () => scoreAndRankPriorityBreaks(rooted));
  const confirmedJRules = new Set(configuration.confirmed_j_rule_ids ?? []);
  const breaks = runPhase("candidate_adaptation", () => ranked.slice(0, PRIORITY_SCORE_FORMULA.maxBreaks).map((record) => adaptDecisionBreak(record,
    confirmedJRules.has(record.rule_id as RuleId) ? "confirmed" : undefined,
  )));
  const phaseOne = runPhase("phase_one_contract_validation", () => runRecommendedSequenceEnginePhaseOne({
    sections: intelligence.sections,
    material_lines: intelligence.material_lines,
    page_facts: intelligence.page_facts,
    breaks,
  }));
  if (!phaseOne.validation.valid || !phaseOne.state_machine) {
    return validationFailureOutput(page, phaseOne.validation.errors);
  }

  const generated = runPhase("operation_generation_and_resolution", () => generateSequenceOperations(intelligence, breaks, phaseOne.state_machine!));
  return runPhase("application_verification_and_output", () => finalizeRecommendedSequenceArtifacts({
    page,
    tagged_sections: taggedSections,
    section_intelligence: intelligence,
    state_machine: phaseOne.state_machine!,
    breaks,
    operation_result: generated,
    section_contract_validated: true,
  }));
}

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
