import type { RuleId } from "../../config/rule-list.js";
import type { StageCode } from "../../config/recommended-sequence.js";
import type { ContainedElement, IntelligenceSection, MaterialLine, SectionElementType } from "../../services/SectionIntelligence.js";

export type AnchorName =
  | "HERO"
  | "LAST_R"
  | "FIRST_SOLUTION"
  | "FIRST_PRICE"
  | "FIRST_COMMIT"
  | "MECH"
  | "C_BLOCK"
  | "Q_BLOCK"
  | "ASK_GATE"
  | "SUBMIT";
export type OperationStatus = "ready" | "needs_input";
export type OperationKind = "KEEP" | "MOVE" | "INSERT" | "EXTRACT" | "SPLIT" | "DEMOTE" | "ATTACH" | "DEFER" | "BRIEF" | "COLLECT";

export interface SequenceAnchor {
  name?: AnchorName;
  section_id: string;
  element_id?: string;
  material_line_id?: string;
}

export interface OperationReasonData {
  required_stages: StageCode[];
  missing_stages: StageCode[];
  note_key: string;
}

export interface OperationBase<K extends OperationKind> {
  operation_id: string;
  op: K;
  rule_ids: RuleId[];
  source_section_ids: string[];
  source_element_ids: string[];
  source_material_line_ids: string[];
  required_stages: StageCode[];
  reason_data: OperationReasonData;
  status: OperationStatus;
}

export interface SequenceBlockSpec {
  id: string;
  label_key: string;
  stage_tags: StageCode[];
  source: { kind: "needs_input" } | { kind: "material_lines"; ids: string[] } | { kind: "elements"; ids: string[] };
}

export interface KeepOperation extends OperationBase<"KEEP"> {
  section_id: string;
}

export interface MoveOperation extends OperationBase<"MOVE"> {
  section_id: string;
  element_id?: string;
  placement: "before" | "after";
  anchor: SequenceAnchor;
}

export interface InsertOperation extends OperationBase<"INSERT"> {
  block: SequenceBlockSpec;
  placement: "before" | "after";
  anchor: SequenceAnchor;
}

export interface ExtractOperation extends OperationBase<"EXTRACT"> {
  source_type: "material_line" | "element";
  material_line_id?: string;
  source_element_id?: string;
  from_section_id: string;
  block: SequenceBlockSpec;
  placement: "before" | "after";
  anchor: SequenceAnchor;
}

export interface SplitOperation extends OperationBase<"SPLIT"> {
  source_section_id: string;
  parts: Array<{
    part_id: string;
    label_key: string;
    element_ids: string[];
    material_line_ids: string[];
    element_type: SectionElementType;
    stage_tags: StageCode[];
  }>;
}

export interface DemoteOperation extends OperationBase<"DEMOTE"> {
  source_section_id: string;
  commit_button_id: string;
  anchor: SequenceAnchor;
}

export interface AttachOperation extends OperationBase<"ATTACH"> {
  block: SequenceBlockSpec;
  side: "before" | "after" | "next_to";
  anchor: SequenceAnchor;
}

export interface DeferOperation extends OperationBase<"DEFER"> {
  source_section_id: string;
  element_id: string;
  submit_anchor: SequenceAnchor;
}

export interface BriefOperation extends OperationBase<"BRIEF"> {
  section_id: string;
  note_key: string;
}

export interface CollectOperation extends OperationBase<"COLLECT"> {
  item_id: string;
  item_key: string;
}

export type SequenceOperation =
  | KeepOperation
  | MoveOperation
  | InsertOperation
  | ExtractOperation
  | SplitOperation
  | DemoteOperation
  | AttachOperation
  | DeferOperation
  | BriefOperation
  | CollectOperation;

export interface SequenceNode {
  id: string;
  kind: "section" | "block" | "split_part";
  label_key: string;
  source_section_ids: string[];
  source_element_ids: string[];
  source_material_line_ids: string[];
  stage_tags: StageCode[];
  element_type: SectionElementType[];
  elements_inside: ContainedElement[];
  needs_input: boolean;
  echo_source: boolean;
  attached_to?: SequenceAnchor;
  quote?: string;
}

export interface ElementDisposition {
  element_id: string;
  source_section_id: string;
  action: "moved" | "demoted_to_link" | "deferred";
  destination: SequenceAnchor;
}

export interface StructuredBrief {
  rule_id: RuleId;
  section_id: string;
  note_key: string;
}

export interface CollectRecord {
  item_id: string;
  rule_id: RuleId;
  item_key: string;
  operation_id: string;
}

export interface TransformationState {
  nodes: SequenceNode[];
  elements: ContainedElement[];
  element_dispositions: ElementDisposition[];
  briefs: StructuredBrief[];
  collect: CollectRecord[];
  issues: string[];
}

export function createTransformationState(sections: IntelligenceSection[]): TransformationState {
  return {
    nodes: sections.map((section) => ({
      id: section.id,
      kind: "section",
      label_key: `section:${section.id}`,
      source_section_ids: [section.id],
      source_element_ids: section.elements_inside.map((element) => element.id),
      source_material_line_ids: [...section.material_line_ids],
      stage_tags: [...section.stage_tags],
      element_type: [section.element_type],
      elements_inside: section.elements_inside.map((element) => ({ ...element })),
      needs_input: false,
      echo_source: false,
    })),
    elements: sections.flatMap((section) => section.elements_inside.map((element) => ({ ...element }))),
    element_dispositions: [],
    briefs: [],
    collect: [],
    issues: [],
  };
}

export function materialLineById(lines: MaterialLine[], id: string): MaterialLine | undefined {
  return lines.find((line) => line.id === id);
}
