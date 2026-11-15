import { RULE_REGISTRY, type RuleId } from "../config/rule-list.js";
import type { CandidateBreak } from "../domain/diagnosis/CandidateBreak.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { RecommendedSequenceStatus } from "../contracts/RecommendedSequenceOutput.js";
import type { ContainedElementType, SectionIntelligenceResult } from "./SectionIntelligence.js";
import type { TaggedSection } from "./SectionTagger.js";
import type { SequenceOperation, TransformationState } from "../domain/diagnosis/SequenceOperation.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";

export type VerifiedRuleOutcome = "resolved" | "still_present" | "newly_introduced";

export interface VerifiedRuleFinding {
  rule_id: RuleId;
  outcome: VerifiedRuleOutcome;
}

export interface VerificationResult {
  status: RecommendedSequenceStatus;
  rechecked: RuleId[];
  findings: VerifiedRuleFinding[];
  review_reasons: string[];
}

export interface VerificationInput {
  original_page: PageDocument;
  original_tagged_sections: TaggedSection[];
  section_intelligence: SectionIntelligenceResult;
  original_breaks: CandidateBreak[];
  final_state: TransformationState;
  operations: SequenceOperation[];
  prior_status?: RecommendedSequenceStatus;
  review_reasons?: string[];
}

const STAGE_BY_CODE = {
  R: "Recognition",
  P: "Pain",
  C: "Cost",
  Q: "Consequence",
  M: "Mechanism",
  F: "Proof",
  D: "Result and price",
  A: "Ask",
} as const;

const STAGE_BY_ELEMENT: Partial<Record<ContainedElementType, TaggedSection["stage"]>> = {
  hero: "Recognition",
  outcome: "Recognition",
  positioning: "Recognition",
  product: "Mechanism",
  mechanism: "Mechanism",
  proof: "Proof",
  price: "Result and price",
  commit_button: "Ask",
  form: "Ask",
};

export function resolveRecommendedSequenceStatus(statuses: RecommendedSequenceStatus[]): RecommendedSequenceStatus {
  if (statuses.includes("needs_review")) return "needs_review";
  if (statuses.includes("no_change")) return "no_change";
  return "ok";
}

function verifiedRuleIds(): RuleId[] {
  return (Object.keys(RULE_REGISTRY) as RuleId[]).filter((ruleId) => RULE_REGISTRY[ruleId].verified);
}

function removeExact(text: string, exact: string): string {
  if (!exact) return text;
  const index = text.indexOf(exact);
  return index < 0 ? text : `${text.slice(0, index)}${text.slice(index + exact.length)}`.trim();
}

function buildFinalRuleCheckPage(input: VerificationInput): {
  page: PageDocument;
  tagged: TaggedSection[];
  structuralRecognitionSections: ReadonlySet<number>;
} {
  const insertedRecognitionIds = new Set(input.operations.flatMap((operation) =>
    operation.op === "INSERT" && operation.block.stage_tags.includes("R") ? [operation.block.id] : [],
  ));
  const sourceTagById = new Map(input.section_intelligence.sections.map((section, index) => [
    section.id,
    input.original_tagged_sections[index],
  ]));
  const sourceContent = new Map([...sourceTagById].map(([sectionId, tagged]) => [sectionId, tagged?.content ?? ""]));
  const materialById = new Map(input.section_intelligence.material_lines.map((line) => [line.id, line]));
  const elementById = new Map(input.final_state.elements.map((element) => [element.id, element]));

  for (const echo of input.final_state.nodes.filter((node) => node.echo_source)) {
    for (const sourceId of echo.source_section_ids) {
      let content = sourceContent.get(sourceId) ?? "";
      for (const elementId of echo.source_element_ids) {
        const element = elementById.get(elementId);
        if (element) content = removeExact(content, element.quote);
      }
      for (const lineId of echo.source_material_line_ids) {
        const line = materialById.get(lineId);
        if (line) content = removeExact(content, line.quote);
      }
      sourceContent.set(sourceId, content);
    }
  }

  for (const disposition of input.final_state.element_dispositions) {
    if (disposition.action === "demoted_to_link") continue;
    const element = elementById.get(disposition.element_id);
    if (!element) continue;
    sourceContent.set(disposition.source_section_id,
      removeExact(sourceContent.get(disposition.source_section_id) ?? "", element.quote));
  }

  const entries = input.final_state.nodes.flatMap((node) => {
    if (node.needs_input && !insertedRecognitionIds.has(node.id)) return [];
    const sourceId = node.kind === "section" ? node.id : node.source_section_ids[0];
    const sourceTag = sourceId ? sourceTagById.get(sourceId) : undefined;
    let content = "";
    if (node.kind === "section") content = sourceContent.get(node.id) ?? sourceTag?.content ?? "";
    else if (node.kind === "split_part") {
      const elementQuotes = node.elements_inside.map((element) => element.quote);
      const materialQuotes = node.source_material_line_ids.flatMap((id) => {
        const line = materialById.get(id);
        return line ? [line.quote] : [];
      });
      content = [...elementQuotes, ...materialQuotes].join(" ");
    } else {
      const elementQuotes = node.source_element_ids.flatMap((id) => {
        const element = elementById.get(id);
        return element ? [element.quote] : [];
      });
      const materialQuotes = node.source_material_line_ids.flatMap((id) => {
        const line = materialById.get(id);
        return line ? [line.quote] : [];
      });
      content = node.quote ?? [...elementQuotes, ...materialQuotes].join(" ");
    }

    // Supplied stages are not primary classifications. Preserve the canonical
    // source stage for original sections whose content survives unchanged.
    const stage = node.kind === "section" && sourceTag && content === sourceTag.content
      ? sourceTag.stage
      : node.stage_tags[0]
      ? STAGE_BY_CODE[node.stage_tags[0]]
      : sourceTag?.stage;
    if (!stage) return [];
    return [{
      node,
      tagged: {
        sectionIndex: 0,
        ...(node.kind === "section" && sourceTag?.heading ? { heading: sourceTag.heading } : {}),
        content,
        stage,
        confidence: sourceTag?.confidence ?? "medium" as const,
      } satisfies TaggedSection,
    }];
  });

  for (const disposition of input.final_state.element_dispositions) {
    if (disposition.action === "demoted_to_link") continue;
    const element = elementById.get(disposition.element_id);
    const sourceTag = sourceTagById.get(disposition.source_section_id);
    const stage = element ? STAGE_BY_ELEMENT[element.type] ?? sourceTag?.stage : sourceTag?.stage;
    const anchorIndex = entries.findIndex(({ node }) =>
      node.id === disposition.destination.section_id || node.source_section_ids.includes(disposition.destination.section_id),
    );
    if (!element || !stage || anchorIndex < 0) continue;
    entries.splice(anchorIndex + 1, 0, {
      node: input.final_state.nodes[0],
      tagged: { sectionIndex: 0, content: element.quote, stage, confidence: sourceTag?.confidence ?? "medium" },
    });
  }

  const tagged = entries.map(({ tagged: section }, index) => ({ ...section, sectionIndex: index + 1 }));
  const pageSections = tagged.map((section) => ({
    index: section.sectionIndex,
    ...(section.heading ? { heading: section.heading } : {}),
    content: section.content,
  }));
  const text = pageSections.map((section) => section.content).filter(Boolean).join(" ");
  const structuralRecognitionSections = new Set(entries.flatMap(({ node }, index) =>
    node.kind === "block" && node.stage_tags.includes("R") && insertedRecognitionIds.has(node.id) ? [index + 1] : [],
  ));
  return {
    structuralRecognitionSections,
    page: {
      ...input.original_page,
      text,
      sections: pageSections,
      wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
    },
    tagged,
  };
}

export function verifyRecommendedSequence(input: VerificationInput): VerificationResult {
  const rechecked = verifiedRuleIds();
  const finalPage = buildFinalRuleCheckPage(input);
  const remaining = findDecisionBreakCandidates(finalPage.page, finalPage.tagged, rechecked, finalPage.structuralRecognitionSections);
  const remainingByRule = new Set(remaining.map((candidate) => candidate.rule_id));
  const originalByRule = new Set(input.original_breaks
    .filter((candidate) => candidate.status === "confirmed" && RULE_REGISTRY[candidate.rule_id].verified)
    .map((candidate) => candidate.rule_id));

  const findings: VerifiedRuleFinding[] = [];
  for (const ruleId of rechecked) {
    const wasPresent = originalByRule.has(ruleId);
    const isPresent = remainingByRule.has(ruleId);
    if (isPresent) findings.push({ rule_id: ruleId, outcome: wasPresent ? "still_present" : "newly_introduced" });
    else if (wasPresent) findings.push({ rule_id: ruleId, outcome: "resolved" });
  }

  const reviewReasons = [...(input.review_reasons ?? []), ...input.final_state.issues];
  for (const finding of findings) {
    if (finding.outcome !== "resolved") reviewReasons.push(`Verified rule ${finding.rule_id} is ${finding.outcome.replaceAll("_", " ")}.`);
  }
  const statuses: RecommendedSequenceStatus[] = [
    input.prior_status ?? (input.operations.length > 0 ? "ok" : "no_change"),
  ];
  if (reviewReasons.length > 0) statuses.push("needs_review");
  return {
    status: resolveRecommendedSequenceStatus(statuses),
    rechecked,
    findings,
    review_reasons: reviewReasons,
  };
}
