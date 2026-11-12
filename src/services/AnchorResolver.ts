import type { AnchorName, SequenceAnchor } from "../domain/diagnosis/SequenceOperation.js";
import type { StageCode } from "../config/recommended-sequence.js";
import type { IntelligenceSection, SectionElementType } from "./SectionIntelligence.js";

export interface AnchorableSection {
  id: string;
  position: number;
  stage_tags: StageCode[];
  element_type: SectionElementType | SectionElementType[];
  elements_inside: Array<{ id: string; type: string }>;
}

function hasElement(section: AnchorableSection, type: string): boolean {
  return (Array.isArray(section.element_type) ? section.element_type.includes(type as SectionElementType) : section.element_type === type) ||
    section.elements_inside.some((element) => element.type === type);
}

function earliest(sections: AnchorableSection[], predicate: (section: AnchorableSection) => boolean): AnchorableSection | undefined {
  return [...sections].sort((a, b) => a.position - b.position).find(predicate);
}

function latest(sections: AnchorableSection[], predicate: (section: AnchorableSection) => boolean): AnchorableSection | undefined {
  return [...sections].sort((a, b) => b.position - a.position).find(predicate);
}

export function lookupAnchor(
  sections: AnchorableSection[],
  name: AnchorName,
  flaggedQuestionId?: string,
): SequenceAnchor | null {
  const ordered = [...sections].sort((a, b) => a.position - b.position);
  let section: AnchorableSection | undefined;
  let elementId: string | undefined;

  switch (name) {
    case "HERO":
      section = ordered.find((item) => item.position === 1);
      break;
    case "LAST_R":
      section = latest(ordered, (item) => item.stage_tags.includes("R") || item.stage_tags.includes("P"));
      break;
    case "FIRST_SOLUTION":
      section = earliest(ordered, (item) => item.position !== 1 && (hasElement(item, "product") || hasElement(item, "mechanism")));
      break;
    case "FIRST_PRICE":
      section = earliest(ordered, (item) => hasElement(item, "price"));
      break;
    case "FIRST_COMMIT":
      section = earliest(ordered, (item) => hasElement(item, "commit_button"));
      break;
    case "MECH":
      section = earliest(ordered, (item) => item.stage_tags.includes("M"));
      break;
    case "C_BLOCK":
      section = earliest(ordered, (item) => item.stage_tags.includes("C"));
      break;
    case "Q_BLOCK":
      section = earliest(ordered, (item) => item.stage_tags.includes("Q"));
      break;
    case "ASK_GATE":
      section = earliest(ordered, (item) => item.stage_tags.includes("Q")) ??
        earliest(ordered, (item) => item.stage_tags.includes("C"));
      break;
    case "SUBMIT": {
      if (!flaggedQuestionId) return null;
      section = earliest(ordered, (item) =>
        hasElement(item, "form") && item.elements_inside.some((element) => element.id === flaggedQuestionId && element.type === "form_question") &&
        item.elements_inside.some((element) => element.type === "commit_button"),
      );
      elementId = section?.elements_inside.find((element) => element.type === "commit_button")?.id;
      if (!elementId) return null;
      break;
    }
  }

  return section ? { name, section_id: section.id, ...(elementId ? { element_id: elementId } : {}) } : null;
}

export function resolveAnchorTable(sections: IntelligenceSection[], flaggedQuestionId?: string): Partial<Record<AnchorName, SequenceAnchor>> {
  const names: AnchorName[] = [
    "HERO", "LAST_R", "FIRST_SOLUTION", "FIRST_PRICE", "FIRST_COMMIT", "MECH", "C_BLOCK", "Q_BLOCK", "ASK_GATE",
  ];
  const anchors: Partial<Record<AnchorName, SequenceAnchor>> = {};
  for (const name of names) {
    const anchor = lookupAnchor(sections, name);
    if (anchor) anchors[name] = anchor;
  }
  if (flaggedQuestionId) {
    const submit = lookupAnchor(sections, "SUBMIT", flaggedQuestionId);
    if (submit) anchors.SUBMIT = submit;
  }
  return anchors;
}
