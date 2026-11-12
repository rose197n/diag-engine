import { DECISION_SEQUENCE, type DecisionStage } from "../domain/diagnosis/DecisionSequence.js";
import type { PageDocument } from "../domain/page/PageDocument.js";

export interface TaggedSection {
  sectionIndex: number;
  heading?: string;
  content: string;
  stage: DecisionStage;
  confidence: "high" | "medium" | "low";
}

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
    { pattern: /first|next|then|finally|step\s+1|step\s+2|phase\s+1|phase\s+2/i, weight: 3 },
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

function scoreStage(text: string, stage: DecisionStage): number {
  const lower = text.toLowerCase();
  const matches = STAGE_PATTERNS[stage];
  return matches.reduce((total, item) => total + (item.pattern.test(lower) ? item.weight : 0), 0);
}

export function classifySection(content: string, heading?: string): DecisionStage {
  const combined = `${heading ?? ""} ${content}`.trim();
  if (!combined) {
    return DECISION_SEQUENCE[0];
  }

  const scores = DECISION_SEQUENCE.map((stage) => ({ stage, score: scoreStage(combined, stage) }));
  const winning = scores.reduce((current, candidate) =>
    candidate.score > current.score ? candidate : current,
  );

  return winning.stage;
}

export function tagPageDocument(pageDocument: PageDocument): TaggedSection[] {
  return pageDocument.sections.map((section) => {
    const stage = classifySection(section.content, section.heading);
    const score = scoreStage(`${section.heading ?? ""} ${section.content}`.trim(), stage);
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
