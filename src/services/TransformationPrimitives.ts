import type { IntelligenceSection, MaterialLine, SectionIntelligenceResult } from "./SectionIntelligence.js";
import type {
  AttachOperation,
  BriefOperation,
  CollectOperation,
  DeferOperation,
  DemoteOperation,
  ExtractOperation,
  InsertOperation,
  KeepOperation,
  MoveOperation,
  SequenceNode,
  SequenceOperation,
  SplitOperation,
  TransformationState,
  SequenceAnchor,
} from "../domain/diagnosis/SequenceOperation.js";
import { createTransformationState } from "../domain/diagnosis/SequenceOperation.js";
import { resolveSequenceOperationConflicts } from "./ConflictResolver.js";
import { hardenSequenceOperations } from "./Phase6EdgeCases.js";

function anchorIssue(state: TransformationState, anchor: SequenceAnchor): string | null {
  const anchorIndex = state.nodes.findIndex((item) => item.id === anchor.section_id || item.source_section_ids.includes(anchor.section_id));
  if (anchorIndex < 0) return `Anchor ${anchor.section_id} was not found.`;
  if (anchor.element_id && !state.elements.some((element) => element.id === anchor.element_id)) return `Anchor element ${anchor.element_id} was not found.`;
  if (anchor.material_line_id && !state.nodes.some((node) => node.source_material_line_ids.includes(anchor.material_line_id!))) {
    return `Anchor material line ${anchor.material_line_id} was not found.`;
  }
  return null;
}

function insertNode(state: TransformationState, node: SequenceNode, anchor: SequenceAnchor, side: "before" | "after"): TransformationState {
  const invalidAnchor = anchorIssue(state, anchor);
  if (invalidAnchor) return { ...state, issues: [...state.issues, invalidAnchor] };
  const anchorIndex = state.nodes.findIndex((item) => item.id === anchor.section_id || item.source_section_ids.includes(anchor.section_id));
  const nodes = [...state.nodes];
  nodes.splice(anchorIndex + (side === "after" ? 1 : 0), 0, node);
  return { ...state, nodes };
}

function makeBlockNode(
  operation: InsertOperation | ExtractOperation | AttachOperation,
  quote?: string,
): SequenceNode {
  const block = operation.block;
  const blockMaterialIds = block.source.kind === "material_lines" ? block.source.ids : [];
  const blockElementIds = block.source.kind === "elements" ? block.source.ids : operation.source_element_ids;
  return {
    id: block.id,
    kind: "block",
    label_key: block.label_key,
    source_section_ids: [...operation.source_section_ids],
    source_element_ids: [...blockElementIds],
    source_material_line_ids: [...blockMaterialIds],
    stage_tags: [...block.stage_tags],
    element_type: [],
    elements_inside: [],
    needs_input: block.source.kind === "needs_input",
    echo_source: operation.op === "EXTRACT",
    ...(operation.op === "ATTACH" ? { attached_to: operation.anchor } : {}),
    ...(quote ? { quote } : {}),
  };
}

function applyKeep(state: TransformationState, operation: KeepOperation): TransformationState {
  if (!state.nodes.some((node) => node.id === operation.section_id)) {
    return { ...state, issues: [...state.issues, `KEEP source ${operation.section_id} was not found.`] };
  }
  return { ...state, nodes: [...state.nodes] };
}

function applyMove(state: TransformationState, operation: MoveOperation): TransformationState {
  const invalidAnchor = anchorIssue(state, operation.anchor);
  if (invalidAnchor) return { ...state, issues: [...state.issues, invalidAnchor] };
  if (operation.element_id) {
    if (!state.elements.some((element) => element.id === operation.element_id)) {
      return { ...state, issues: [...state.issues, `MOVE element ${operation.element_id} was not found.`] };
    }
    return {
      ...state,
      element_dispositions: [
        ...state.element_dispositions,
        { element_id: operation.element_id, source_section_id: operation.section_id, action: "moved", destination: operation.anchor },
      ],
    };
  }

  const sourceIndex = state.nodes.findIndex((node) => node.id === operation.section_id);
  if (sourceIndex < 0) return { ...state, issues: [...state.issues, `MOVE section ${operation.section_id} was not found.`] };
  const source = state.nodes[sourceIndex];
  const remaining = state.nodes.filter((_, index) => index !== sourceIndex);
  const anchorIndex = remaining.findIndex((node) => node.id === operation.anchor.section_id || node.source_section_ids.includes(operation.anchor.section_id));
  if (anchorIndex < 0) return { ...state, issues: [...state.issues, `MOVE anchor ${operation.anchor.section_id} was not found.`] };
  const nodes = [...remaining];
  nodes.splice(anchorIndex + (operation.placement === "after" ? 1 : 0), 0, source);
  return { ...state, nodes };
}

function applyInsert(state: TransformationState, operation: InsertOperation): TransformationState {
  return insertNode(state, makeBlockNode(operation), operation.anchor, operation.placement);
}

function applyExtract(
  state: TransformationState,
  operation: ExtractOperation,
  materialLines: MaterialLine[],
): TransformationState {
  let quote: string | undefined;
  if (operation.source_type === "material_line") {
    const material = materialLines.find((line) => line.id === operation.material_line_id);
    if (!material || material.source_section_id !== operation.from_section_id) {
      return { ...state, issues: [...state.issues, `EXTRACT material ${operation.material_line_id} is missing or has the wrong source.`] };
    }
    quote = material.quote;
  } else {
    const source = state.nodes.find((node) => node.id === operation.from_section_id || node.source_section_ids.includes(operation.from_section_id));
    const element = state.elements.find((item) => item.id === operation.source_element_id);
    if (!source || !element || !source.elements_inside.some((item) => item.id === element.id)) {
      return { ...state, issues: [...state.issues, `EXTRACT element ${operation.source_element_id} is missing or has the wrong source.`] };
    }
    quote = element.quote;
  }
  const node = makeBlockNode(operation, quote);
  return insertNode(state, node, operation.anchor, operation.placement);
}

function applySplit(state: TransformationState, operation: SplitOperation): TransformationState {
  const index = state.nodes.findIndex((node) => node.id === operation.source_section_id);
  if (index < 0) return { ...state, issues: [...state.issues, `SPLIT source ${operation.source_section_id} was not found.`] };
  const source = state.nodes[index];
  const elementIds = operation.parts.flatMap((part) => part.element_ids);
  const lineIds = operation.parts.flatMap((part) => part.material_line_ids);
  if (new Set(elementIds).size !== elementIds.length || new Set(lineIds).size !== lineIds.length ||
    source.elements_inside.some((element) => !elementIds.includes(element.id)) ||
    source.source_material_line_ids.some((id) => !lineIds.includes(id))) {
    return { ...state, issues: [...state.issues, `SPLIT parts do not preserve all source material from ${operation.source_section_id}.`] };
  }

  const parts: SequenceNode[] = operation.parts.map((part) => ({
    id: part.part_id,
    kind: "split_part",
    label_key: part.label_key,
    source_section_ids: [...source.source_section_ids],
    source_element_ids: [...part.element_ids],
    source_material_line_ids: [...part.material_line_ids],
    stage_tags: [...part.stage_tags],
    element_type: [part.element_type],
    elements_inside: source.elements_inside.filter((element) => part.element_ids.includes(element.id)).map((element) => ({ ...element })),
    needs_input: false,
    echo_source: false,
  }));
  const nodes = [...state.nodes];
  nodes.splice(index, 1, ...parts);
  return { ...state, nodes };
}

function applyDemote(state: TransformationState, operation: DemoteOperation): TransformationState {
  const invalidAnchor = anchorIssue(state, operation.anchor);
  if (invalidAnchor) return { ...state, issues: [...state.issues, invalidAnchor] };
  if (!state.elements.some((element) => element.id === operation.commit_button_id && element.type === "commit_button")) {
    return { ...state, issues: [...state.issues, `DEMOTE button ${operation.commit_button_id} was not found.`] };
  }
  return {
    ...state,
    element_dispositions: [
      ...state.element_dispositions,
      { element_id: operation.commit_button_id, source_section_id: operation.source_section_id, action: "demoted_to_link", destination: operation.anchor },
    ],
  };
}

function applyAttach(state: TransformationState, operation: AttachOperation): TransformationState {
  const invalidAnchor = anchorIssue(state, operation.anchor);
  if (invalidAnchor) return { ...state, issues: [...state.issues, invalidAnchor] };
  const side = operation.side === "before" ? "before" : "after";
  const node = { ...makeBlockNode(operation), attached_to: operation.anchor };
  return insertNode(state, node, operation.anchor, side);
}

function applyDefer(state: TransformationState, operation: DeferOperation): TransformationState {
  const invalidAnchor = anchorIssue(state, operation.submit_anchor);
  if (invalidAnchor) return { ...state, issues: [...state.issues, invalidAnchor] };
  if (!state.elements.some((element) => element.id === operation.element_id)) {
    return { ...state, issues: [...state.issues, `DEFER element ${operation.element_id} was not found.`] };
  }
  return {
    ...state,
    element_dispositions: [
      ...state.element_dispositions,
      { element_id: operation.element_id, source_section_id: operation.source_section_id, action: "deferred", destination: operation.submit_anchor },
    ],
  };
}

function applyBrief(state: TransformationState, operation: BriefOperation): TransformationState {
  if (!state.nodes.some((node) => node.id === operation.section_id)) {
    return { ...state, issues: [...state.issues, `BRIEF section ${operation.section_id} was not found.`] };
  }
  return {
    ...state,
    briefs: [...state.briefs, ...operation.rule_ids.map((rule_id) => ({ rule_id, section_id: operation.section_id, note_key: operation.note_key }))],
    nodes: [...state.nodes],
  };
}

function applyCollect(state: TransformationState, operation: CollectOperation): TransformationState {
  return {
    ...state,
    collect: [...state.collect, ...operation.rule_ids.map((rule_id) => ({
      item_id: operation.item_id,
      rule_id,
      item_key: operation.item_key,
      operation_id: operation.operation_id,
    }))],
  };
}

export function applySequenceOperation(
  state: TransformationState,
  operation: SequenceOperation,
  materialLines: MaterialLine[],
): TransformationState {
  switch (operation.op) {
    case "KEEP": return applyKeep(state, operation);
    case "MOVE": return applyMove(state, operation);
    case "INSERT": return applyInsert(state, operation);
    case "EXTRACT": return applyExtract(state, operation, materialLines);
    case "SPLIT": return applySplit(state, operation);
    case "DEMOTE": return applyDemote(state, operation);
    case "ATTACH": return applyAttach(state, operation);
    case "DEFER": return applyDefer(state, operation);
    case "BRIEF": return applyBrief(state, operation);
    case "COLLECT": return applyCollect(state, operation);
  }
}

export function applySequenceOperations(
  sectionIntelligence: SectionIntelligenceResult,
  operations: SequenceOperation[],
): TransformationState {
  const state = createTransformationState(sectionIntelligence.sections);
  const resolution = resolveSequenceOperationConflicts(sectionIntelligence, operations);
  const hardened = hardenSequenceOperations(sectionIntelligence, resolution.operations);
  const issues = [...resolution.review_reasons, ...hardened.review_reasons];
  if (resolution.review_reasons.some((reason) => reason.startsWith("Operation cycle detected:"))) {
    return { ...state, issues };
  }
  const blocked = new Set(hardened.blocked_operation_ids);
  return hardened.operations.reduce(
    (current, operation) => blocked.has(operation.operation_id)
      ? current
      : applySequenceOperation(current, operation, sectionIntelligence.material_lines),
    { ...state, issues },
  );
}
