import type { PageDocument } from "../domain/page/PageDocument.js";
import type { TaggedSection } from "./SectionTagger.js";
import type { StageCode } from "../config/recommended-sequence.js";
import { hasRecognitionEvidence } from "./RecognitionEvidence.js";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";

export type SectionReadStatus = "read" | "not read";
export type SectionElementType =
  | "hero"
  | "outcome"
  | "product"
  | "authority"
  | "positioning"
  | "mechanism"
  | "proof"
  | "price"
  | "commit_button"
  | "form"
  | "faq"
  | "nav"
  | "footer";
export type MaterialLineType = "pain" | "cost" | "step" | "result";
export type ContainedElementType = SectionElementType | "path" | "form_question" | "small_count";

export interface ContainedElement {
  id: string;
  type: ContainedElementType;
  quote: string;
}

export interface IntelligenceSection {
  id: string;
  position: number;
  label: string;
  stage_tags: StageCode[];
  element_type: SectionElementType;
  elements_inside: ContainedElement[];
  material_line_ids: string[];
  read_status: SectionReadStatus;
  mixed: boolean;
}

export interface MaterialLine {
  id: string;
  type: MaterialLineType;
  quote: string;
  source_section_id: string;
  position: number;
  line_index: number;
}

export interface SectionIntelligencePageFacts {
  hero: string;
  first_commit: string | null;
  first_price: string | null;
  first_solution: string | null;
  last_recognition: string | null;
  first_mechanism: string | null;
  has_price: boolean;
}

export interface SectionIntelligenceResult {
  sections: IntelligenceSection[];
  material_lines: MaterialLine[];
  page_facts: SectionIntelligencePageFacts;
}

const STAGE_CODE_BY_TAG: Record<TaggedSection["stage"], StageCode> = {
  Recognition: "R",
  Pain: "P",
  Cost: "C",
  Consequence: "Q",
  Mechanism: "M",
  Proof: "F",
  "Result and price": "D",
  Ask: "A",
};

const ELEMENT_TYPE_ORDER: SectionElementType[] = [
  "hero", "outcome", "product", "authority", "positioning", "mechanism", "proof",
  "price", "commit_button", "form", "faq", "nav", "footer",
];

const ELEMENT_PATTERNS: Record<Exclude<SectionElementType, "hero" | "mechanism" | "proof" | "price" | "commit_button">, RegExp> = {
  outcome: /\b(get|grow|reach|earn|build|increase|achieve|become|result)\b/i,
  product: /\b(product|program|course|curriculum|module|service|feature|tool|platform|offer)\b/i,
  authority: /\b(founder|expert|certified|award|years? of experience|as seen in|trusted by)\b/i,
  positioning: /\b(founder story|my story|our story|differentiat\w*|unlike|instead of|compared with|compared to|versus|\bvs\.?\b|positioning|alternative|why we|why i started)\b/i,
  form: /\b(form|your name|email address|what does success look like|what are you struggling with|submit application)\b/i,
  faq: /\b(frequently asked questions|\bfaq\b|common questions)\b/i,
  nav: /\b(navigation|menu|home\s*\|\s*about|nav link)\b/i,
  footer: /\b(footer|all rights reserved|privacy policy|terms of service)\b/i,
};

const COMMIT_PATTERN = /\b(book|schedule|apply|buy|purchase|start|join|enroll|register|checkout|reserve|claim|sign\s*up|submit|log\s*in|login|create (?:an? )?account|get started)\b/i;
const PRICE_PATTERN = /(?:[$€£]\s?\d[\d,.]*(?:\s*\/\s*(?:month|year|mo|yr))?|\b\d+\s*(?:credits?|tokens?)\b)/i;
const PRICE_CONTEXT_PATTERN = /\b(price|pricing|investment|program is|course is|offer is|only\s+[$€£]|from\s+[$€£]|per\s+(?:month|year))\b/i;
const PATH_PATTERN = /\b(starter|basic|standard|pro|premium|enterprise|tier|plan|package|service option|choose between)\b/i;
const SMALL_COUNT_PATTERN = /\b(?:only\s+|just\s+)?(?:[1-9]|1\d|2\d)\s+(?:members?|students?|clients?|customers?|users?|people|founders?)\b/i;
const FORM_QUESTION_PATTERN = /\?\s*$|\b(what is your|what are you|what does|describe your|tell us about)\b/i;
const PAIN_PATTERN = /\b(overthinking|procrastination|imposter syndrome|stuck|struggle|frustrat\w*|invisible|ignored|nobody buys|missed deals|pain)\b/i;
const STEP_PATTERN = /\b(step\s*\d+|phase\s*\d+|first.{0,30}then|next.{0,30}finally)\b/i;
const RESULT_PATTERN = /\b(from\s+\S+\s+to\s+\S+|grew\s+from|went\s+from|increased\s+by|reached\s+[$€£]?\d|\d+\s*%|\d+\s+(?:leads?|sales?|clients?|customers?|followers?|members?|students?|views?|revenue))\b/i;

function splitLines(text: string): string[] {
  return (text.match(/[^\n.!?;]+[.!?;]?/g) ?? []).map((line) => line.trim()).filter(Boolean);
}

function detectElementTypes(section: TaggedSection): SectionElementType[] {
  const text = `${section.heading ?? ""} ${section.content}`;
  const detected = new Set<SectionElementType>();
  if (section.sectionIndex === 1) detected.add("hero");
  for (const [type, pattern] of Object.entries(ELEMENT_PATTERNS) as Array<[keyof typeof ELEMENT_PATTERNS, RegExp]>) {
    if (pattern.test(text)) detected.add(type);
  }
  if (section.stage === "Mechanism" || /\b(method|mechanism|process|framework|how it works|step\s*\d+)\b/i.test(text)) detected.add("mechanism");
  if (section.stage === "Proof" || /\b(case study|testimonial|client result|grew from|went from)\b/i.test(text)) detected.add("proof");
  const isProofResult = section.stage === "Proof" && RESULT_PATTERN.test(text);
  if (section.stage === "Result and price" || (!isProofResult && PRICE_PATTERN.test(text) && PRICE_CONTEXT_PATTERN.test(text))) detected.add("price");
  if (COMMIT_PATTERN.test(text)) detected.add("commit_button");
  return ELEMENT_TYPE_ORDER.filter((type) => detected.has(type));
}

function primaryElementType(detected: SectionElementType[]): SectionElementType {
  return detected[0] ?? "outcome";
}

function detectContainedElements(
  section: TaggedSection,
  sectionId: string,
  detectedTypes: SectionElementType[],
): ContainedElement[] {
  const lines = splitLines(section.content);
  const elements: ContainedElement[] = [];
  let elementIndex = 0;
  const add = (type: ContainedElementType, quote: string) => {
    if (elements.some((element) => element.type === type && element.quote === quote)) return;
    elements.push({ id: `${sectionId}:element:${elementIndex++}`, type, quote });
  };

  for (const type of detectedTypes) {
    const pattern = type === "hero" ? null
      : type === "mechanism" ? /\b(method|mechanism|process|framework|how it works|step\s*\d+)\b/i
      : type === "proof" ? /\b(case study|testimonial|client result|grew from|went from)\b/i
      : type === "price" ? PRICE_PATTERN
      : type === "commit_button" ? COMMIT_PATTERN
      : ELEMENT_PATTERNS[type];
    const quote = pattern ? lines.find((line) => pattern.test(line)) : undefined;
    add(type, quote ?? section.heading ?? lines[0] ?? section.content);
  }

  for (const line of lines) {
    if (COMMIT_PATTERN.test(line)) add("commit_button", line);
    const isProofResult = section.stage === "Proof" && RESULT_PATTERN.test(line);
    if (!isProofResult && PRICE_PATTERN.test(line) && PRICE_CONTEXT_PATTERN.test(`${section.heading ?? ""} ${line}`)) add("price", line);
    if (PATH_PATTERN.test(line)) add("path", line);
    if (FORM_QUESTION_PATTERN.test(line) && (section.stage === "Ask" || ELEMENT_PATTERNS.form.test(section.content))) add("form_question", line);
    if (SMALL_COUNT_PATTERN.test(line)) add("small_count", line);
  }
  return elements;
}

interface CostMaterialSpan {
  start: number;
  end: number;
  quote: string;
}

function validatedCostSpans(statement: string, sourcePrefix = "", headingContext = false): CostMaterialSpan[] {
  const hasCost = (evidence: ReturnType<typeof visitorResourceCostContext>) =>
    evidence.hasVisitorLossCost || evidence.hasVisitorResourceCost;
  const context = visitorResourceCostContext(sourcePrefix + statement);
  const validateWindow = (quote: string, before: string, mayUseHeading: boolean): string | null => {
    const normalized = quote.replace(/^(?:and|but|or)\s+(?=(?:you|your)\b)/i, "");
    const evidence = visitorResourceCostContext(normalized);
    if (hasCost(evidence)) return evidence.scoringText;
    // A source heading can supply the missing continuation cause. Require the
    // candidate to contribute the positive evidence; an already qualifying
    // parent/heading cannot promote unrelated content into Cost material.
    if (!mayUseHeading || !before || hasCost(visitorResourceCostContext(before))) return null;
    const bound = visitorResourceCostContext(before + normalized);
    return hasCost(bound) && bound.scoringText.endsWith(normalized) ? normalized : null;
  };
  const lines = Array.from(statement.matchAll(/[^\r\n]+/g), (match) => ({
    start: match.index! + match[0].length - match[0].trimStart().length,
    end: match.index! + match[0].trimEnd().length,
  })).filter((line) => line.end > line.start);
  // Resolve source windows from the end. A formatting line without its own
  // validated (or explicitly rejected) relationship stays attached to the
  // preceding window, so trailing ownership/timing is not dropped. Independent
  // Cost/loss/outcome relationships and existing non-Cost source-unit patterns
  // provide boundaries without changing Cost eligibility.
  const scopes: Array<{ first: number; last: number; scoringText: string }> = [];
  let next = lines.length;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const text = statement.slice(lines[index].start, lines[next - 1].end);
    const evidence = visitorResourceCostContext(text);
    const unit = statement.slice(lines[index].start, lines[index].end);
    // Reuse existing result/commitment recognition for standalone units. A
    // quantity-led result fragment is nominal; a leading commitment predicate
    // introduces its own instruction, rather than modifying the preceding Cost.
    const resultUnit = /^\d/.test(unit) && RESULT_PATTERN.test(unit.replace(/(\d)[kmb]\b/gi, "$1"));
    const commitmentUnit = COMMIT_PATTERN.exec(unit)?.index === 0;
    // An existing authority element can also form an independent source unit:
    // require it at the unit's head with its own following claim/complement,
    // rather than treating an authority word inside a modifier as a boundary.
    const authorityHead = ELEMENT_PATTERNS.authority.exec(unit);
    const authorityUnit = authorityHead?.index === 0 && unit.slice(authorityHead[0].length).replace(/[.!?;]+$/, "").trim().length > 0;
    if (evidence.hasVisitorLossCost || evidence.hasVisitorResourceCost || evidence.hasMeasuredOutcome ||
        evidence.scoringText !== text || resultUnit || commitmentUnit || authorityUnit) {
      scopes.unshift({ first: index, last: next, scoringText: evidence.scoringText });
      next = index;
    } else if (scopes.length) {
      // An explicit source label can govern the following relationship. A
      // changed helper result alone cannot turn a trailing modifier into a
      // leading label or transfer it away from the preceding relationship.
      const following = scopes[0];
      const combined = statement.slice(lines[index].start, lines[following.last - 1].end);
      const bound = visitorResourceCostContext(combined);
      const prefix = statement.slice(lines[index].start, lines[following.first].start);
      if (/:\s*$/.test(text) && bound.scoringText !== prefix + following.scoringText) {
        following.first = index;
        following.scoringText = bound.scoringText;
        next = index;
      }
    }
  }
  const spans: CostMaterialSpan[] = [];
  // Find the smallest independently validated source windows. This preserves
  // each complete relationship, even when several share a newline statement,
  // without depending on whether removing one disables every other Cost flag.
  for (let width = 1; width <= lines.length; width += 1) {
    for (let index = 0; index + width <= lines.length; index += 1) {
      const start = lines[index].start;
      const end = lines[index + width - 1].end;
      if (spans.some((span) => span.start < end && start < span.end)) continue;
      const quote = statement.slice(start, end);
      if (width > 1 && ((!context.hasVisitorLossCost && !context.hasVisitorResourceCost) ||
          !context.scoringText.includes(quote))) continue;
      // A coordinating link is not part of the following explicit actor.
      // Preserve it in the source quote; let the helper validate the full actor,
      // including visitor/external possessives, rather than inferring ownership.
      const before = sourcePrefix + statement.slice(0, start);
      const mayUseHeading = headingContext && statement.slice(0, start).trim().length === 0;
      if (validateWindow(quote, before, mayUseHeading) === null) continue;
      // Validate through the complete source scope, including trailing
      // modifiers, while preserving the minimal original quote for output.
      const following = scopes.find((scope) => scope.first >= index + width);
      const scopeEnd = following ? lines[following.first - 1].end : lines.at(-1)!.end;
      const scopedQuote = statement.slice(start, scopeEnd);
      const validatedText = validateWindow(scopedQuote, before, mayUseHeading);
      if (validatedText === null) continue;
      // The candidate's validated suffix must also survive its original leading
      // context; a positive aggregate or another occurrence cannot qualify it.
      const sourceEvidence = visitorResourceCostContext(sourcePrefix + statement.slice(0, scopeEnd));
      if (sourceEvidence.scoringText.endsWith(validatedText)) spans.push({ start, end, quote });
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

function materialType(section: TaggedSection, line: string): MaterialLineType | null {
  if (section.stage === "Proof" || section.stage === "Result and price") return "result";
  if (section.stage === "Mechanism") return STEP_PATTERN.test(line) || /\b(method|process|framework|step|phase)\b/i.test(line) ? "step" : null;
  if ((section.stage === "Recognition" || section.stage === "Pain") && PAIN_PATTERN.test(line)) return "pain";
  if (STEP_PATTERN.test(line)) return "step";
  if (RESULT_PATTERN.test(line)) return "result";
  return null;
}

function detectMaterialLines(section: TaggedSection, sectionId: string, position: number): MaterialLine[] {
  const material: MaterialLine[] = [];
  const add = (type: MaterialLineType, quote: string) => {
    const lineIndex = material.length;
    material.push({ id: `${sectionId}:${type}:${lineIndex}`, type, quote,
      source_section_id: sectionId, position, line_index: lineIndex });
  };
  const addOtherMaterial = (text: string) => {
    const lines = (text.match(/(?:[^\n.!?;]|(?<=\d)\.(?=\d))+[.!?;]?/g) ?? []).map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      const type = materialType(section, line);
      if (type !== null) add(type, line);
    }
  };
  const heading = section.heading ? `${section.heading}\n` : "";
  // A period between digits belongs to the numeric token in both material
  // passes. Keep source spans intact so match.index and Cost slicing stay valid.
  for (const match of section.content.matchAll(/(?:[^.!?;]|(?<=\d)\.(?=\d))+[.!?;]?/g)) {
    const statement = match[0];
    const sourcePrefix = heading + section.content.slice(0, match.index);
    let cursor = 0;
    for (const span of validatedCostSpans(statement, sourcePrefix, !!section.heading)) {
      addOtherMaterial(statement.slice(cursor, span.start));
      add("cost", span.quote);
      cursor = span.end;
    }
    addOtherMaterial(statement.slice(cursor));
  }
  return material;
}

function detectLabel(section: TaggedSection): string {
  const heading = section.heading?.trim();
  if (heading) return heading;
  return splitLines(section.content)[0] ?? section.content.trim();
}

function firstSectionWith(sections: IntelligenceSection[], predicate: (section: IntelligenceSection) => boolean): string | null {
  return sections.find(predicate)?.id ?? null;
}

export function buildSectionIntelligence(
  pageDocument: PageDocument,
  taggedSections: TaggedSection[],
): SectionIntelligenceResult {
  if (pageDocument.sections.length === 0) {
    throw new Error("Section Intelligence requires a section at hero position 1.");
  }
  if (taggedSections.length !== pageDocument.sections.length) {
    throw new Error("Section Intelligence requires one tagged section for every PageDocument section.");
  }

  const sections: IntelligenceSection[] = [];
  const materialLines: MaterialLine[] = [];
  for (let index = 0; index < pageDocument.sections.length; index += 1) {
    const source = pageDocument.sections[index];
    const tagged = taggedSections[index];
    if (tagged.sectionIndex !== source.index) {
      throw new Error(`Tagged section at position ${index + 1} does not match PageDocument section ${source.index}.`);
    }

    const id = `section-${source.index}`;
    const position = index + 1;
    const detectedTypes = detectElementTypes(tagged);
    const elementType = primaryElementType(detectedTypes);
    const containedTypes = detectedTypes.length > 0 ? detectedTypes : [elementType];
    const elementsInside = detectContainedElements(tagged, id, containedTypes);
    const lines = detectMaterialLines(tagged, id, position);
    const hasRecognition = hasRecognitionEvidence(tagged.content);
    const stages: StageCode[] = hasRecognition ? ["R"] : [];
    if (tagged.stage !== "Recognition") stages.push(STAGE_CODE_BY_TAG[tagged.stage]);
    const section: IntelligenceSection = {
      id,
      position,
      label: detectLabel(tagged),
      stage_tags: stages,
      element_type: elementType,
      elements_inside: elementsInside,
      material_line_ids: lines.map((line) => line.id),
      read_status: pageDocument.coverage === "not_read" ? "not read" : "read",
      mixed: detectedTypes.length > 1,
    };
    sections.push(section);
    materialLines.push(...lines);
  }

  const firstCommit = firstSectionWith(sections, (section) => section.elements_inside.some((element) => element.type === "commit_button"));
  const firstPrice = firstSectionWith(sections, (section) => section.elements_inside.some((element) => element.type === "price"));
  const firstSolution = firstSectionWith(sections, (section) => section.position > 1 &&
    section.elements_inside.some((element) => element.type === "product" || element.type === "mechanism"));
  const lastRecognition = [...sections].reverse().find((section) => section.stage_tags.includes("R"))?.id ?? null;
  const firstMechanism = firstSectionWith(sections, (section) => section.stage_tags.includes("M"));

  const result: SectionIntelligenceResult = {
    sections,
    material_lines: materialLines,
    page_facts: {
      hero: sections[0].id,
      first_commit: firstCommit,
      first_price: firstPrice,
      first_solution: firstSolution,
      last_recognition: lastRecognition,
      first_mechanism: firstMechanism,
      has_price: firstPrice !== null,
    },
  };
  assertValidSectionIntelligenceResult(result);
  return result;
}

const REQUIRED_SECTION_FIELDS = [
  "id", "position", "label", "stage_tags", "element_type", "elements_inside",
  "material_line_ids", "read_status", "mixed",
] as const;
const REQUIRED_MATERIAL_FIELDS = ["id", "type", "quote", "source_section_id", "position", "line_index"] as const;
const REQUIRED_FACT_FIELDS = [
  "hero", "first_commit", "first_price", "first_solution", "last_recognition", "first_mechanism", "has_price",
] as const;
const STAGE_CODES = new Set(["R", "P", "C", "Q", "M", "F", "D", "A"]);
const ELEMENT_TYPES = new Set<SectionElementType>(ELEMENT_TYPE_ORDER);
const MATERIAL_TYPES = new Set<MaterialLineType>(["pain", "cost", "step", "result"]);
const CONTAINED_TYPES = new Set<ContainedElementType>([
  ...ELEMENT_TYPE_ORDER,
  "path",
  "form_question",
  "small_count",
]);

function hasFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return fields.every((field) => Object.hasOwn(value, field));
}

export function validateSectionIntelligenceResult(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== "object" || value === null) return ["Section Intelligence result must be an object."];
  const result = value as Record<string, unknown>;
  if (!Array.isArray(result.sections)) errors.push("sections must be an array.");
  if (!Array.isArray(result.material_lines)) errors.push("material_lines must be an array.");
  if (typeof result.page_facts !== "object" || result.page_facts === null) errors.push("page_facts must be an object.");
  if (errors.length > 0) return errors;

  const sections = result.sections as unknown[];
  const materialLines = result.material_lines as unknown[];
  const facts = result.page_facts as Record<string, unknown>;
  if (!hasFields(facts, REQUIRED_FACT_FIELDS)) errors.push("page_facts is missing required fields.");
  const sectionIds = new Set<string>();
  const sectionsById = new Map<string, Record<string, unknown>>();
  const sectionPositions = new Set<number>();
  const elementIds = new Set<string>();

  sections.forEach((value, index) => {
    if (typeof value !== "object" || value === null) {
      errors.push(`sections[${index}] must be an object.`);
      return;
    }
    const section = value as Record<string, unknown>;
    if (!hasFields(section, REQUIRED_SECTION_FIELDS)) {
      errors.push(`sections[${index}] is missing required Part 1 fields.`);
      return;
    }
    if (typeof section.id !== "string" || section.id.length === 0) errors.push(`sections[${index}].id must be non-empty.`);
    else if (sectionIds.has(section.id)) errors.push(`sections[${index}].id must be unique.`);
    else {
      sectionIds.add(section.id);
      sectionsById.set(section.id, section);
    }
    if (typeof section.position !== "number" || !Number.isInteger(section.position) || section.position < 1) errors.push(`sections[${index}].position must be a positive integer.`);
    else {
      if (section.position !== index + 1) errors.push(`sections[${index}].position must match reading order.`);
      if (sectionPositions.has(section.position)) errors.push(`sections[${index}].position must be unique.`);
      sectionPositions.add(section.position);
    }
    if (typeof section.label !== "string") errors.push(`sections[${index}].label must be a string.`);
    if (!Array.isArray(section.stage_tags) || !section.stage_tags.every((tag) => typeof tag === "string" && STAGE_CODES.has(tag))) errors.push(`sections[${index}].stage_tags is invalid.`);
    if (typeof section.element_type !== "string" || !ELEMENT_TYPES.has(section.element_type as SectionElementType)) errors.push(`sections[${index}].element_type is invalid.`);
    if (!Array.isArray(section.elements_inside) || !section.elements_inside.every((element) => {
      if (typeof element !== "object" || element === null) return false;
      const item = element as Record<string, unknown>;
      if (typeof item.id !== "string" || typeof item.quote !== "string" || typeof item.type !== "string" || !CONTAINED_TYPES.has(item.type as ContainedElementType)) return false;
      if (elementIds.has(item.id)) return false;
      elementIds.add(item.id);
      return true;
    })) errors.push(`sections[${index}].elements_inside is invalid.`);
    if (!Array.isArray(section.material_line_ids) || !section.material_line_ids.every((id) => typeof id === "string")) errors.push(`sections[${index}].material_line_ids is invalid.`);
    if (section.read_status !== "read" && section.read_status !== "not read") errors.push(`sections[${index}].read_status is invalid.`);
    if (typeof section.mixed !== "boolean") errors.push(`sections[${index}].mixed must be boolean.`);
    if (Array.isArray(section.elements_inside) && typeof section.mixed === "boolean") {
      const distinctTypes = new Set(section.elements_inside.flatMap((element) => {
        if (typeof element !== "object" || element === null) return [];
        const type = (element as Record<string, unknown>).type;
        return typeof type === "string" && ELEMENT_TYPES.has(type as SectionElementType) ? [type] : [];
      }));
      if (section.mixed !== (distinctTypes.size > 1)) errors.push(`sections[${index}].mixed does not match contained element types.`);
      if (typeof section.element_type === "string" && !distinctTypes.has(section.element_type)) errors.push(`sections[${index}].element_type is not present in elements_inside.`);
    }
  });

  const materialIds = new Set<string>();
  materialLines.forEach((value, index) => {
    if (typeof value !== "object" || value === null) {
      errors.push(`material_lines[${index}] must be an object.`);
      return;
    }
    const line = value as Record<string, unknown>;
    if (!hasFields(line, REQUIRED_MATERIAL_FIELDS)) {
      errors.push(`material_lines[${index}] is missing required fields.`);
      return;
    }
    if (typeof line.id !== "string" || materialIds.has(line.id)) errors.push(`material_lines[${index}].id must be unique.`);
    else materialIds.add(line.id);
    if (typeof line.type !== "string" || !MATERIAL_TYPES.has(line.type as MaterialLineType)) errors.push(`material_lines[${index}].type is invalid.`);
    if (typeof line.quote !== "string" || line.quote.length === 0) errors.push(`material_lines[${index}].quote must be non-empty.`);
    if (typeof line.source_section_id !== "string" || !sectionIds.has(line.source_section_id)) errors.push(`material_lines[${index}] has an invalid source_section_id.`);
    if (typeof line.position !== "number" || !Number.isInteger(line.position) || line.position < 1) errors.push(`material_lines[${index}].position must be a positive integer.`);
    if (typeof line.line_index !== "number" || !Number.isInteger(line.line_index) || line.line_index < 0) errors.push(`material_lines[${index}].line_index must be a non-negative integer.`);
    if (typeof line.source_section_id === "string") {
      const source = sectionsById.get(line.source_section_id);
      if (source && typeof line.position === "number" && line.position !== source.position) errors.push(`material_lines[${index}].position does not match its source section.`);
      if (source && Array.isArray(source.material_line_ids) && !source.material_line_ids.includes(line.id)) errors.push(`material_lines[${index}] is not listed by its source section.`);
      if (typeof line.id === "string" && typeof line.type === "string" && typeof line.line_index === "number" &&
        line.id !== `${line.source_section_id}:${line.type}:${line.line_index}`) errors.push(`material_lines[${index}].id does not match the locked ID format.`);
    }
  });

  for (const sectionValue of sections) {
    if (typeof sectionValue !== "object" || sectionValue === null) continue;
    const section = sectionValue as Record<string, unknown>;
    if (Array.isArray(section.material_line_ids) && section.material_line_ids.some((id) => typeof id !== "string" || !materialIds.has(id))) {
      errors.push(`Section ${String(section.id)} references an unknown material line.`);
    }
  }

  if (typeof facts.hero !== "string" || !sectionIds.has(facts.hero)) errors.push("page_facts.hero must reference an existing section.");
  for (const fact of ["first_commit", "first_price", "first_solution", "last_recognition", "first_mechanism"] as const) {
    if (facts[fact] !== null && (typeof facts[fact] !== "string" || !sectionIds.has(facts[fact] as string))) errors.push(`page_facts.${fact} must be null or reference an existing section.`);
  }
  if (typeof facts.has_price !== "boolean") errors.push("page_facts.has_price must be boolean.");
  const firstSection = sections[0];
  if (typeof firstSection !== "object" || firstSection === null || (firstSection as Record<string, unknown>).position !== 1 ||
    (firstSection as Record<string, unknown>).id !== facts.hero) errors.push("page_facts.hero must be the section at position 1.");

  const rows = sections.filter((section): section is Record<string, unknown> => typeof section === "object" && section !== null);
  const earliest = (predicate: (section: Record<string, unknown>) => boolean): string | null => {
    const section = rows.find(predicate);
    return typeof section?.id === "string" ? section.id : null;
  };
  const latest = (predicate: (section: Record<string, unknown>) => boolean): string | null => {
    const section = [...rows].reverse().find(predicate);
    return typeof section?.id === "string" ? section.id : null;
  };
  const containsStage = (stage: string) => (section: Record<string, unknown>) =>
    Array.isArray(section.stage_tags) && section.stage_tags.includes(stage);
  const containsElement = (type: SectionElementType) => (section: Record<string, unknown>) =>
    Array.isArray(section.elements_inside) && section.elements_inside.some((element) =>
      typeof element === "object" && element !== null && (element as Record<string, unknown>).type === type,
    );
  const hasContainedElement = (type: ContainedElementType) => (section: Record<string, unknown>) =>
    Array.isArray(section.elements_inside) && section.elements_inside.some((element) =>
      typeof element === "object" && element !== null && (element as Record<string, unknown>).type === type,
    );
  const expectedFacts: Array<[keyof SectionIntelligencePageFacts, string | null]> = [
    ["first_commit", earliest(hasContainedElement("commit_button"))],
    ["first_price", earliest(hasContainedElement("price"))],
    ["first_solution", earliest((section) => typeof section.position === "number" && section.position > 1 &&
      (containsElement("product")(section) || containsElement("mechanism")(section)))],
    ["last_recognition", latest(containsStage("R"))],
    ["first_mechanism", earliest(containsStage("M"))],
  ];
  for (const [fact, expected] of expectedFacts) {
    if (facts[fact] !== expected) errors.push(`page_facts.${fact} does not match the section lookup.`);
  }
  if (typeof facts.has_price === "boolean" && facts.has_price !== (facts.first_price !== null)) errors.push("page_facts.has_price does not match first_price.");
  return errors;
}

export function assertValidSectionIntelligenceResult(value: unknown): asserts value is SectionIntelligenceResult {
  const errors = validateSectionIntelligenceResult(value);
  if (errors.length > 0) throw new Error(`Invalid Section Intelligence contract: ${errors.join(" ")}`);
}
