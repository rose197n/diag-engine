import { createHash } from "node:crypto";
import { RULE_REGISTRY, type RuleId } from "../config/rule-list.js";
import { RECOMMENDED_SEQUENCE_CONFIG, type StageCode } from "../config/recommended-sequence.js";
import { RECOMMENDED_SEQUENCE_ENGINE_VERSION } from "../config/engine-version.js";
import { RECOMMENDED_SEQUENCE_REASON_TEMPLATES } from "../config/recommended-sequence-reasons.js";
import type {
  CurrentSequenceEntry,
  RecommendedSequenceBreak,
  RecommendedSequenceChange,
  RecommendedSequenceOutput,
  RecommendedSequenceStep,
  ResultingPathStep,
  SequenceBrief,
  SequenceCollectItem,
  SequenceVerification,
} from "../contracts/RecommendedSequenceOutput.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import type { SequenceOperation, TransformationState } from "../domain/diagnosis/SequenceOperation.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { resolveRecommendedSequenceStatus, type VerificationResult } from "./Verification.js";
import type { StateMachineResult } from "./RecommendedSequenceStateMachine.js";
import { runRecommendedSequenceStateMachine } from "./RecommendedSequenceStateMachine.js";
import type { TaggedSection } from "./SectionTagger.js";
import type { SectionIntelligenceResult } from "./SectionIntelligence.js";
import type { OperationTableResult } from "./OperationTable.js";
import { validateSectionIntelligenceResult } from "./SectionIntelligence.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";

const STAGE_ORDER: readonly StageCode[] = ["R", "P", "C", "Q", "M", "F", "D", "A"];
const STAGE_BY_CODE = {
  R: "Recognition",
  P: "Pain",
  C: "Cost",
  Q: "Consequence",
  M: "Mechanism",
  F: "Proof",
  D: "Result and price",
  A: "Ask",
} as const satisfies Record<StageCode, DecisionStage>;
const STAGE_BY_NAME = Object.fromEntries(Object.entries(STAGE_BY_CODE).map(([code, name]) => [name, code])) as Record<DecisionStage, StageCode>;
const DEFAULT_THOUGHTS: Record<StageCode, string> = {
  R: "This is my situation.",
  P: "Something is off.",
  C: "This is already costing me.",
  Q: "It gets worse if I wait.",
  M: "Now I see how this works.",
  F: "It worked for someone like me.",
  D: "I know what I get and what it costs.",
  A: "Taking the next step makes sense.",
};

export interface RecommendedSequenceOutputInput {
  page: PageDocument;
  tagged_sections: TaggedSection[];
  section_intelligence: SectionIntelligenceResult;
  state_machine: StateMachineResult;
  breaks: CandidateBreak[];
  operation_result: OperationTableResult;
  final_state: TransformationState;
  verification: VerificationResult;
  operation_lifecycle?: Array<{ operation_id: string; accepted: boolean; applied: boolean }>;
  section_contract_validated?: true;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function orderedStages(stages: StageCode[]): StageCode[] {
  const found = new Set(stages);
  return STAGE_ORDER.filter((stage) => found.has(stage));
}

function registryOrder(ruleId: RuleId): number {
  return Object.keys(RULE_REGISTRY).indexOf(ruleId);
}

function positionNumber(position: string): number {
  return Number.parseInt(position.match(/Section\s+(\d+)/i)?.[1] ?? "", 10) || Number.MAX_SAFE_INTEGER;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize((value as Record<string, unknown>)[key])]));
  }
  return value;
}

function inputHash(input: RecommendedSequenceOutputInput): string {
  const canonicalInput = canonicalize({
    engine_version: RECOMMENDED_SEQUENCE_ENGINE_VERSION,
    config: RECOMMENDED_SEQUENCE_CONFIG,
    rules: RULE_REGISTRY,
    page: input.page,
    tagged_sections: input.tagged_sections,
    section_intelligence: input.section_intelligence,
    breaks: input.breaks,
  });
  return `sha256:${createHash("sha256").update(JSON.stringify(canonicalInput)).digest("hex")}`;
}

function sectionLabel(input: RecommendedSequenceOutputInput, sectionId?: string): string {
  if (!sectionId) return "";
  return input.section_intelligence.sections.find((section) => section.id === sectionId)?.label ??
    input.final_state.nodes.find((node) => node.id === sectionId)?.label_key ?? sectionId;
}

function ruleBreak(ruleIds: RuleId[], breaks: CandidateBreak[]): CandidateBreak | undefined {
  return ruleIds.flatMap((ruleId) => breaks.filter((candidate) => candidate.rule_id === ruleId))[0];
}

function stagePhrases(stages: StageCode[]): string {
  const phrases = orderedStages(stages).map((stage) => RECOMMENDED_SEQUENCE_CONFIG.stage_phrases[stage]);
  if (phrases.length < 2) return phrases[0] ?? "";
  if (phrases.length === 2) return `${phrases[0]} and ${phrases[1]}`;
  return `${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}`;
}

function stateRecord(stateMachine: StateMachineResult, sectionId?: string) {
  return sectionId ? stateMachine.sections.find((section) => section.section_id === sectionId) : undefined;
}

function operationSectionId(operation: SequenceOperation): string | undefined {
  switch (operation.op) {
    case "MOVE": return operation.section_id;
    case "KEEP":
    case "BRIEF": return operation.section_id;
    case "SPLIT": return operation.source_section_id;
    case "DEMOTE": return operation.source_section_id;
    case "DEFER": return operation.source_section_id;
    case "ATTACH": return operation.anchor.section_id;
    case "INSERT":
    case "EXTRACT": return operation.source_section_ids[0] ?? operation.anchor.section_id;
    case "COLLECT": return operation.source_section_ids[0];
  }
}

function firstRequiringRecord(operation: SequenceOperation, input: RecommendedSequenceOutputInput) {
  if (operation.op !== "INSERT" && operation.op !== "EXTRACT") return undefined;
  const supplied = operation.block.stage_tags;
  return input.state_machine.sections.find((record) =>
    record.required_stages.some((stage) => supplied.includes(stage)) &&
    record.missing_stages.some((stage) => supplied.includes(stage)),
  );
}

function operationContextRecord(operation: SequenceOperation, input: RecommendedSequenceOutputInput) {
  const firstRequiring = firstRequiringRecord(operation, input);
  if (firstRequiring) return firstRequiring;
  if (operation.op === "INSERT" || operation.op === "EXTRACT") {
    return stateRecord(input.state_machine, operation.anchor.section_id);
  }
  const id = operationSectionId(operation) ?? ("anchor" in operation ? operation.anchor.section_id : undefined);
  return stateRecord(input.state_machine, id);
}

function isCommitButtonOperation(operation: SequenceOperation, input: RecommendedSequenceOutputInput): boolean {
  if (operation.op === "DEMOTE") return true;
  const elementIds = operation.source_element_ids;
  return elementIds.some((id) => input.section_intelligence.sections.some((section) =>
    section.elements_inside.some((element) => element.id === id && element.type === "commit_button"),
  ));
}

function operationRequiredStages(operation: SequenceOperation, input: RecommendedSequenceOutputInput): StageCode[] {
  if (isCommitButtonOperation(operation, input)) {
    const hasConsequence = input.final_state.nodes.some((node) => node.stage_tags.includes("Q"));
    return ["R", "C", ...(hasConsequence ? ["Q" as const] : [])];
  }
  if (operation.op === "INSERT" || operation.op === "EXTRACT") {
    const firstRequiring = firstRequiringRecord(operation, input);
    return orderedStages(firstRequiring?.required_stages ?? operation.required_stages);
  }
  const record = operationContextRecord(operation, input);
  if (record?.required_stages.length) return orderedStages(record.required_stages);
  return orderedStages(operation.required_stages);
}

function stageBefore(operation: SequenceOperation, input: RecommendedSequenceOutputInput): StageCode[] {
  return operationContextRecord(operation, input)?.state_before ?? [];
}

function missingStages(operation: SequenceOperation, input: RecommendedSequenceOutputInput): StageCode[] {
  const before = new Set(stageBefore(operation, input));
  const missing = operationRequiredStages(operation, input).filter((stage) => !before.has(stage));
  if (missing.length > 0) return missing;
  const relevantBreak = ruleBreak(operation.rule_ids, input.breaks);
  return [relevantBreak ? STAGE_BY_NAME[relevantBreak.stage] : operationStage(operation, input)];
}

function operationStage(operation: SequenceOperation, input: RecommendedSequenceOutputInput): StageCode {
  if ("block" in operation && operation.block.stage_tags[0]) return operation.block.stage_tags[0];
  const sectionId = operationSectionId(operation);
  return input.section_intelligence.sections.find((section) => section.id === sectionId)?.stage_tags[0] ?? "R";
}

function thoughts(operation: SequenceOperation, input: RecommendedSequenceOutputInput): { now: string; need: string } {
  const relevantBreak = ruleBreak(operation.rule_ids, input.breaks);
  const stage = relevantBreak ? STAGE_BY_NAME[relevantBreak.stage] : operationStage(operation, input);
  return {
    now: relevantBreak?.they_think_now || DEFAULT_THOUGHTS[stage],
    need: relevantBreak?.they_need_to_think || DEFAULT_THOUGHTS[stage],
  };
}

function anchorId(operation: SequenceOperation): string | undefined {
  if (operation.op === "MOVE" || operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH" || operation.op === "DEMOTE") {
    return operation.anchor.section_id;
  }
  if (operation.op === "DEFER") return operation.submit_anchor.section_id;
  return undefined;
}

function anchorName(operation: SequenceOperation, input: RecommendedSequenceOutputInput): string {
  if (operation.op === "DEFER") return "SUBMIT";
  const id = anchorId(operation);
  return sectionLabel(input, id) || id || "";
}

function sourcePosition(operation: SequenceOperation, input: RecommendedSequenceOutputInput): number | null {
  if (operation.op === "ATTACH" && operation.source_section_ids[0]) {
    return input.section_intelligence.sections.find((section) => section.id === operation.source_section_ids[0])?.position ?? null;
  }
  const sectionId = operationSectionId(operation);
  return input.section_intelligence.sections.find((section) => section.id === sectionId)?.position ?? null;
}

function finalPosition(sectionId: string | undefined, input: RecommendedSequenceOutputInput): number | null {
  if (!sectionId) return null;
  const index = input.final_state.nodes.findIndex((node) => node.id === sectionId || node.source_section_ids.includes(sectionId));
  return index < 0 ? null : index + 1;
}

function operationFrom(operation: SequenceOperation, input: RecommendedSequenceOutputInput): number | null {
  if (operation.op === "INSERT") {
    return firstRequiringRecord(operation, input)?.position ?? sourcePosition(operation, input);
  }
  return sourcePosition(operation, input);
}

function operationTo(operation: SequenceOperation, input: RecommendedSequenceOutputInput): number | null {
  return finalPosition(anchorId(operation), input);
}

function operationElement(operation: SequenceOperation, input: RecommendedSequenceOutputInput): string {
  const elementId = operation.op === "DEMOTE" ? operation.commit_button_id
    : operation.op === "DEFER" ? operation.element_id
      : operation.source_element_ids[0];
  if (elementId) {
    const element = input.final_state.elements.find((item) => item.id === elementId);
    if (element) return element.quote;
  }
  if (operation.source_material_line_ids[0]) {
    const material = input.section_intelligence.material_lines.find((line) => line.id === operation.source_material_line_ids[0]);
    if (material) return material.quote;
  }
  if (operation.op === "ATTACH" || operation.op === "INSERT" || operation.op === "EXTRACT") {
    return operation.block.label_key;
  }
  const id = operationSectionId(operation);
  return sectionLabel(input, id) || id || "";
}

function operationPositionPhrase(operation: SequenceOperation): string {
  switch (operation.op) {
    case "ATTACH": return operation.side === "next_to" ? "beside" : operation.side;
    case "DEFER": return "after";
    case "DEMOTE": return "as a link to";
    default: return "after";
  }
}

function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{([a-z_]+)\}/g, (_match, key: string) => values[key] ?? "");
}

function reasonFor(operation: SequenceOperation, input: RecommendedSequenceOutputInput): string {
  const required = operationRequiredStages(operation, input);
  const missing = stagePhrases(missingStages(operation, input));
  const statePhrase = stagePhrases(required);
  const { now, need } = thoughts(operation, input);
  const from = String(operationFrom(operation, input) ?? "");
  const anchor = anchorName(operation, input);
  if (operation.op === "MOVE") {
    return renderTemplate(RECOMMENDED_SEQUENCE_REASON_TEMPLATES.MOVE, {
      section: sectionLabel(input, operation.section_id),
      from,
      missing_phrase: missing,
      they_think_now: now,
      anchor,
      state_phrase: statePhrase,
      they_need_to_think: need,
    });
  }
  if (operation.op === "INSERT" || operation.op === "EXTRACT") {
    const firstRecord = firstRequiringRecord(operation, input);
    const firstSection = sectionLabel(input, firstRecord?.section_id ?? operation.anchor.section_id);
    return renderTemplate(RECOMMENDED_SEQUENCE_REASON_TEMPLATES.INSERT_EXTRACT, {
      first_requiring_section: firstSection,
      missing_phrase: missing,
      they_think_now: now,
      they_need_to_think: need,
    });
  }
  const position_phrase = operationPositionPhrase(operation);
  return renderTemplate(RECOMMENDED_SEQUENCE_REASON_TEMPLATES.ATTACH_DEFER_DEMOTE, {
    element: operationElement(operation, input),
    from,
    missing_phrase: missing,
    position_phrase,
    anchor,
    state_phrase: statePhrase,
    they_need_to_think: need,
  });
}

function sourceMaterialIds(operation: SequenceOperation): string[] {
  return [...operation.source_material_line_ids];
}

function changeSectionId(operation: SequenceOperation): string | null {
  return operationSectionId(operation) ?? null;
}

function verificationForRules(ruleIds: RuleId[], input: RecommendedSequenceOutputInput) {
  return input.verification.findings.filter((finding) => ruleIds.includes(finding.rule_id));
}

function isReportedChange(operation: SequenceOperation): boolean {
  return operation.op === "MOVE" || operation.op === "INSERT" || operation.op === "EXTRACT" ||
    operation.op === "ATTACH" || operation.op === "DEFER" || operation.op === "DEMOTE";
}

function buildChange(
  operation: SequenceOperation,
  input: RecommendedSequenceOutputInput,
  lifecycle?: { accepted: boolean; applied: boolean },
): RecommendedSequenceChange {
  const affectedSectionIds = unique([
    ...operation.source_section_ids,
    ...(operationSectionId(operation) ? [operationSectionId(operation)!] : []),
    ...(anchorId(operation) ? [anchorId(operation)!] : []),
  ]);
  const affectedElementIds = unique([
    ...operation.source_element_ids,
    ...(operation.op === "MOVE" && operation.element_id ? [operation.element_id] : []),
    ...(operation.op === "DEMOTE" ? [operation.commit_button_id] : []),
    ...(operation.op === "DEFER" ? [operation.element_id] : []),
    ...(operation.op === "EXTRACT" && operation.source_element_id ? [operation.source_element_id] : []),
  ]);
  const findings = verificationForRules(operation.rule_ids, input);
  const verificationStatus = findings.some((finding) => finding.outcome !== "resolved")
    ? "failed"
    : findings.length > 0 ? "verified" : "not_verified";
  return {
    id: operation.operation_id,
    op: operation.op,
    rule_ids: [...operation.rule_ids],
    status: operation.status,
    proposed: true,
    accepted: lifecycle?.accepted ?? true,
    applied: lifecycle?.applied ?? true,
    verification_status: verificationStatus,
    section_id: changeSectionId(operation),
    affected_section_ids: affectedSectionIds,
    affected_element_ids: affectedElementIds,
    affected_material_line_ids: sourceMaterialIds(operation),
    from: operationFrom(operation, input),
    to: operationTo(operation, input),
    anchor: anchorName(operation, input) || null,
    reason: lifecycle && (!lifecycle.accepted || !lifecycle.applied) ? "" : reasonFor(operation, input),
    verification: findings,
  };
}

function recommendedAction(operation: SequenceOperation): RecommendedSequenceStep["action"] | null {
  switch (operation.op) {
    case "MOVE": return "MOVE";
    case "INSERT": return "INSERT";
    case "EXTRACT": return "EXTRACT";
    case "ATTACH": return "ATTACH";
    case "DEFER": return "DEFER";
    default: return null;
  }
}

function buildRecommendedStep(
  operation: SequenceOperation,
  order: number,
  input: RecommendedSequenceOutputInput,
  lifecycle?: { accepted: boolean; applied: boolean },
): RecommendedSequenceStep | null {
  if (lifecycle && (!lifecycle.accepted || !lifecycle.applied)) return null;
  const action = recommendedAction(operation);
  if (!action) return null;
  const rule = RULE_REGISTRY[operation.rule_ids[0]];
  const ruleBreakRecord = ruleBreak(operation.rule_ids, input.breaks);
  const stageTags = "block" in operation
    ? [...operation.block.stage_tags]
    : input.section_intelligence.sections.find((section) => section.id === operationSectionId(operation))?.stage_tags ?? [];
  const sourceIds = unique([...operation.source_material_line_ids, ...operation.source_element_ids]);
  return {
    order,
    action,
    section_id: operationSectionId(operation) ?? null,
    ...(operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH" ? { new_block_id: operation.block.id } : {}),
    stage_tags: stageTags,
    job: rule.name,
    target_thought: ruleBreakRecord?.they_need_to_think || DEFAULT_THOUGHTS[operationStage(operation, input)],
    source: operation.status === "needs_input" || sourceIds.length === 0 ? "needs input" : sourceIds,
    brief: reasonFor(operation, input),
  };
}

function buildCurrentSequence(input: RecommendedSequenceOutputInput): CurrentSequenceEntry[] {
  const sections = [...input.section_intelligence.sections].sort((a, b) => a.position - b.position);
  const allRules = input.breaks.map((candidate) => candidate.rule_id);
  return sections.map((section, index) => {
    const state = stateRecord(input.state_machine, section.id);
    const relevantBreaks = input.breaks.filter((candidate) => positionNumber(candidate.position) === section.position)
      .map((candidate) => candidate.rule_id)
      .sort((a, b) => registryOrder(a) - registryOrder(b));
    return {
      order: index + 1,
      section_id: section.id,
      label: section.label,
      stage_tags: [...section.stage_tags],
      element_type: section.element_type,
      has: state?.state_after ?? [...section.stage_tags],
      lacks: STAGE_ORDER.filter((stage) => !(state?.state_after ?? section.stage_tags).includes(stage)),
      break_ids: unique(relevantBreaks.filter((ruleId) => allRules.includes(ruleId))),
    };
  });
}

function buildBreaks(input: RecommendedSequenceOutputInput, operations = input.operation_result.operations): RecommendedSequenceBreak[] {
  const ordered = [...input.breaks].sort((a, b) =>
    b.priority - a.priority || registryOrder(a.rule_id) - registryOrder(b.rule_id) || positionNumber(a.position) - positionNumber(b.position),
  );
  return ordered.map((candidate, index) => {
    const operationIds = operations
      .filter((operation) => operation.rule_ids.includes(candidate.rule_id))
      .map((operation) => operation.operation_id);
    const verification = verificationForRules([candidate.rule_id], input).map(({ outcome }) => ({ outcome }));
    return {
      number: index + 1,
      rule_id: candidate.rule_id,
      name: RULE_REGISTRY[candidate.rule_id].name,
      priority: candidate.priority,
      status: candidate.status,
      operation_ids: operationIds,
      verification,
    };
  });
}

function buildRoot(breaks: CandidateBreak[]): RecommendedSequenceOutput["root"] {
  const root = breaks.find((candidate) => candidate.root_or_caused_by === "Root break");
  if (!root) return null;
  const resolves = unique(breaks.filter((candidate) =>
    candidate.root_or_caused_by.startsWith(`Caused by ${root.rule_id} `),
  ).map((candidate) => candidate.rule_id)).sort((a, b) => registryOrder(a) - registryOrder(b));
  return { rule_id: root.rule_id, name: RULE_REGISTRY[root.rule_id].name, resolves };
}

function finalStateMachine(input: RecommendedSequenceOutputInput): StateMachineResult {
  const sections = input.final_state.nodes.map((node, index) => ({
    id: node.id,
    position: index + 1,
    label: node.label_key,
    stage_tags: [...node.stage_tags],
    element_type: node.element_type[0] ?? "outcome" as const,
    elements_inside: node.elements_inside.map((element) => ({ ...element })),
    material_line_ids: [...node.source_material_line_ids],
    read_status: "read" as const,
    mixed: node.element_type.length > 1,
  }));
  return runRecommendedSequenceStateMachine({ ...input.section_intelligence, sections });
}

function buildResultingPath(input: RecommendedSequenceOutputInput): ResultingPathStep[] {
  const stateMachine = finalStateMachine(input);
  const seen = new Set<StageCode>();
  return input.final_state.nodes.map((node, index) => {
    for (const stage of node.stage_tags) seen.add(stage);
    const stages = orderedStages(node.stage_tags);
    return {
      step: index + 1,
      stage: stages,
      section_ids: node.source_section_ids.length > 0 ? [...node.source_section_ids] : [node.id],
      state_after: stateMachine.sections[index]?.state_after ?? orderedStages([...seen]),
      target_thought: DEFAULT_THOUGHTS[stages[stages.length - 1] ?? "R"],
    };
  });
}

function buildCollect(input: RecommendedSequenceOutputInput): SequenceCollectItem[] {
  const records = input.final_state.collect.length > 0
    ? input.final_state.collect
    : input.operation_result.collect.map((operation) => ({
      item_id: operation.item_id,
      rule_id: operation.rule_ids[0],
      item_key: operation.item_key,
      operation_id: operation.operation_id,
    }));
  return records.map((record) => ({ id: record.item_id, rule_id: record.rule_id, item: record.item_key }));
}

function buildVerification(input: RecommendedSequenceOutputInput): SequenceVerification {
  const findings = input.verification.findings.map((finding) => ({ ...finding }));
  return {
    rechecked: [...input.verification.rechecked],
    violations_remaining: unique(findings.filter((finding) => finding.outcome !== "resolved").map((finding) => finding.rule_id)),
    blocked_by_collect: unique(input.final_state.collect.map((item) => item.rule_id))
      .sort((a, b) => registryOrder(a) - registryOrder(b)),
    findings,
  };
}

function buildBriefs(input: RecommendedSequenceOutputInput): SequenceBrief[] {
  return input.final_state.briefs.map((brief) => ({
    rule_id: brief.rule_id,
    section_id: brief.section_id,
    note: brief.note_key,
  }));
}

export function buildRecommendedSequenceOutput(input: RecommendedSequenceOutputInput): RecommendedSequenceOutput {
  const validationErrors = input.section_contract_validated ? [] : validateSectionIntelligenceResult(input.section_intelligence);
  const validationReviewReasons = unique([
    ...input.operation_result.issues,
    ...input.operation_result.review_reasons,
    ...input.verification.review_reasons,
    ...validationErrors,
  ]);
  if (validationErrors.length > 0) {
    return {
      engine_version: RECOMMENDED_SEQUENCE_ENGINE_VERSION,
      config_version: RECOMMENDED_SEQUENCE_CONFIG.config_version,
      input_hash: inputHash(input),
      status: "needs_review",
      current_sequence: [],
      breaks: buildBreaks(input, []),
      root: null,
      recommended_sequence: [],
      changes: [],
      resulting_path: [],
      collect: buildCollect(input),
      verification: buildVerification(input),
      briefs: buildBriefs(input),
      review_reasons: validationReviewReasons,
      disabled_dropped: [...input.operation_result.disabled_dropped],
    };
  }

  const confirmedBreaks = input.breaks.filter((candidate) => candidate.status === "confirmed");
  const hardened = input.operation_lifecycle
    ? { operations: input.operation_result.operations, blocked_operation_ids: input.operation_result.blocked_operation_ids, review_reasons: [] }
    : confirmedBreaks.length > 0
    ? hardenSequenceOperations(input.section_intelligence, input.operation_result.operations)
    : { operations: [], blocked_operation_ids: [], review_reasons: [] };
  const operations = hardened.operations;
  const lifecycleByOperation = new Map((input.operation_lifecycle ?? []).map((item) => [item.operation_id, item]));
  const blockedOperationIds = new Set([...input.operation_result.blocked_operation_ids, ...hardened.blocked_operation_ids]);
  const hasOperationCycle = input.operation_result.review_reasons.some((reason) => reason.startsWith("Operation cycle detected:"));
  for (const operation of operations) {
    if (lifecycleByOperation.has(operation.operation_id)) continue;
    const accepted = !hasOperationCycle && !blockedOperationIds.has(operation.operation_id);
    lifecycleByOperation.set(operation.operation_id, { operation_id: operation.operation_id, accepted, applied: accepted });
  }
  const changes = operations.filter(isReportedChange).map((operation) =>
    buildChange(operation, input, lifecycleByOperation.get(operation.operation_id)),
  );
  let stepOrder = 0;
  const steps = operations.flatMap((operation) => {
    const step = buildRecommendedStep(operation, stepOrder + 1, input, lifecycleByOperation.get(operation.operation_id));
    if (step) stepOrder += 1;
    return step ? [step] : [];
  });
  const reviewReasons = unique([
    ...input.operation_result.issues,
    ...input.operation_result.review_reasons,
    ...input.verification.review_reasons,
    ...input.final_state.issues,
    ...hardened.review_reasons,
    ...input.breaks.filter((candidate) => candidate.status === "possible" && RULE_REGISTRY[candidate.rule_id].J)
      .map((candidate) => `Possible J-rule break ${candidate.rule_id} remains unconfirmed and requires review.`),
    ...input.operation_result.disabled_dropped.map((ruleId) => `Disabled rule ${ruleId} was dropped and requires review.`),
  ]);
  const hasSequenceChange = confirmedBreaks.length > 0 && (changes.length > 0 || input.final_state.briefs.length > 0);
  const status = resolveRecommendedSequenceStatus([
    input.operation_result.status,
    input.verification.status,
    reviewReasons.length > 0 ? "needs_review" : hasSequenceChange ? "ok" : "no_change",
  ]);

  return {
    engine_version: RECOMMENDED_SEQUENCE_ENGINE_VERSION,
    config_version: RECOMMENDED_SEQUENCE_CONFIG.config_version,
    input_hash: inputHash(input),
    status,
    current_sequence: buildCurrentSequence(input),
    breaks: buildBreaks(input),
    root: buildRoot(confirmedBreaks),
    recommended_sequence: steps,
    changes,
    resulting_path: confirmedBreaks.length > 0 ? buildResultingPath(input) : [],
    collect: confirmedBreaks.length > 0 ? buildCollect(input) : [],
    verification: buildVerification(input),
    briefs: confirmedBreaks.length > 0 ? buildBriefs(input) : [],
    review_reasons: reviewReasons,
    disabled_dropped: [...input.operation_result.disabled_dropped],
  };
}
