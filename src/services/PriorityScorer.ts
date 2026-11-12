import { PRIORITY_SCORE_FORMULA } from "../config/priority-weights.js";
import type { DecisionBreakRecord } from "../domain/diagnosis/DecisionBreak.js";
import { DECISION_SEQUENCE } from "../domain/diagnosis/DecisionSequence.js";

export interface PriorityScoreInput {
  sequenceReach: number;
  hesitationStrength: number;
  downstreamBreaks: number;
  blocksAsk: number;
}

export interface PriorityScoringContext {
  firstCommitOrPriceSection?: number;
}

function sectionNumber(position: string): number {
  const parsed = Number.parseInt(position.match(/Section (\d+)/)?.[1] ?? "", 10);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function isRootBreak(candidate: DecisionBreakRecord): boolean {
  return candidate.root_or_caused_by === "Root break";
}

function causedByReference(candidate: DecisionBreakRecord): string {
  return `Caused by ${candidate.rule_id} (${candidate.break_name})`;
}

function getFirstCommitOrPriceSection(
  candidates: DecisionBreakRecord[],
  context: PriorityScoringContext,
): number {
  if (context.firstCommitOrPriceSection !== undefined) {
    return context.firstCommitOrPriceSection;
  }

  const anchors = candidates
    .filter((candidate) => candidate.stage === "Result and price" || candidate.stage === "Ask")
    .map((candidate) => sectionNumber(candidate.position));

  return anchors.length > 0 ? Math.min(...anchors) : Number.MAX_SAFE_INTEGER;
}

export function calculatePriorityScore(input: PriorityScoreInput): number {
  const { weights, scoreBounds } = PRIORITY_SCORE_FORMULA;
  const weightedFactors =
    weights.F1 * input.sequenceReach +
    weights.F2 * input.hesitationStrength +
    weights.F3 * input.downstreamBreaks +
    weights.F4 * input.blocksAsk;
  const score = Math.round(1 + 9 * weightedFactors);

  return Math.min(scoreBounds.maximum, Math.max(scoreBounds.minimum, score));
}

export function calculatePriorityFactors(
  candidate: DecisionBreakRecord,
  candidates: DecisionBreakRecord[],
  context: PriorityScoringContext = {},
): PriorityScoreInput {
  const stageNumber = DECISION_SEQUENCE.indexOf(candidate.stage) + 1;
  const sequenceReach = (DECISION_SEQUENCE.length + 1 - stageNumber) / DECISION_SEQUENCE.length;
  const ruleWeights = PRIORITY_SCORE_FORMULA.hesitationStrength.rules as Readonly<Record<string, number>>;
  const hesitationStrength = ruleWeights[candidate.rule_id] ??
    PRIORITY_SCORE_FORMULA.hesitationStrength.default;
  const causedByCount = candidates.filter((possibleDependent) =>
    possibleDependent !== candidate && possibleDependent.root_or_caused_by === causedByReference(candidate),
  ).length;
  const downstreamBreaks = Math.min(
    PRIORITY_SCORE_FORMULA.downstreamBreaks.cap,
    causedByCount / PRIORITY_SCORE_FORMULA.downstreamBreaks.divisor,
  );
  const firstCommitOrPriceSection = getFirstCommitOrPriceSection(candidates, context);
  const blocksAsk = sectionNumber(candidate.position) <= firstCommitOrPriceSection
    ? PRIORITY_SCORE_FORMULA.blocksAsk.atOrBeforeFirstCommitOrPrice
    : PRIORITY_SCORE_FORMULA.blocksAsk.afterFirstCommitOrPrice;

  return { sequenceReach, hesitationStrength, downstreamBreaks, blocksAsk };
}

export function scorePriorityBreaks(
  candidates: DecisionBreakRecord[],
  context: PriorityScoringContext = {},
): DecisionBreakRecord[] {
  return candidates.map((candidate) => ({
    ...candidate,
    priority_score: calculatePriorityScore(calculatePriorityFactors(candidate, candidates, context)),
  }));
}

export function rankPriorityBreaks(candidates: DecisionBreakRecord[]): DecisionBreakRecord[] {
  return [...candidates].sort((a, b) => {
    const scoreDifference = (b.priority_score ?? 0) - (a.priority_score ?? 0);
    if (scoreDifference !== 0) return scoreDifference;

    const rootDifference = Number(isRootBreak(b)) - Number(isRootBreak(a));
    if (rootDifference !== 0) return rootDifference;

    return sectionNumber(a.position) - sectionNumber(b.position);
  });
}

export function scoreAndRankPriorityBreaks(
  candidates: DecisionBreakRecord[],
  context: PriorityScoringContext = {},
): DecisionBreakRecord[] {
  return rankPriorityBreaks(scorePriorityBreaks(candidates, context));
}
