import type { StageCode } from "../config/recommended-sequence.js";
import type { SectionElementType, SectionIntelligenceResult } from "./SectionIntelligence.js";

export interface StateMachineViolation {
  section_id: string;
  element_types: SectionElementType[];
  missing_stages: StageCode[];
  unsatisfied_any_of: StageCode[][];
}

export interface SectionStateRecord {
  section_id: string;
  position: number;
  state_before: StageCode[];
  required_stages: StageCode[];
  required_any_of: StageCode[][];
  missing_stages: StageCode[];
  provided_stages: StageCode[];
  state_after: StageCode[];
  violations: StateMachineViolation[];
}

export interface StateMachineResult {
  sections: SectionStateRecord[];
  violations: StateMachineViolation[];
}

interface StageRequirements {
  all: StageCode[];
  any?: StageCode[][];
}

const CANONICAL_STAGE_ORDER: readonly StageCode[] = ["R", "P", "C", "Q", "M", "F", "D", "A"];
const ELEMENT_TYPES = new Set<SectionElementType>([
  "hero", "outcome", "product", "authority", "positioning", "mechanism", "proof",
  "price", "commit_button", "form", "faq", "nav", "footer",
]);

const REQUIREMENTS: Partial<Record<SectionElementType, StageRequirements>> = {
  product: { all: ["R", "C"] },
  mechanism: { all: ["R", "C"] },
  authority: { all: ["R"] },
  positioning: { all: ["C"] },
  proof: { all: ["R", "M"] },
  price: { all: ["C"] },
  commit_button: { all: ["C"], any: [["R", "P"]] },
};

function uniqueInStageOrder(codes: StageCode[]): StageCode[] {
  const found = new Set(codes);
  return CANONICAL_STAGE_ORDER.filter((stage) => found.has(stage));
}

function sectionElementTypes(section: SectionIntelligenceResult["sections"][number]): SectionElementType[] {
  const found = new Set<SectionElementType>([section.element_type]);
  for (const element of section.elements_inside) {
    if (ELEMENT_TYPES.has(element.type as SectionElementType)) found.add(element.type as SectionElementType);
  }
  return ELEMENT_TYPES_ORDER.filter((elementType) => found.has(elementType));
}

const ELEMENT_TYPES_ORDER: readonly SectionElementType[] = [
  "hero", "outcome", "product", "authority", "positioning", "mechanism", "proof",
  "price", "commit_button", "form", "faq", "nav", "footer",
];

function requirementsForSection(
  elementTypes: SectionElementType[],
  hasConsequenceBlock: boolean,
): StageRequirements {
  const all: StageCode[] = [];
  const any: StageCode[][] = [];

  for (const elementType of elementTypes) {
    const requirement = REQUIREMENTS[elementType];
    if (!requirement) continue;
    all.push(...requirement.all);
    if (elementType === "commit_button" && hasConsequenceBlock) all.push("Q");
    any.push(...(requirement.any ?? []));
  }

  return { all: uniqueInStageOrder(all), any };
}

function missingRequirements(
  requirements: StageRequirements,
  state: Set<StageCode>,
): { missing: StageCode[]; unsatisfiedAny: StageCode[][] } {
  const missingAll = requirements.all.filter((stage) => !state.has(stage));
  const unsatisfiedAny = (requirements.any ?? []).filter((group) => !group.some((stage) => state.has(stage)));
  return {
    missing: uniqueInStageOrder([...missingAll, ...unsatisfiedAny.flat()]),
    unsatisfiedAny: unsatisfiedAny.map((group) => uniqueInStageOrder(group)),
  };
}

export function runRecommendedSequenceStateMachine(
  sectionIntelligence: SectionIntelligenceResult,
): StateMachineResult {
  const hasConsequenceBlock = sectionIntelligence.sections.some((section) => section.stage_tags.includes("Q"));
  const state = new Set<StageCode>();
  const sectionRecords: SectionStateRecord[] = [];
  const allViolations: StateMachineViolation[] = [];

  for (const section of sectionIntelligence.sections) {
    const stateBefore = uniqueInStageOrder([...state]);
    const elementTypes = sectionElementTypes(section);
    const requirements = requirementsForSection(elementTypes, hasConsequenceBlock);
    const missing = missingRequirements(requirements, state);
    const sectionViolations: StateMachineViolation[] = [];

    if (missing.missing.length > 0) {
      sectionViolations.push({
        section_id: section.id,
        element_types: elementTypes,
        missing_stages: missing.missing,
        unsatisfied_any_of: missing.unsatisfiedAny,
      });
    }

    for (const stage of section.stage_tags) state.add(stage);
    const stateAfter = uniqueInStageOrder([...state]);
    sectionRecords.push({
      section_id: section.id,
      position: section.position,
      state_before: stateBefore,
      required_stages: uniqueInStageOrder([...requirements.all, ...(requirements.any ?? []).flat()]),
      required_any_of: (requirements.any ?? []).map((group) => uniqueInStageOrder(group)),
      missing_stages: missing.missing,
      provided_stages: uniqueInStageOrder(section.stage_tags),
      state_after: stateAfter,
      violations: sectionViolations,
    });
    allViolations.push(...sectionViolations);
  }

  return { sections: sectionRecords, violations: allViolations };
}