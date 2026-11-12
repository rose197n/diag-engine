import { DEPENDENCY_TABLE } from "../config/dependency-table.js";
import { stageOrder } from "../domain/diagnosis/DecisionSequence.js";
import type { DecisionBreakRecord } from "../domain/diagnosis/DecisionBreak.js";

const DEPENDENTS_BY_RULE = DEPENDENCY_TABLE.root as Readonly<Record<string, readonly string[] | undefined>>;
const ROOT_RULE_IDS = new Set<string>(Object.values(DEPENDENCY_TABLE.root).flat());
const INDEPENDENT_RULE_IDS = new Set<string>(DEPENDENCY_TABLE.independent);

function sectionOrder(position: string): number {
  return Number.parseInt(position.match(/Section (\d+)/)?.[1] ?? "0", 10);
}

function compareEarliest(a: DecisionBreakRecord, b: DecisionBreakRecord): number {
  const stageDifference = (stageOrder.get(a.stage) ?? Number.MAX_SAFE_INTEGER) -
    (stageOrder.get(b.stage) ?? Number.MAX_SAFE_INTEGER);
  return stageDifference || sectionOrder(a.position) - sectionOrder(b.position);
}

function causedBy(parent: DecisionBreakRecord): string {
  return `Caused by ${parent.rule_id} (${parent.break_name})`;
}

export function resolveRootCauses(candidates: DecisionBreakRecord[]): DecisionBreakRecord[] {
  const candidatesByRule = new Map<string, DecisionBreakRecord[]>();
  for (const candidate of candidates) {
    const sameRule = candidatesByRule.get(candidate.rule_id) ?? [];
    sameRule.push(candidate);
    candidatesByRule.set(candidate.rule_id, sameRule);
  }

  return candidates.map((candidate) => {
    if (INDEPENDENT_RULE_IDS.has(candidate.rule_id)) {
      return { ...candidate, root_or_caused_by: "Independent break" };
    }

    const configuredRoots = DEPENDENTS_BY_RULE[candidate.rule_id] ?? [];
    const parent = configuredRoots
      .flatMap((ruleId) => candidatesByRule.get(ruleId) ?? [])
      .filter((root) => (stageOrder.get(root.stage) ?? Number.MAX_SAFE_INTEGER) <
        (stageOrder.get(candidate.stage) ?? Number.MAX_SAFE_INTEGER))
      .sort(compareEarliest)[0];

    if (parent) {
      return { ...candidate, root_or_caused_by: causedBy(parent) };
    }

    if (ROOT_RULE_IDS.has(candidate.rule_id)) {
      return { ...candidate, root_or_caused_by: "Root break" };
    }

    return { ...candidate, root_or_caused_by: "Independent break" };
  });
}