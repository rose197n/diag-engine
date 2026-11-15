import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { SequenceOperation } from "../domain/diagnosis/SequenceOperation.js";
import type { SectionIntelligenceResult } from "./SectionIntelligence.js";

const STAGE_ORDER = ["R", "P", "C", "Q", "M", "F", "D", "A"] as const;
const DEPENDENCIES = { "8A": "1A", "4A": "3A", "6A": "5A" } as const;

export interface ConflictResolutionResult {
  operations: SequenceOperation[];
  status: "ok" | "needs_review";
  review_reasons: string[];
}

function isPinned(section: SectionIntelligenceResult["sections"][number], pageHeroId: string): boolean {
  return section.id === pageHeroId || [section.element_type, ...section.elements_inside.map((element) => element.type)]
    .some((type) => type === "hero" || type === "nav" || type === "footer" || type === "faq");
}

function causedBy(breaks: CandidateBreak[], dependent: string, root: string): boolean {
  return breaks.some((candidate) => candidate.rule_id === dependent && candidate.status === "confirmed" &&
    candidate.root_or_caused_by.startsWith(`Caused by ${root}`));
}

function uniqueRules(...operations: SequenceOperation[]): SequenceOperation["rule_ids"] {
  return [...new Set(operations.flatMap((operation) => operation.rule_ids))];
}

function collapseMoves(operations: SequenceOperation[]): SequenceOperation[] {
  const lastByTarget = new Map<string, number>();
  operations.forEach((operation, index) => {
    if (operation.op !== "MOVE") return;
    const target = operation.element_id ? `${operation.section_id}:element:${operation.element_id}` : operation.section_id;
    lastByTarget.set(target, index);
  });
  return operations.flatMap((operation, index): SequenceOperation[] => {
    if (operation.op !== "MOVE") return [operation];
    const target = operation.element_id ? `${operation.section_id}:element:${operation.element_id}` : operation.section_id;
    const lastIndex = lastByTarget.get(target);
    if (lastIndex === undefined || lastIndex === index) {
      const previous = operations.filter((item): item is Extract<SequenceOperation, { op: "MOVE" }> =>
        item.op === "MOVE" && (item.element_id ? `${item.section_id}:element:${item.element_id}` : item.section_id) === target,
      );
      return [{ ...operation, rule_ids: uniqueRules(...previous) }];
    }
    return [];
  });
}

function mergeResolvedDependencies(operations: SequenceOperation[], input: SectionIntelligenceResult, breaks: CandidateBreak[]): SequenceOperation[] {
  let resolved = [...operations];

  if (causedBy(breaks, "4A", "3A")) {
    const combined = resolved.find((operation) => operation.op === "INSERT" && operation.rule_ids.includes("3A") &&
      operation.block.stage_tags.includes("C") && operation.block.stage_tags.includes("Q"));
    if (combined) {
      resolved = resolved.flatMap((operation) => {
        if (operation.op !== "INSERT" || !operation.rule_ids.includes("4A") || operation.block.id !== "block:4A:consequence") return [operation];
        combined.rule_ids = uniqueRules(combined, operation);
        return [];
      });
    }
  }

  if (causedBy(breaks, "8A", "1A")) {
    const rootDemotions = resolved.filter((operation): operation is Extract<SequenceOperation, { op: "DEMOTE" }> =>
      operation.op === "DEMOTE" && operation.rule_ids.includes("1A"),
    );
    resolved = resolved.flatMap((operation) => {
      if (operation.op !== "DEMOTE" || !operation.rule_ids.includes("8A")) return [operation];
      const duplicate = rootDemotions.find((root) => root.commit_button_id === operation.commit_button_id &&
        root.anchor.section_id === operation.anchor.section_id && root.anchor.element_id === operation.anchor.element_id);
      if (!duplicate) return [operation];
      duplicate.rule_ids = uniqueRules(duplicate, operation);
      return [];
    });
  }

  if (causedBy(breaks, "6A", "5A")) {
    const positionById = new Map(input.sections.map((section) => [section.id, section.position]));
    const rootMoves = resolved.filter((operation): operation is Extract<SequenceOperation, { op: "MOVE" }> =>
      operation.op === "MOVE" && !operation.element_id && operation.rule_ids.includes("5A"),
    );
    resolved = resolved.flatMap((operation) => {
      if (operation.op !== "MOVE" || !operation.rule_ids.includes("6A")) return [operation];
      const root = rootMoves.find((move) => {
        if (move.section_id !== operation.anchor.section_id) return false;
        const anchorPosition = positionById.get(move.anchor.section_id);
        const proofPosition = positionById.get(operation.section_id);
        const mechanismPosition = positionById.get(move.section_id);
        return anchorPosition !== undefined && proofPosition !== undefined && mechanismPosition !== undefined &&
          anchorPosition < proofPosition && proofPosition < mechanismPosition;
      });
      if (!root) return [operation];
      root.rule_ids = uniqueRules(root, operation);
      return [];
    });
  }

  return resolved;
}

function resolveInsertStages(operations: SequenceOperation[], input: SectionIntelligenceResult): SequenceOperation[] {
  return operations.flatMap((operation): SequenceOperation[] => {
    if (operation.op !== "INSERT" || operation.block.stage_tags.length === 0) return [operation];
    if (operation.rule_ids.includes("6D") && operation.block.id === "block:6D:small-count") return [operation];

    const missingStages = operation.block.stage_tags.filter((stage) =>
      !input.sections.some((section) => section.stage_tags.includes(stage)),
    );
    const existingStages = operation.block.stage_tags.flatMap((stage) => {
      const section = [...input.sections].sort((a, b) => a.position - b.position)
        .find((item) => item.stage_tags.includes(stage));
      return section ? [{ stage, section }] : [];
    });
    const resolved: SequenceOperation[] = [];
    if (missingStages.length > 0) {
      resolved.push({
        ...operation,
        required_stages: missingStages,
        reason_data: { ...operation.reason_data, required_stages: missingStages, missing_stages: missingStages },
        block: { ...operation.block, stage_tags: missingStages },
      });
    }
    for (const { stage, section } of existingStages) {
      resolved.push({
        operation_id: `${operation.operation_id}:brief:${section.id}:${stage}`,
        op: "BRIEF",
        rule_ids: [...operation.rule_ids],
        source_section_ids: [section.id],
        source_element_ids: [],
        source_material_line_ids: [],
        required_stages: [stage],
        reason_data: { required_stages: [stage], missing_stages: [], note_key: `strengthen_${stage.toLowerCase()}_stage` },
        status: "ready",
        section_id: section.id,
        note_key: `strengthen_${stage.toLowerCase()}_stage`,
      });
    }
    return resolved;
  });
}

function findCycle(operations: SequenceOperation[]): string[] | null {
  const edges = new Map<string, string[]>();
  const addEdge = (from: string, to: string) => edges.set(from, [...(edges.get(from) ?? []), to]);
  for (const operation of operations) {
    if (operation.op === "MOVE" && !operation.element_id) addEdge(operation.anchor.section_id, operation.section_id);
    else if (operation.op === "INSERT" || operation.op === "EXTRACT" || operation.op === "ATTACH") {
      addEdge(operation.anchor.section_id, operation.block.id);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];
  const visit = (node: string): string[] | null => {
    if (visiting.has(node)) return [...stack.slice(stack.indexOf(node)), node];
    if (visited.has(node)) return null;
    visiting.add(node);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  };
  for (const node of edges.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
}

function operationStageRank(operation: SequenceOperation, input: SectionIntelligenceResult): number {
  const stages = "block" in operation
    ? operation.block.stage_tags
    : operation.op === "MOVE"
      ? input.sections.find((section) => section.id === operation.section_id)?.stage_tags ?? []
      : [];
  return Math.min(...stages.map((stage) => STAGE_ORDER.indexOf(stage)), STAGE_ORDER.length);
}

function orderRootAndStageOperations(
  operations: SequenceOperation[],
  input: SectionIntelligenceResult,
  breaks: CandidateBreak[],
): SequenceOperation[] {
  const originalIndex = new Map(operations.map((operation, index) => [operation.operation_id, index]));
  const breakIndex = new Map(breaks.map((candidate, index) => [candidate.rule_id, index]));
  const rank = (operation: SequenceOperation) => {
    let rootIndex = Number.MAX_SAFE_INTEGER;
    let dependent = 0;
    for (const ruleId of operation.rule_ids) {
      const parent = DEPENDENCIES[ruleId as keyof typeof DEPENDENCIES];
      const isDependent = parent !== undefined && causedBy(breaks, ruleId, parent);
      const candidateRootIndex = breakIndex.get(isDependent ? parent : ruleId);
      if (candidateRootIndex !== undefined && candidateRootIndex < rootIndex) {
        rootIndex = candidateRootIndex;
        dependent = isDependent ? 1 : 0;
      }
    }
    return [rootIndex, dependent, operationStageRank(operation, input), originalIndex.get(operation.operation_id) ?? 0];
  };
  const ranked = [...operations].sort((a, b) => {
    const left = rank(a);
    const right = rank(b);
    for (let index = 0; index < left.length; index++) {
      if (left[index] !== right[index]) return left[index] - right[index];
    }
    return 0;
  });

  const creators = new Map<string, SequenceOperation>();
  for (const operation of ranked) {
    if ("block" in operation) creators.set(operation.block.id, operation);
  }
  const ordered: SequenceOperation[] = [];
  const emitted = new Set<SequenceOperation>();
  const emit = (operation: SequenceOperation): void => {
    if (emitted.has(operation)) return;
    emitted.add(operation);
    const anchor = "anchor" in operation ? operation.anchor
      : operation.op === "DEFER" ? operation.submit_anchor : undefined;
    const creator = anchor ? creators.get(anchor.section_id) : undefined;
    // Cycles are checked before ordering. A generated anchor's creator must
    // precede its consumer, even when its break/stage rank would put it later.
    if (creator) emit(creator);
    ordered.push(operation);
  };
  for (const operation of ranked) emit(operation);
  return ordered;
}

export function resolveSequenceOperationConflicts(
  input: SectionIntelligenceResult,
  operations: SequenceOperation[],
  breaks: CandidateBreak[] = [],
): ConflictResolutionResult {
  const pinnedIds = new Set(input.sections.filter((section) => isPinned(section, input.page_facts.hero)).map((section) => section.id));
  const movable = operations.filter((operation) => operation.op !== "MOVE" || !pinnedIds.has(operation.section_id));
  const collapsed = collapseMoves(movable);
  const merged = resolveInsertStages(mergeResolvedDependencies(collapsed, input, breaks), input);
  const mixedReasons = [...new Set(merged.flatMap((operation) => {
    if (operation.op !== "MOVE" || operation.element_id) return [];
    const section = input.sections.find((item) => item.id === operation.section_id);
    return section?.mixed ? [`Mixed section ${section.id} could not be isolated for MOVE rules ${operation.rule_ids.join(", ")}.`] : [];
  }))];
  const cycle = findCycle(merged);
  const reviewReasons = [
    ...mixedReasons,
    ...(cycle ? [`Operation cycle detected: ${cycle.join(" -> ")}.`] : []),
  ];
  if (reviewReasons.length > 0) {
    return {
      operations: cycle ? merged : orderRootAndStageOperations(merged, input, breaks),
      status: "needs_review",
      review_reasons: reviewReasons,
    };
  }
  return { operations: orderRootAndStageOperations(merged, input, breaks), status: "ok", review_reasons: [] };
}
