import { DECISION_SEQUENCE, type DecisionStage } from "../domain/diagnosis/DecisionSequence.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";

export interface TaggedSection {
  sectionIndex: number;
  heading?: string;
  content: string;
  stage: DecisionStage;
  confidence: "high" | "medium" | "low";
}

const AUDIENCE_METRIC = /\b(followers?|views?)\b/i;
// Result context must be established independently of a bare number, amount,
// or duration. Existing numeric Proof cues alone do not establish that context.
const PROOF_RESULT_CONTEXT = /\b(client\s+(result|story|wins)|case\s+study|before\s+and\s+after|result\s+was|grew\s+from|went\s+from|increased\s+by|reached\s+\$|made\s+\$\d+)/i;
const VISITOR_COST_CONTEXT = /\b(wasting|losing|missed\s+(sales|revenue|clients|deals)|time\s+cost|monthly\s+cost|revenue\s+lost|lost\s+\$|costs?\s+(you\b|\$|\d))/i;
const QUANTIFIED_MINUTES = /\b\d+\s*minutes?\b/i;

const STAGE_PATTERNS: Record<DecisionStage, Array<{ pattern: RegExp; weight: number }>> = {
  Recognition: [
    { pattern: /you\s+(post|keep|struggle|feel|lose|sell|try|run|build)/i, weight: 4 },
    { pattern: /this\s+(is|feels)\s+(my|your|the)/i, weight: 4 },
    { pattern: /your\s+(current|present|existing|workflow|situation)/i, weight: 3 },
    { pattern: /nobody\s+buys|still\s+not\s+converting|not\s+getting|no\s+buyers/i, weight: 3 },
    { pattern: /you\s+.*\b(problem|pain|friction|issue|struggle|stuck)\b/i, weight: 2 },
  ],
  Pain: [
    { pattern: /you\s+(refresh|check|scroll|open|watch|retry|revisit)/i, weight: 4 },
    { pattern: /between\s+client\s+calls|between\s+meetings|late\s+at\s+night|every\s+day/i, weight: 3 },
    { pattern: /overthinking|procrastination|imposter|invisible|ignored|stuck|frustrated|burned\s+out/i, weight: 3 },
    { pattern: /likes|comments|views|peers|engagement|notifications/i, weight: 2 },
  ],
  Cost: [
    { pattern: /\$\d+|\d+\s*(hours?|days?|weeks?|months?)|lost\s+\$|costs?\s+(\$|\d+)/i, weight: 5 },
    { pattern: /wasting|losing|missed\s+(sales|revenue|clients|deals)|time\s+cost|monthly\s+cost/i, weight: 4 },
    { pattern: /another\s+month|another\s+week|each\s+week|every\s+month/i, weight: 3 },
    { pattern: /hours?\s+per\s+week|days?\s+per\s+month|revenue\s+lost/i, weight: 3 },
  ],
  Consequence: [
    { pattern: /gets\s+worse|keeps\s+getting\s+worse|compounds|continues|keeps\s+going|worsens|gets\s+harder/i, weight: 5 },
    { pattern: /competitors|market|customers|pipeline|reputation|habit|momentum/i, weight: 3 },
    { pattern: /deadline|seat\s+count|without\s+action|delay\s+cost|another\s+month\s+without/i, weight: 3 },
    { pattern: /if\s+you\s+do\s+nothing|doing\s+nothing|waiting\s+feels/i, weight: 3 },
  ],
  Mechanism: [
    { pattern: /how\s+it\s+works|method|system|framework|process|steps?|three-step|four-step|playbook|workflow|sequence/i, weight: 5 },
    { pattern: /\b(?:first|next|then|finally|step\s+1|step\s+2|phase\s+1|phase\s+2)\b/i, weight: 3 },
    { pattern: /works\s+by|built\s+around|we\s+map|we\s+show|inside\s+the\s+system/i, weight: 3 },
    { pattern: /result\s+through|solve\s+with|fix\s+with|guide\s+through/i, weight: 2 },
  ],
  Proof: [
    { pattern: /client\s+(result|story|wins)|case\s+study|before\s+and\s+after|after\s+\d+\s+days?|after\s+\d+\s+weeks?|\d+\s+to\s+\$\d+/i, weight: 5 },
    { pattern: /result\s+was|grew\s+from|went\s+from|increased\s+by|reached\s+\$|made\s+\$\d+/i, weight: 4 },
    { pattern: /someone\s+like\s+you|example|student|member|founder|customer/i, weight: 3 },
    { pattern: /\d+\s*%\s*(roi|revenue|growth)|\d+\s*k\b|\d+\s*\$\d+/i, weight: 3 },
  ],
  "Result and price": [
    { pattern: /price|investment|only\s+\$|from\s+\$|\$\d+\s*\/\s*month|one\s+new\s+client\s+covers|worth\s+\$|value\s+of/i, weight: 8 },
    { pattern: /one\s+client|one\s+sale|one\s+result|compared\s+with|payback|return\s+on\s+investment/i, weight: 5 },
    { pattern: /vs\s+\$|cost\s+of|price\s+is|program\s+is\s+\$/i, weight: 6 },
  ],
  Ask: [
    { pattern: /book\s+(a\s+)?(call|consult|strategy|demo)|book\s+now|get\s+started|join\s+now|apply\s+now|buy\s+now|start\s+today|claim\s+your|reserve\s+your/i, weight: 5 },
    { pattern: /cta|commit|button|next\s+step|schedule|checkout|pay|signup|sign\s+up|start\s+your/i, weight: 4 },
    { pattern: /enroll|register|checkout|get\s+the\s+offer|choose\s+your/i, weight: 4 },
  ],
};

function scoreStage(text: string, stage: DecisionStage, costSource = text): number {
  const resourceContext = stage === "Cost" || stage === "Proof"
    ? visitorResourceCostContext(stage === "Cost" ? costSource : text) : undefined;
  const lower = (stage === "Cost" ? resourceContext!.scoringText : text).toLowerCase();
  const audienceResult = /\d/.test(lower) && AUDIENCE_METRIC.test(lower);
  const measuredResult = resourceContext?.hasMeasuredOutcome || audienceResult || (/\d/.test(lower) && PROOF_RESULT_CONTEXT.test(lower));
  // A result's amount or elapsed time is not the cost of staying the same.
  // Keep loss/waste evidence in mixed sections eligible for the existing score.
  if (stage === "Cost" && measuredResult && !VISITOR_COST_CONTEXT.test(lower) &&
      !resourceContext?.hasVisitorResourceCost && !resourceContext?.hasVisitorLossCost) return 0;
  // Scoring ranks qualifying Cost; currency, duration and lexical matches cannot
  // establish eligibility independently of the validated visitor-Cost evidence.
  if (stage === "Cost" && !resourceContext?.hasVisitorResourceCost && !resourceContext?.hasVisitorLossCost) return 0;
  const matches = STAGE_PATTERNS[stage];
  // Recognize isolated audience-result lines too, so their durations cannot
  // fall back to Recognition and become a Cost boundary in later checks.
  const resultScore = stage === "Proof" && (audienceResult || resourceContext?.hasMeasuredOutcome) ? 3 : 0;
  // Minutes share the existing quantitative Cost weight only after Cost
  // context is established. Call durations and other timing stay unchanged.
  const minutesCost = stage === "Cost" && QUANTIFIED_MINUTES.test(lower) &&
    (resourceContext?.hasVisitorResourceCost || resourceContext?.hasVisitorLossCost || VISITOR_COST_CONTEXT.test(lower));
  return matches.reduce((total, item, index) =>
    total + (item.pattern.test(lower) || (minutesCost && index === 0) ? item.weight : 0), resultScore);
}

export function classifySection(content: string, heading?: string): DecisionStage {
  const combined = `${heading ?? ""} ${content}`.trim();
  if (!combined) {
    return DECISION_SEQUENCE[0];
  }

  const costSource = heading ? `${heading}\n${content}` : content;
  const scores = DECISION_SEQUENCE.map((stage) => ({ stage, score: scoreStage(combined, stage, costSource) }));
  const winning = scores.reduce((current, candidate) =>
    candidate.score > current.score ? candidate : current,
  );

  return winning.stage;
}

export function tagPageDocument(pageDocument: PageDocument): TaggedSection[] {
  return pageDocument.sections.map((section) => {
    const stage = classifySection(section.content, section.heading);
    const costSource = section.heading ? `${section.heading}\n${section.content}` : section.content;
    const score = scoreStage(`${section.heading ?? ""} ${section.content}`.trim(), stage, costSource);
    let confidence: TaggedSection["confidence"] = "medium";

    if (score >= 6) {
      confidence = "high";
    } else if (score <= 2) {
      confidence = "low";
    }

    return {
      sectionIndex: section.index,
      heading: section.heading,
      content: section.content,
      stage,
      confidence,
    };
  });
}
