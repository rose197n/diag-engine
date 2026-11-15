import { RECOMMENDED_SEQUENCE_CONFIG, type StageCode } from "../config/recommended-sequence.js";
import { RULE_REGISTRY, type RuleId } from "../config/rule-list.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type {
  AnchorName,
  AttachOperation,
  CollectOperation,
  DeferOperation,
  DemoteOperation,
  ExtractOperation,
  InsertOperation,
  MoveOperation,
  SequenceAnchor,
  SequenceBlockSpec,
  SequenceOperation,
  SplitOperation,
  OperationReasonData,
} from "../domain/diagnosis/SequenceOperation.js";
import { runRecommendedSequenceStateMachine, type StateMachineResult } from "./RecommendedSequenceStateMachine.js";
import type { MaterialLine, SectionIntelligenceResult } from "./SectionIntelligence.js";
import { lookupAnchor } from "./AnchorResolver.js";
import { applySequenceOperations } from "./TransformationPrimitives.js";
import { resolveSequenceOperationConflicts } from "./ConflictResolver.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";

export interface OperationTableResult {
  operations: SequenceOperation[];
  collect: CollectOperation[];
  possible_break_ids: RuleId[];
  disabled_dropped: RuleId[];
  issues: string[];
  status: "ok" | "needs_review";
  review_reasons: string[];
  blocked_operation_ids: string[];
}

const STAGE_ORDER: readonly StageCode[] = ["R", "P", "C", "Q", "M", "F", "D", "A"];

function orderedStages(stages: StageCode[]): StageCode[] {
  const set = new Set(stages);
  return STAGE_ORDER.filter((stage) => set.has(stage));
}

function stageRecord(stateMachine: StateMachineResult, sectionId?: string) {
  return sectionId ? stateMachine.sections.find((item) => item.section_id === sectionId) : undefined;
}

function reasonData(
  stateMachine: StateMachineResult,
  sectionId: string | undefined,
  required: StageCode[],
  noteKey: string,
): OperationReasonData {
  const record = stageRecord(stateMachine, sectionId);
  return {
    required_stages: orderedStages(required),
    missing_stages: record?.missing_stages ?? orderedStages(required),
    note_key: noteKey,
  };
}

function locationFromBreak(candidate: CandidateBreak, sections: SectionIntelligenceResult["sections"]) {
  const match = candidate.position.match(/Section\s+(\d+)/i);
  const position = match ? Number.parseInt(match[1], 10) : Number.NaN;
  return Number.isFinite(position) ? sections.find((section) => section.position === position) : undefined;
}

function allElements(section: SectionIntelligenceResult["sections"][number], type: string) {
  return section.elements_inside.filter((element) => element.type === type);
}

function makeId(ruleId: RuleId, op: SequenceOperation["op"], source: string, anchor?: SequenceAnchor | null): string {
  return `${ruleId}:${op}:${source}:${anchor?.section_id ?? "none"}:${anchor?.name ?? anchor?.element_id ?? anchor?.material_line_id ?? ""}`;
}

function createBase(
  ruleId: RuleId,
  op: SequenceOperation["op"],
  sourceSectionIds: string[],
  sourceLineIds: string[],
  required: StageCode[],
  sourceForReason: string | undefined,
  stateMachine: StateMachineResult,
  noteKey: string,
  status: "ready" | "needs_input" = "ready",
) {
  return {
    operation_id: makeId(ruleId, op, sourceSectionIds[0] ?? sourceLineIds[0] ?? "new"),
    op,
    rule_ids: [ruleId],
    source_section_ids: sourceSectionIds,
    source_element_ids: [],
    source_material_line_ids: sourceLineIds,
    required_stages: orderedStages(required),
    reason_data: reasonData(stateMachine, sourceForReason, required, noteKey),
    status,
  };
}

function namedAnchor(
  sections: SectionIntelligenceResult["sections"],
  name: AnchorName,
  planned?: Partial<Record<AnchorName, SequenceAnchor>>,
): SequenceAnchor | null {
  return planned?.[name] ?? lookupAnchor(sections, name);
}

function createCollect(
  ruleId: RuleId,
  itemKey: string,
  sourceSectionIds: string[],
  sourceLineIds: string[],
  required: StageCode[],
  reasonSectionId: string | undefined,
  stateMachine: StateMachineResult,
): CollectOperation {
  const operation_id = makeId(ruleId, "COLLECT", itemKey);
  return {
    operation_id,
    op: "COLLECT",
    rule_ids: [ruleId],
    source_section_ids: sourceSectionIds,
    source_element_ids: [],
    source_material_line_ids: sourceLineIds,
    required_stages: orderedStages(required),
    reason_data: reasonData(stateMachine, reasonSectionId, required, itemKey),
    status: "needs_input",
    item_id: `collect:${ruleId}:${itemKey}`,
    item_key: itemKey,
  };
}

function createBlock(id: string, labelKey: string, stageTags: StageCode[], materialIds?: string[]): SequenceBlockSpec {
  return {
    id,
    label_key: labelKey,
    stage_tags: orderedStages(stageTags),
    source: materialIds?.length ? { kind: "material_lines", ids: [...materialIds] } : { kind: "needs_input" },
  };
}

function insertOperation(
  ruleId: RuleId,
  blockId: string,
  labelKey: string,
  stages: StageCode[],
  anchor: SequenceAnchor,
  stateMachine: StateMachineResult,
  ruleIds: RuleId[] = [ruleId],
): InsertOperation {
  return {
    operation_id: makeId(ruleId, "INSERT", blockId, anchor),
    op: "INSERT",
    rule_ids: ruleIds,
    source_section_ids: [],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: orderedStages(stages),
    reason_data: reasonData(stateMachine, undefined, stages, labelKey),
    status: "needs_input",
    block: createBlock(blockId, labelKey, stages),
    placement: "after",
    anchor,
  };
}

function moveOperation(
  ruleId: RuleId,
  sectionId: string,
  anchor: SequenceAnchor,
  stateMachine: StateMachineResult,
  placement: "before" | "after" = "after",
  required: StageCode[] = [],
  extraRuleIds: RuleId[] = [ruleId],
): MoveOperation {
  return {
    operation_id: makeId(ruleId, "MOVE", sectionId, anchor),
    op: "MOVE",
    rule_ids: extraRuleIds,
    source_section_ids: [sectionId],
    source_element_ids: [],
    source_material_line_ids: [],
    required_stages: orderedStages(required),
    reason_data: reasonData(stateMachine, sectionId, required, `move_${ruleId}`),
    status: "ready",
    section_id: sectionId,
    placement,
    anchor,
  };
}

function moveElementOperation(
  ruleId: RuleId,
  sectionId: string,
  elementId: string,
  anchor: SequenceAnchor,
  stateMachine: StateMachineResult,
  required: StageCode[],
): MoveOperation {
  return {
    ...moveOperation(ruleId, sectionId, anchor, stateMachine, "after", required),
    operation_id: makeId(ruleId, "MOVE", elementId, anchor),
    source_element_ids: [elementId],
    element_id: elementId,
  };
}

function extractOperation(
  ruleId: RuleId,
  line: MaterialLine,
  blockId: string,
  labelKey: string,
  stages: StageCode[],
  anchor: SequenceAnchor,
  stateMachine: StateMachineResult,
): ExtractOperation {
  return {
    operation_id: makeId(ruleId, "EXTRACT", line.id, anchor),
    op: "EXTRACT",
    rule_ids: [ruleId],
    source_section_ids: [line.source_section_id],
    source_element_ids: [],
    source_material_line_ids: [line.id],
    required_stages: orderedStages(stages),
    reason_data: reasonData(stateMachine, line.source_section_id, stages, labelKey),
    status: "ready",
    source_type: "material_line",
    material_line_id: line.id,
    from_section_id: line.source_section_id,
    block: createBlock(blockId, labelKey, stages, [line.id]),
    placement: "after",
    anchor,
  };
}

function sortedMaterial(lines: MaterialLine[], type: MaterialLine["type"]): MaterialLine[] {
  return lines.filter((line) => line.type === type).sort((a, b) => a.position - b.position || a.line_index - b.line_index);
}

function costSelector(input: SectionIntelligenceResult): "3A" | "3B" {
  const costs = sortedMaterial(input.material_lines, "cost");
  const firstPrice = input.page_facts.first_price
    ? input.sections.find((section) => section.id === input.page_facts.first_price)
    : undefined;
  const hasPrice = input.page_facts.has_price && firstPrice !== undefined;
  return hasPrice && costs.length > 0 && costs.every((line) => line.position > firstPrice!.position) ? "3B" : "3A";
}

function isDedicatedCostSection(section: SectionIntelligenceResult["sections"][number]): boolean {
  const stages = new Set(section.stage_tags);
  const validStages = (stages.size === 1 && stages.has("C")) || (stages.size === 2 && stages.has("C") && stages.has("Q"));
  const hasDisallowedElement = section.elements_inside.some((element) => ["price", "commit_button", "form", "path"].includes(element.type));
  return validStages && !section.mixed && !hasDisallowedElement;
}

function collectFor(
  result: OperationTableResult,
  ruleId: RuleId,
  itemKey: string,
  sources: string[],
  materialIds: string[],
  stages: StageCode[],
  state: StateMachineResult,
  reasonSection?: string,
): void {
  const op = createCollect(ruleId, itemKey, sources, materialIds, stages, reasonSection, state);
  result.operations.push(op);
  result.collect.push(op);
}

function plannedRBlock(operations: SequenceOperation[]): SequenceAnchor | undefined {
  const insert = operations.find((operation): operation is InsertOperation | ExtractOperation | AttachOperation =>
    (operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH") && operation.block.stage_tags.includes("R"),
  );
  return insert ? { name: "LAST_R", section_id: insert.block.id } : undefined;
}

function plannedCBlock(operations: SequenceOperation[]): SequenceAnchor | undefined {
  const insert = operations.find((operation): operation is InsertOperation | ExtractOperation | AttachOperation =>
    (operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH") && operation.block.stage_tags.includes("C"),
  );
  return insert ? { name: "C_BLOCK", section_id: insert.block.id } : undefined;
}

function plannedQBlock(operations: SequenceOperation[]): SequenceAnchor | undefined {
  const insert = operations.find((operation): operation is InsertOperation | ExtractOperation | AttachOperation =>
    (operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH") && operation.block.stage_tags.includes("Q"),
  );
  return insert ? { name: "Q_BLOCK", section_id: insert.block.id } : undefined;
}

function plannedAnchor(name: AnchorName, input: SectionIntelligenceResult, result: OperationTableResult, breaks: CandidateBreak[]): SequenceAnchor | null {
  const current = namedAnchor(input.sections, name);
  if (current) return current;
  if (name === "LAST_R") return plannedRBlock(result.operations) ?? null;
  if (name === "C_BLOCK") {
    const planned = plannedCBlock(result.operations);
    if (planned) return planned;
    if (breaks.some((item) => item.status === "confirmed" && (item.rule_id === "3A" || item.rule_id === "3B"))) {
      // Use the real creator's prerequisites without changing the current plan.
      // A confirmed break alone does not establish a producible Cost block.
      const preview = structuredClone(result);
      addCostRule(preview, costSelector(input), input, runRecommendedSequenceStateMachine(input), breaks);
      return plannedCBlock(preview.operations) ?? null;
    }
    return null;
  }
  if (name === "Q_BLOCK") {
    const causedFourA = breaks.some((item) => item.rule_id === "4A" && item.root_or_caused_by.startsWith("Caused by 3A"));
    if (causedFourA && breaks.some((item) => item.rule_id === "3A" && item.status === "confirmed")) {
      return { name, section_id: "block:3A:cost-consequence" };
    }
    const planned = plannedQBlock(result.operations);
    if (planned) return planned;
    if (breaks.some((item) => item.rule_id === "4A" && item.status === "confirmed")) return { name, section_id: "block:4A:consequence" };
    return null;
  }
  if (name === "ASK_GATE") {
    const plannedQ = plannedAnchor("Q_BLOCK", input, result, breaks);
    if (plannedQ) return plannedQ;
    const plannedC = plannedAnchor("C_BLOCK", input, result, breaks);
    if (plannedC) return plannedC;
    if (breaks.some((item) => item.rule_id === "4A" && item.status === "confirmed")) return { name: "ASK_GATE", section_id: "block:4A:consequence" };
  }
  return null;
}

function addRuleOneA(
  result: OperationTableResult,
  candidate: CandidateBreak,
  input: SectionIntelligenceResult,
  state: StateMachineResult,
  breaks: CandidateBreak[],
): void {
  const breakSection = locationFromBreak(candidate, input.sections);
  const hero = namedAnchor(input.sections, "HERO");
  if (!hero) { result.issues.push("1A has no HERO anchor."); return; }
  const recognitionSections = input.sections.filter((section) =>
    section.position > (breakSection?.position ?? 0) && section.stage_tags.includes("R"),
  );
  if (recognitionSections.length > 0) {
    for (const section of [...recognitionSections].reverse()) {
      result.operations.push(moveOperation("1A", section.id, hero, state, "after", ["R"]));
    }
  } else {
    const blockId = "block:1A:recognition";
    result.operations.push(insertOperation("1A", blockId, "recognition_block", ["R"], hero, state));
    collectFor(result, "1A", "recognition_material", [], [], ["R"], state);
  }
  const heroSection = input.sections.find((section) => section.id === hero.section_id);
  const heroButtons = heroSection ? allElements(heroSection, "commit_button") : [];
  const askGate = plannedAnchor("ASK_GATE", input, result, breaks);
  for (const button of heroButtons) {
    if (!askGate) { result.issues.push(`Hero commit button ${button.id} has no ASK_GATE anchor.`); continue; }
    result.operations.push({
      operation_id: makeId("1A", "DEMOTE", button.id, askGate),
      op: "DEMOTE",
      rule_ids: ["1A"],
      source_section_ids: [hero.section_id],
      source_element_ids: [button.id],
      source_material_line_ids: [],
      required_stages: ["R"],
      reason_data: reasonData(state, hero.section_id, ["R"], "hero_commit_button"),
      status: "ready",
      source_section_id: hero.section_id,
      commit_button_id: button.id,
      anchor: askGate,
    });
  }
}

function addCostRule(
  result: OperationTableResult,
  ruleId: "3A" | "3B",
  input: SectionIntelligenceResult,
  state: StateMachineResult,
  breaks: CandidateBreak[],
): void {
  const costs = sortedMaterial(input.material_lines, "cost");
  const line = costs[0];
  const solutionBreak = ruleId === "3A" ? breaks.find((candidate) => candidate.rule_id === "3A" && candidate.status === "confirmed") : undefined;
  const solutionAnchor = ruleId === "3A" ? namedAnchor(input.sections, "FIRST_SOLUTION") : null;
  const solution = (solutionBreak ? locationFromBreak(solutionBreak, input.sections) : undefined) ??
    input.sections.find((section) => section.id === solutionAnchor?.section_id);
  // Keep the existing after-LAST_R contract within 3A's pre-solution window.
  // Recognition in the solution or later Cost cannot anchor its own repair.
  const anchorSections = solution ? input.sections.filter((section) => section.position < solution.position) : input.sections;
  const lastR = namedAnchor(anchorSections, "LAST_R") ?? plannedRBlock(result.operations);
  if (!lastR) { result.issues.push(`${ruleId} has no LAST_R anchor.`); return; }

  const causedFourA = breaks.some((candidate) => candidate.rule_id === "4A" && candidate.root_or_caused_by.startsWith("Caused by 3A"));
  if (!line) {
    const stages: StageCode[] = causedFourA ? ["C", "Q"] : ["C"];
    const blockId = causedFourA ? "block:3A:cost-consequence" : "block:3A:cost";
    result.operations.push(insertOperation("3A", blockId, causedFourA ? "cost_consequence_block" : "cost_block", stages, lastR, state, causedFourA ? ["3A", "4A"] : ["3A"]));
    collectFor(result, "3A", "cost_line", [], [], ["C"], state);
    if (causedFourA) result.disabled_dropped = result.disabled_dropped.filter((id) => id !== "4A");
    return;
  }

  const source = input.sections.find((section) => section.id === line.source_section_id);
  if (ruleId === "3A" && source && isDedicatedCostSection(source)) {
    result.operations.push(moveOperation("3A", source.id, lastR, state, "after", ["C"]));
    return;
  }
  result.operations.push(extractOperation(ruleId, line, `block:${ruleId}:cost:${line.id}`, "cost_block", ["C"], lastR, state));
}

function addRuleOneC(
  result: OperationTableResult,
  input: SectionIntelligenceResult,
  state: StateMachineResult,
  relevantSections = input.sections,
): void {
  const lastRecognition = [...relevantSections].reverse().find((section) => section.stage_tags.includes("R"));
  const costBlock = namedAnchor(relevantSections, "C_BLOCK") ?? plannedCBlock(result.operations);
  if (!lastRecognition || !costBlock) return;
  for (const section of [...relevantSections].reverse()) {
    if (section.position <= lastRecognition.position || section.position >= (relevantSections.find((item) => item.id === costBlock.section_id)?.position ?? Number.MAX_SAFE_INTEGER)) continue;
    const positioningElements = allElements(section, "positioning");
    if (positioningElements.length === 0) continue;
    if (section.mixed) {
      for (const element of positioningElements) result.operations.push(moveElementOperation("1C", section.id, element.id, costBlock, state, ["C"]));
    } else {
      result.operations.push(moveOperation("1C", section.id, costBlock, state, "after", ["C"]));
    }
  }
}

function addOperationsForBreak(
  result: OperationTableResult,
  candidate: CandidateBreak,
  input: SectionIntelligenceResult,
  state: StateMachineResult,
  breaks: CandidateBreak[],
): void {
  const ruleId = candidate.rule_id;
  if (!RULE_REGISTRY[ruleId].active) {
    result.disabled_dropped.push(ruleId);
    return;
  }
  if (candidate.status !== "confirmed") {
    result.possible_break_ids.push(ruleId);
    return;
  }

  const target = locationFromBreak(candidate, input.sections);
  switch (ruleId) {
    case "1A":
      addRuleOneA(result, candidate, input, state, breaks);
      return;
    case "1C":
      addRuleOneC(result, input, state);
      return;
    case "3A":
    case "3B":
      return;
    case "4A": {
      const cBlock = plannedAnchor("C_BLOCK", input, result, breaks);
      const anchor = cBlock;
      if (!anchor) { result.issues.push("4A has no C_BLOCK anchor."); return; }
      result.operations.push(insertOperation("4A", "block:4A:consequence", "consequence_block", ["Q"], anchor, state));
      collectFor(result, "4A", "consequence_material", [], [], ["Q"], state, target?.id);
      return;
    }
    case "5A": {
      const gate = plannedAnchor("ASK_GATE", input, result, breaks);
      if (!gate) { result.issues.push("5A has no Q_BLOCK or C_BLOCK anchor."); return; }
      const mechanism = namedAnchor(input.sections, "MECH");
      if (mechanism) {
        const source = input.sections.find((section) => section.id === mechanism.section_id)!;
        const mechanismElements = allElements(source, "mechanism");
        if (source.mixed && mechanismElements.length > 0) {
          for (const element of mechanismElements) result.operations.push(moveElementOperation("5A", source.id, element.id, gate, state, ["R", "C"]));
        } else {
          result.operations.push(moveOperation("5A", mechanism.section_id, gate, state, "after", ["R", "C"]));
        }
      }
      else {
        result.operations.push(insertOperation("5A", "block:5A:mechanism", "mechanism_block", ["M"], gate, state));
        collectFor(result, "5A", "mechanism_steps", [], [], ["M"], state, target?.id);
      }
      return;
    }
    case "5B": {
      const mechanism = namedAnchor(input.sections, "MECH");
      if (!mechanism) { result.issues.push("5B requires a MECH anchor produced by 5A."); return; }
      const pains = sortedMaterial(input.material_lines, "pain").filter((line) => {
        const source = input.sections.find((section) => section.id === line.source_section_id);
        return source?.stage_tags.some((stage) => stage === "R" || stage === "P") ?? false;
      });
      if (pains.length === 0) {
        collectFor(result, "5B", "pain_material", [], [], ["R", "P"], state, mechanism.section_id);
        return;
      }
      const block = createBlock("block:5B:pain-step-map", "pain_to_step_map", [], pains.map((line) => line.id));
      const operation: AttachOperation = {
        operation_id: makeId("5B", "ATTACH", block.id, mechanism), op: "ATTACH", rule_ids: ["5B"],
        source_section_ids: [...new Set(pains.map((line) => line.source_section_id))],
        source_element_ids: [],
        source_material_line_ids: pains.map((line) => line.id), required_stages: ["R", "P", "M"],
        reason_data: reasonData(state, mechanism.section_id, ["R", "P", "M"], "pain_to_step_map"),
        status: "ready", block, side: "after", anchor: mechanism,
      };
      result.operations.push(operation);
      return;
    }
    case "6A": {
      const mech = namedAnchor(input.sections, "MECH");
      if (!mech) { result.issues.push("6A requires a MECH anchor."); return; }
      const proofSections = input.sections.filter((item) => item.position < mechPosition(input.sections, mech.section_id) && item.stage_tags.includes("F"));
      for (const section of proofSections.reverse()) {
        const proofElements = allElements(section, "proof");
        if (section.mixed && proofElements.length > 0) {
          for (const element of proofElements) result.operations.push(moveElementOperation("6A", section.id, element.id, mech, state, ["R", "M"]));
        } else {
          result.operations.push(moveOperation("6A", section.id, mech, state, "after", ["R", "M"]));
        }
      }
      return;
    }
    case "6D": {
      const mech = namedAnchor(input.sections, "MECH");
      if (!mech) { result.issues.push("6D requires a MECH anchor."); return; }
      const mechanismPosition = mechPosition(input.sections, mech.section_id);
      const proof = input.sections.find((section) => section.position > mechanismPosition && section.stage_tags.includes("F"));
      const proofAnchor: SequenceAnchor | null = proof
        ? { section_id: proof.id, ...(allElements(proof, "proof")[0] ? { element_id: allElements(proof, "proof")[0].id } : {}) }
        : null;
      const countSection = target;
      const count = countSection?.elements_inside.find((element) => element.type === "small_count");
      if (!count) {
        collectFor(result, "6D", "small_count", countSection ? [countSection.id] : [], [], ["F"], state, countSection?.id);
        if (!proofAnchor) {
          result.issues.push("6D has no first proof block after MECH for the count destination.");
          return;
        }
        if (!proof) {
          result.issues.push("6D proof destination could not be resolved.");
          return;
        }
        const block = createBlock("block:6D:small-count", "small_count", ["F"]);
        result.operations.push({
          operation_id: makeId("6D", "INSERT", block.id, proofAnchor),
          op: "INSERT",
          rule_ids: ["6D"],
          source_section_ids: [],
          source_element_ids: [],
          source_material_line_ids: [],
          required_stages: ["R", "M", "F"],
          reason_data: reasonData(state, proof.id, ["R", "M", "F"], "small_count"),
          status: "needs_input",
          block,
          placement: "after",
          anchor: proofAnchor,
        });
        return;
      }
      if (!proofAnchor || !proof) {
        result.issues.push("6D has no first proof block after MECH for the count destination.");
        return;
      }
      if (!countSection) {
        result.issues.push("6D count element has no source section.");
        return;
      }
      if (countSection.position >= mechanismPosition) {
        result.issues.push(`6D count ${count.id} is not in the early position indicated by its break.`);
        return;
      }
      const block = createBlock(`block:6D:${count.id}`, "small_count", ["F"], undefined);
      block.source = { kind: "elements", ids: [count.id] };
      const operation: ExtractOperation = {
        operation_id: makeId("6D", "EXTRACT", count.id, proofAnchor),
        op: "EXTRACT",
        rule_ids: ["6D"],
        source_section_ids: [countSection.id],
        source_element_ids: [count.id],
        source_material_line_ids: [],
        required_stages: ["R", "M", "F"],
        reason_data: reasonData(state, countSection.id, ["R", "M", "F"], "small_count"),
        status: "ready",
        source_type: "element",
        source_element_id: count.id,
        from_section_id: countSection.id,
        block,
        placement: "after",
        anchor: proofAnchor,
      };
      result.operations.push(operation);
      return;
    }
    case "7B": {
      const price = namedAnchor(input.sections, "FIRST_PRICE");
      if (!input.page_facts.has_price || !price) return;
      const priceSection = input.sections.find((section) => section.id === price.section_id)!;
      const priceElement = allElements(priceSection, "price")[0];
      const priceAnchor = priceElement ? { ...price, element_id: priceElement.id } : price;
      const block = createBlock("block:7B:price-weighing", "price_weighing", ["D"]);
      const operation: AttachOperation = {
        operation_id: makeId("7B", "ATTACH", block.id, priceAnchor), op: "ATTACH", rule_ids: ["7B"],
        source_section_ids: target ? [target.id] : [], source_element_ids: priceElement ? [priceElement.id] : [], source_material_line_ids: [], required_stages: ["D"],
        reason_data: reasonData(state, target?.id, ["D"], "price_value_weighing"), status: "needs_input",
        block, side: "before", anchor: priceAnchor,
      };
      result.operations.push(operation);
      collectFor(result, "7B", "buyer_result_value", target ? [target.id] : [], [], ["D"], state, target?.id);
      return;
    }
    case "8A": {
      const askGate = plannedAnchor("ASK_GATE", input, result, breaks);
      if (!askGate) { result.issues.push("8A has no ASK_GATE anchor."); return; }
      const gateStages: StageCode[] = input.sections.some((section) => section.stage_tags.includes("Q")) ||
        Boolean(plannedAnchor("Q_BLOCK", input, result, breaks)) ? ["C", "Q"] : ["C"];
      for (const section of input.sections) {
        const buttons = allElements(section, "commit_button");
        for (const button of buttons) {
          if (section.position > (input.sections.find((item) => item.id === askGate.section_id)?.position ?? Number.MAX_SAFE_INTEGER)) continue;
          if (section.position === 1) {
            result.operations.push({
              operation_id: makeId("8A", "DEMOTE", button.id, askGate), op: "DEMOTE", rule_ids: ["8A"],
              source_section_ids: [section.id], source_element_ids: [button.id], source_material_line_ids: [], required_stages: gateStages,
              reason_data: reasonData(state, section.id, gateStages, "hero_commit_button"), status: "ready",
              source_section_id: section.id, commit_button_id: button.id, anchor: askGate,
            });
          } else {
            result.operations.push({
              ...moveOperation("8A", section.id, askGate, state, "after", gateStages),
              operation_id: makeId("8A", "MOVE", button.id, askGate),
              element_id: button.id,
            });
          }
        }
      }
      return;
    }
    case "8B": {
      const path = input.sections.flatMap((section) => section.elements_inside
        .filter((element) => element.type === "path")
        .map((element) => ({ section, element })))[0];
      if (!path) { result.issues.push("8B has no path element."); return; }
      const anchor = { section_id: path.section.id, element_id: path.element.id };
      const block = createBlock("block:8B:decision-rule", "path_decision_rule", []);
      const operation: InsertOperation = {
        operation_id: makeId("8B", "INSERT", block.id, anchor), op: "INSERT", rule_ids: ["8B"],
        source_section_ids: [path.section.id], source_element_ids: [path.element.id], source_material_line_ids: [], required_stages: [],
        reason_data: reasonData(state, path.section.id, [], "choose_this_if"), status: "needs_input",
        block, placement: "before", anchor,
      };
      result.operations.push(operation);
      collectFor(result, "8B", "decision_rule_for_each_path", [path.section.id], [], [], state, path.section.id);
      return;
    }
    case "8C": {
      const primary: SequenceAnchor | null = namedAnchor(input.sections, "FIRST_COMMIT") ??
        input.sections.filter((section) => section.elements_inside.some((element) => element.type === "form"))
          .sort((a, b) => a.position - b.position)
          .map((section) => ({ section_id: section.id }))[0] ?? null;
      if (!primary) { result.issues.push("8C has no primary commit button or form anchor."); return; }
      const primarySection = input.sections.find((section) => section.id === primary.section_id);
      const button = primarySection ? allElements(primarySection, "commit_button")[0] : undefined;
      const attachAnchor = button ? { ...primary, element_id: button.id } : primary;
      const block = createBlock("block:8C:what-happens-next", "what_happens_next", []);
      const operation: AttachOperation = {
        operation_id: makeId("8C", "ATTACH", block.id, attachAnchor), op: "ATTACH", rule_ids: ["8C"],
        source_section_ids: [primary.section_id], source_element_ids: attachAnchor.element_id ? [attachAnchor.element_id] : [], source_material_line_ids: [], required_stages: [],
        reason_data: reasonData(state, primary.section_id, [], "after_click_details"), status: "needs_input",
        block, side: "after", anchor: attachAnchor,
      };
      result.operations.push(operation);
      collectFor(result, "8C", "after_click_time_result_cost", [primary.section_id], [], [], state, primary.section_id);
      return;
    }
    case "8D": {
      const flagged = target?.elements_inside.find((element) => element.type === "form_question");
      if (!target || !flagged) { result.issues.push("8D could not resolve the flagged form question."); return; }
      const submit = lookupAnchor(input.sections, "SUBMIT", flagged.id);
      if (!submit) { result.issues.push(`8D form ${target.id} has no identifiable submit control.`); return; }
      const operation: DeferOperation = {
        operation_id: makeId("8D", "DEFER", flagged.id, submit), op: "DEFER", rule_ids: ["8D"],
        source_section_ids: [target.id], source_element_ids: [flagged.id], source_material_line_ids: [], required_stages: ["A"],
        reason_data: reasonData(state, target.id, ["A"], "defer_flagged_form_question"), status: "ready",
        source_section_id: target.id, element_id: flagged.id, submit_anchor: submit,
      };
      result.operations.push(operation);
      return;
    }
    case "8E": {
      const gateSection = target ?? input.sections.find((section) => section.elements_inside.some((element) => element.type === "commit_button"));
      const gateElement = gateSection
        ? allElements(gateSection, "commit_button").find((element) => element.quote === candidate.quote) ?? allElements(gateSection, "commit_button")[0]
        : undefined;
      const gate = gateSection && gateElement ? { section: gateSection, element: gateElement } : undefined;
      if (!gate) { result.issues.push("8E could not resolve the login, signup, or payment gate element."); return; }
      const value = sortedMaterial(input.material_lines, "result").find((line) => line.position < gate.section.position);
      if (!value) {
        collectFor(result, "8E", "real_value_sample", [gate.section.id], [], ["D"], state, gate.section.id);
        return;
      }
      const valueSection = input.sections.find((section) => section.id === value.source_section_id);
      if (!valueSection) { result.issues.push(`8E result source ${value.source_section_id} was not found.`); return; }
      result.operations.push({
        ...moveOperation("8E", gate.section.id, { section_id: valueSection.id, material_line_id: value.id }, state, "after", ["D"]),
        operation_id: makeId("8E", "MOVE", gate.element.id, { section_id: valueSection.id, material_line_id: value.id }),
        source_element_ids: [gate.element.id],
        element_id: gate.element.id,
      });
      return;
    }
    default:
      return;
  }
}

function mechPosition(sections: SectionIntelligenceResult["sections"], id: string): number {
  return sections.find((section) => section.id === id)?.position ?? Number.MAX_SAFE_INTEGER;
}

export function generateSequenceOperations(
  input: SectionIntelligenceResult,
  breaks: CandidateBreak[],
  stateMachine: StateMachineResult = runRecommendedSequenceStateMachine(input),
): OperationTableResult {
  const result: OperationTableResult = {
    operations: [], collect: [], possible_break_ids: [], disabled_dropped: [], issues: [], status: "ok", review_reasons: [], blocked_operation_ids: [],
  };
  for (const candidate of breaks) {
    addOperationsForBreak(result, candidate, input, stateMachine, breaks);
  }

  if (breaks.some((candidate) => (candidate.rule_id === "3A" || candidate.rule_id === "3B") && candidate.status === "confirmed")) {
    const selected = costSelector(input);
    addCostRule(result, selected, input, stateMachine, breaks);
  }

  const resolution = resolveSequenceOperationConflicts(input, result.operations, breaks);
  const hardened = hardenSequenceOperations(input, resolution.operations);
  result.operations = hardened.operations;
  result.collect = hardened.operations.filter((operation): operation is CollectOperation => operation.op === "COLLECT");
  result.blocked_operation_ids = hardened.blocked_operation_ids;
  result.status = resolution.status === "needs_review" || hardened.review_reasons.length > 0 ? "needs_review" : "ok";
  result.review_reasons = [...resolution.review_reasons, ...hardened.review_reasons];

  return result;
}

export function generateRuleOneCAfterOneA(
  original: SectionIntelligenceResult,
  operations: SequenceOperation[],
  stateMachine: StateMachineResult = runRecommendedSequenceStateMachine(original),
): SequenceOperation[] {
  if (!operations.some((operation) => operation.rule_ids.includes("1A"))) return [];
  const transformed = applySequenceOperations(original, operations);
  const reorderedSections = transformed.nodes
    .filter((node) => node.kind === "section")
    .map((node, index) => {
      const originalSection = original.sections.find((section) => section.id === node.id)!;
      return { ...originalSection, position: index + 1 };
    });
  const trace = runRecommendedSequenceStateMachine({ ...original, sections: reorderedSections });
  const violations = new Set(trace.violations
    .filter((violation) => violation.element_types.includes("positioning") && violation.missing_stages.includes("C"))
    .map((violation) => violation.section_id));
  const cBlock = lookupAnchor(reorderedSections, "C_BLOCK");
  if (!cBlock || violations.size === 0) return [];
  return [...violations].map((sectionId) => moveOperation("1C", sectionId, cBlock, stateMachine, "after", ["C"]));
}
