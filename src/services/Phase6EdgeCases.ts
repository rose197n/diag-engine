import { RULE_REGISTRY, type RuleId } from "../config/rule-list.js";
import type { SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { SectionIntelligenceResult } from "./SectionIntelligence.js";

export interface HardenedOperations {
  operations: SequenceOperation[];
  blocked_operation_ids: string[];
  review_reasons: string[];
}

function orderedRules(ruleIds: RuleId[]): RuleId[] {
  const found = new Set(ruleIds);
  return (Object.keys(RULE_REGISTRY) as RuleId[]).filter((ruleId) => found.has(ruleId));
}

function sourceIds(operation: SequenceOperation): string[] {
  return [...new Set([
    ...operation.source_section_ids,
    ...operation.source_element_ids,
    ...operation.source_material_line_ids,
    ...(operation.op === "MOVE" && operation.element_id ? [operation.element_id] : []),
    ...(operation.op === "EXTRACT" && operation.source_element_id ? [operation.source_element_id] : []),
    ...(operation.op === "EXTRACT" && operation.material_line_id ? [operation.material_line_id] : []),
    ...(operation.op === "DEMOTE" ? [operation.commit_button_id] : []),
    ...(operation.op === "DEFER" ? [operation.element_id] : []),
    ...(operation.op === "COLLECT" ? [operation.item_key] : []),
    ...(operation.op === "BRIEF" ? [operation.note_key] : []),
    ...("block" in operation && operation.block.source.kind !== "needs_input" ? operation.block.source.ids : []),
  ])].sort();
}

function anchorId(operation: SequenceOperation): string {
  if (operation.op === "MOVE" || operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH" || operation.op === "DEMOTE") {
    return `${operation.anchor.section_id}:${operation.anchor.element_id ?? ""}:${operation.anchor.material_line_id ?? ""}`;
  }
  if (operation.op === "DEFER") {
    return `${operation.submit_anchor.section_id}:${operation.submit_anchor.element_id ?? ""}:${operation.submit_anchor.material_line_id ?? ""}`;
  }
  return "";
}

function destination(operation: SequenceOperation): string {
  switch (operation.op) {
    case "MOVE": return `${anchorId(operation)}:${operation.placement}`;
    case "INSERT": return `${anchorId(operation)}:${operation.placement}:${operation.block.label_key}:${operation.block.stage_tags.join(",")}`;
    case "EXTRACT": return `${anchorId(operation)}:${operation.placement}:${operation.block.label_key}:${operation.block.stage_tags.join(",")}`;
    case "ATTACH": return `${anchorId(operation)}:${operation.side}:${operation.block.label_key}:${operation.block.stage_tags.join(",")}`;
    case "DEMOTE": return `link:${anchorId(operation)}`;
    case "DEFER": return `defer:${anchorId(operation)}`;
    case "SPLIT": return operation.parts.map((part) =>
      `${part.part_id}:${part.element_ids.slice().sort().join(",")}:${part.material_line_ids.slice().sort().join(",")}:${part.stage_tags.join(",")}`,
    ).join("|");
    case "BRIEF": return operation.note_key;
    case "COLLECT": return operation.item_key;
    case "KEEP": return operation.section_id;
  }
}

function physicalKey(operation: SequenceOperation): string {
  return JSON.stringify([operation.op, sourceIds(operation), destination(operation)]);
}

function targetIdentity(operation: SequenceOperation): string | null {
  switch (operation.op) {
    case "MOVE": return operation.element_id ? `element:${operation.element_id}` : `section:${operation.section_id}`;
    case "EXTRACT": return operation.source_type === "element"
      ? `element:${operation.source_element_id ?? ""}`
      : `material:${operation.material_line_id ?? ""}`;
    case "DEMOTE": return `element:${operation.commit_button_id}`;
    case "DEFER": return `element:${operation.element_id}`;
    case "SPLIT": return `section:${operation.source_section_id}`;
    case "INSERT": return `block:${operation.block.stage_tags.join(",")}:${operation.block.label_key}`;
    case "ATTACH": return operation.source_material_line_ids.length > 0
      ? `material:${operation.source_material_line_ids.slice().sort().join(",")}`
      : operation.source_element_ids.length > 0
        ? `element:${operation.source_element_ids.slice().sort().join(",")}`
        : `attach:${operation.block.label_key}`;
    default: return null;
  }
}

function mergeDuplicate(existing: SequenceOperation, duplicate: SequenceOperation): SequenceOperation {
  return {
    ...existing,
    rule_ids: orderedRules([...existing.rule_ids, ...duplicate.rule_ids]),
    source_section_ids: [...new Set([...existing.source_section_ids, ...duplicate.source_section_ids])],
    source_element_ids: [...new Set([...existing.source_element_ids, ...duplicate.source_element_ids])],
    source_material_line_ids: [...new Set([...existing.source_material_line_ids, ...duplicate.source_material_line_ids])],
  } as SequenceOperation;
}

function missingSourceReason(operation: SequenceOperation, input: SectionIntelligenceResult): string | undefined {
  const lines = new Map(input.material_lines.map((line) => [line.id, line]));
  const requiredIds = new Set(operation.source_material_line_ids);
  if ((operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH") && operation.block.source.kind === "material_lines") {
    for (const id of operation.block.source.ids) requiredIds.add(id);
  }
  if (operation.op === "EXTRACT" && operation.source_type === "material_line" && operation.material_line_id) requiredIds.add(operation.material_line_id);
  for (const id of [...requiredIds].sort()) {
    const line = lines.get(id);
    if (!line) return `Operation ${operation.operation_id} requires missing material line ${id}; execution was withheld for review.`;
    if ((operation.op === "EXTRACT" && operation.source_type === "material_line" && operation.from_section_id !== line.source_section_id) ||
      (operation.source_section_ids.length > 0 && !operation.source_section_ids.includes(line.source_section_id))) {
      return `Operation ${operation.operation_id} has a material source mismatch for ${id}; execution was withheld for review.`;
    }
  }
  return undefined;
}

function unsafeMixedMove(operation: SequenceOperation, input: SectionIntelligenceResult): string | undefined {
  if (operation.op !== "MOVE" || operation.element_id) return undefined;
  const section = input.sections.find((item) => item.id === operation.section_id);
  return section?.mixed
    ? `Operation ${operation.operation_id} cannot move mixed section ${section.id} without isolating its elements; execution was withheld for review.`
    : undefined;
}

function invalidSourceReason(operation: SequenceOperation, input: SectionIntelligenceResult): string | undefined {
  if (operation.op === "MOVE" && operation.element_id) {
    const source = input.sections.find((section) => section.id === operation.section_id);
    if (!source?.elements_inside.some((element) => element.id === operation.element_id)) {
      return `Operation ${operation.operation_id} cannot locate element ${operation.element_id} in ${operation.section_id}; execution was withheld for review.`;
    }
  }
  if (operation.op === "DEMOTE") {
    const source = input.sections.find((section) => section.id === operation.source_section_id);
    if (!source?.elements_inside.some((element) => element.id === operation.commit_button_id && element.type === "commit_button")) {
      return `Operation ${operation.operation_id} cannot locate commit button ${operation.commit_button_id} in ${operation.source_section_id}; execution was withheld for review.`;
    }
  }
  if (operation.op === "DEFER") {
    const source = input.sections.find((section) => section.id === operation.source_section_id);
    if (!source?.elements_inside.some((element) => element.id === operation.element_id)) {
      return `Operation ${operation.operation_id} cannot locate element ${operation.element_id} in ${operation.source_section_id}; execution was withheld for review.`;
    }
  }
  if (operation.op === "SPLIT") {
    const source = input.sections.find((section) => section.id === operation.source_section_id);
    if (!source) return `Operation ${operation.operation_id} cannot locate split source ${operation.source_section_id}; execution was withheld for review.`;
    const elements = operation.parts.flatMap((part) => part.element_ids);
    const materials = operation.parts.flatMap((part) => part.material_line_ids);
    const expectedElements = source.elements_inside.map((element) => element.id);
    const expectedMaterials = source.material_line_ids;
    const knownMaterials = new Set(input.material_lines.map((line) => line.id));
    if (new Set(elements).size !== elements.length || new Set(materials).size !== materials.length ||
      expectedElements.some((id) => !elements.includes(id)) || elements.some((id) => !expectedElements.includes(id)) ||
      expectedMaterials.some((id) => !materials.includes(id)) || materials.some((id) => !expectedMaterials.includes(id) || !knownMaterials.has(id))) {
      return `Operation ${operation.operation_id} cannot safely separate all content from ${operation.source_section_id}; execution was withheld for review.`;
    }
  }
  return undefined;
}

export function hardenSequenceOperations(
  input: SectionIntelligenceResult,
  operations: SequenceOperation[],
): HardenedOperations {
  const uniqueOperations: SequenceOperation[] = [];
  const byPhysicalChange = new Map<string, number>();
  for (const operation of operations) {
    const key = physicalKey(operation);
    const duplicateIndex = byPhysicalChange.get(key);
    if (duplicateIndex === undefined) {
      byPhysicalChange.set(key, uniqueOperations.length);
      uniqueOperations.push(operation);
    } else {
      uniqueOperations[duplicateIndex] = mergeDuplicate(uniqueOperations[duplicateIndex], operation);
    }
  }

  const targetOperations = new Map<string, SequenceOperation[]>();
  for (const operation of uniqueOperations) {
    const target = targetIdentity(operation);
    if (target) targetOperations.set(target, [...(targetOperations.get(target) ?? []), operation]);
  }

  const blocked = new Set<string>();
  const reasons = new Set<string>();
  for (const [target, group] of targetOperations) {
    if (group.length < 2) continue;
    const operationIds = group.map((operation) => operation.operation_id);
    for (const operationId of operationIds) blocked.add(operationId);
    reasons.add(`Conflicting operations for ${target} (${operationIds.join(", ")}); none were applied and review is required.`);
  }

  for (const operation of uniqueOperations) {
    const reason = missingSourceReason(operation, input) ?? unsafeMixedMove(operation, input) ?? invalidSourceReason(operation, input);
    if (reason) {
      blocked.add(operation.operation_id);
      reasons.add(reason);
    }
  }

  return {
    operations: uniqueOperations,
    blocked_operation_ids: [...blocked],
    review_reasons: [...reasons],
  };
}