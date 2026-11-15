import type { DecisionBreakRecord, DecisionStage } from "../domain/diagnosis/DecisionBreak.js";
import { RULE_IDS, RULE_REGISTRY, type RuleId } from "../config/rule-list.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import type { TaggedSection } from "./SectionTagger.js";
import { recognitionEvidenceOffset } from "./RecognitionEvidence.js";
import { rule3ASolutionSectionIndexes } from "./Rule3ASolutionEvidence.js";
import { visitorResourceCostContext } from "./VisitorResourceCost.js";

const ROOT_PLACEHOLDER = "Pending root resolution (deferred)";
const FIX_PLACEHOLDER = "Sequence fix deferred to later phase.";

interface RuleCheck {
  ruleId: RuleId;
  stage: DecisionStage;
  test: (sections: TaggedSection[]) => TaggedSection | null;
}

function sectionPosition(section: TaggedSection): string {
  return `Section ${section.sectionIndex} (${section.stage})`;
}

function findFirstSection(sections: TaggedSection[], stage: DecisionStage | DecisionStage[]): TaggedSection | null {
  const stages = Array.isArray(stage) ? stage : [stage];
  const matching = sections.find((section) => stages.includes(section.stage));
  return matching ?? null;
}

function findFirstIndex(sections: TaggedSection[], stage: DecisionStage | DecisionStage[]): number {
  const stages = Array.isArray(stage) ? stage : [stage];
  return sections.findIndex((section) => stages.includes(section.stage));
}

function findFirstMatchingSection(sections: TaggedSection[], predicate: (section: TaggedSection) => boolean): TaggedSection | null {
  return sections.find(predicate) ?? null;
}

function findFirstMatchingIndex(sections: TaggedSection[], predicate: (section: TaggedSection) => boolean): number {
  return sections.findIndex(predicate);
}

function hasPronounFocus(text: string): boolean {
  return /\b(you|your)\b/i.test(text);
}

function hasProblemCue(text: string): boolean {
  return /\b(problem|pain|struggle|stuck|lose|losing|missed|invisible|ignored|frustrat\w*|overwhelm\w*|overthinking|procrastination|imposter syndrome|deal|competitor|workflow|current state)\b/i.test(text);
}

function hasCostCue(text: string): boolean {
  return COST_CUE.test(text);
}

const COST_CUE = /\$\s?\d|\b\d+\s*(hours?|days?|weeks?|months?)\b|\b(wasting|losing|missed (sales|revenue|clients|deals)|another month|another week|costs? you|losing deals)\b/i;
const POSITIONING_CUE = /\b(founder story|my story|our story|about the founder|differentiat\w*|different from|unlike|instead of|rather than|compared with|compared to|versus|vs\.?|positioning|alternatives?|why we|why i started)\b/i;
const COMMIT_CUE = /\b(book|schedule|apply|buy|purchase|start|join|enroll|register|checkout|reserve|claim|sign\s*up|submit|log\s*in|login|create (?:an? )?account|get started)\b/i;

function hasCurrentRule3ALossCost(text: string): boolean {
  // Validate loss in its own clause: historical proof must neither supply
  // current Cost nor erase a separate, explicitly visitor-controlled loss.
  const clauses = text.split(/[.!?;]+|(?:,\s*)?\b(?:and|but|while|whereas)\s+(?=(?:you|your)\b)|[\r\n]+(?=\s*(?:you|your)\b)/i);
  return clauses.some((clause) => {
    const evidence = visitorResourceCostContext(clause);
    if (!evidence.hasVisitorLossCost) return false;
    const lossText = evidence.scoringText;
    const predicate = lossText.match(/\b(?:wast(?:e|es|ed|ing)|los(?:e|es|ing|t)|miss(?:es|ed|ing)?)\b/i)?.[0];
    if (!predicate || /^(?:wasted|lost|missed)$/i.test(predicate)) return false;
    // The shared classifier's loss flag does not establish tense. Past-time
    // references and past auxiliary chains cannot establish current loss here.
    if (/\b(?:previously|formerly|historically|earlier|in\s+the\s+past|back\s+then|used\s+to|(?:last|previous|past)\s+(?:night|day|week|month|quarter|year|decade)s?(?!['’])|(?:minutes?|hours?|days?|weeks?|months?|years?)\s+ago)\b/i.test(lossText)) return false;
    return !/\b(?:was|were|had)\s+(?:\p{L}+\s+){0,3}(?:wasting|losing|missing)\b/iu.test(lossText);
  });
}

interface ReadingLine {
  section: TaggedSection;
  quote: string;
  order: number;
}

interface ReadingMatch extends ReadingLine {
  at: number;
}

function readingLines(sections: TaggedSection[], structuralRecognitionSections: ReadonlySet<number>): ReadingLine[] {
  const lines: ReadingLine[] = [];
  let order = 0;
  for (const section of sections) {
    // Verification supplies these positions only for R blocks created by an
    // INSERT operation. Their structural stage does not require invented copy.
    if (structuralRecognitionSections.has(section.sectionIndex)) lines.push({ section, quote: "", order });
    for (const match of section.content.matchAll(/[^.!?;\n]+[.!?;]?/g)) {
      const leadingSpace = match[0].length - match[0].trimStart().length;
      const quote = match[0].trim();
      if (quote) lines.push({ section, quote, order: order + match.index + leadingSpace });
    }
    order += section.content.length + 1;
  }
  return lines;
}

function firstReadingMatch(lines: ReadingLine[], offset: (line: ReadingLine) => number): ReadingMatch | null {
  for (const line of lines) {
    const index = offset(line);
    if (index >= 0) return { ...line, at: line.order + index };
  }
  return null;
}

function recognitionOffset(line: ReadingLine): number {
  return recognitionEvidenceOffset(line.quote);
}

function positioningEvidenceOffset(line: ReadingLine): number {
  const text = line.quote;
  const narrative = /\b(started|built|founded|created|began|left|learned|realized|explains?|describes?)\b/i;
  const claim = /\b(is|are|do|does|use|uses|provide[sd]?|offer[sd]?|deliver[sd]?|maps?|built|builds?|works?|helps?|grew|achieved|replaces?|focus(?:es)?|differentiat\w*)\b/i;
  const offer = /\b(product|program|course|curriculum|services?|system|framework|platform|method|approach|offer|process|tool|masterclass|coaching)\b/i;
  const alternative = /\b(alternatives?|options?|competitors?|agencies|workshops?|templates?|spreadsheets?|manual work|motivational shortcuts|(?:other|traditional|generic|conventional)\s+\w+)\b/i;
  const sellerClaim = /\b(?:we|I)\s+(?:map|provide|offer|deliver|build|help|replace|solve)\b/i;
  const resultContext = /\b(founder|client|customer|result)\b/i;
  const positioningContext = /\b(?:our|my)\s+positioning\b.{0,80}\b(?:different from|unlike|compared with|compared to|focus(?:es)? on|built around|as)\b/i;

  // A cue must describe a story or an asserted difference between offers.
  // Names such as "Versus Gravity", comparison labels, and procedural choices
  // do not supply that evidence simply by containing a cue word.
  for (const match of text.matchAll(new RegExp(POSITIONING_CUE.source, "gi"))) {
    const cue = match[0];
    const after = text.slice(match.index + cue.length);
    if (/story|about the founder|why (?:we|i started)/i.test(cue)) {
      if (narrative.test(text)) return match.index;
    } else if (/differentiat|positioning/i.test(cue)) {
      // The topic word cannot also certify an offer. Require a described
      // positioning relationship, or differentiation of a concrete offer.
      if (claim.test(text) && (positioningContext.test(text) || (/differentiat/i.test(cue) && offer.test(text)))) return match.index;
    } else if (alternative.test(after) && (
      (claim.test(text) && (offer.test(text) || sellerClaim.test(text) || resultContext.test(text))) || recognitionOffset(line) >= 0
    )) {
      return match.index;
    }
  }
  return -1;
}

function commitOffset(line: ReadingLine): number {
  if (/\b(nav|navigation|menu|footer|secondary link)\b/i.test(line.quote)) return -1;
  const match = COMMIT_CUE.exec(line.quote);
  if (!match) return -1;
  const before = line.quote.slice(0, match.index);
  return line.section.stage === "Ask" || !before.trim() || /[,:—]\s*$/.test(before) ? match.index : -1;
}

function evidenceSection(match: ReadingMatch): TaggedSection {
  return { ...match.section, content: match.quote };
}

function hasTimeFrame(text: string): boolean {
  return /\b(in|within|over|after|for)\s+\d+\s*(days?|weeks?|months?|years?)\b|\b(first|last)\s+\d+\s*(days?|weeks?|months?|years?)\b/i.test(text);
}

function hasResultTranslation(text: string): boolean {
  return /(worth\s+[$€£]|one\s+(client|sale|result).{0,40}(?:worth|value|covers?|price)|return\s+on\s+investment|\broi\b|value\s+of|payback|covers?\s+the\s+price|(?:comments?|posts?|leads?|sales?)\s+per\s+(?:credit|token))/i.test(text);
}

function hasNumberAndUnit(text: string): boolean {
  return /[$€£]\s?\d[\d,.]*(?:k|m)?\b|\b\d[\d,.]*\s*(%|percent|dollars?|euros?|pounds?|leads?|sales?|clients?|customers?|followers?|members?|students?|users?|subscribers?|downloads?|signups?|bookings?|calls?|revenue|views?|posts?|comments?)\b/i.test(text);
}

function containsActionOrMoment(text: string): boolean {
  return /\b(refresh|check|scroll|open|watch|retry|revisit|post|send|call|try|miss|lose|wait|work|build|sell|buy|skip|avoid|wake|sit|click|ask|compare|struggle|feel|keep|spend|pay|watching|scrolling|paying)\b/i.test(text);
}

function hasMetric(text: string, metric: RegExp): boolean {
  return metric.test(text);
}

function hasFeatureStack(text: string): boolean {
  const featureMatches = text.match(/\b(templates?|dashboards?|integrations?|analytics|automations?|workflows?|modules?|reports?|tools?|features?|trackers?|libraries|playbooks?)\b/gi) ?? [];
  const listItems = text.match(/(?:^|[\n;])\s*(?:[-*•]|\d+[.)])\s+/g) ?? [];
  return featureMatches.length >= 4 || listItems.length >= 4;
}

function hasFeatureResultMapping(text: string): boolean {
  return text.split(/[;\n]+/).some((clause) =>
    /\b(templates?|dashboards?|integrations?|analytics|automations?|workflows?|modules?|reports?|tools?|trackers?|libraries|playbooks?)\b/i.test(clause) &&
    /\b(helps?|lets?|allows?|shows?|tracks?|automates?|generates?|delivers?|gives?|reduces?|increases?|improves?|saves?|creates?|produces?|enables?|connects?)\b.{0,90}\b(ready-to-send|qualified|booked|conversion|result|revenue|lead|sale|client|time|workflow|follow-up|response|customer|content|published|campaign)\b/i.test(clause),
  );
}

function hasAfterClickDetails(text: string): boolean {
  return /\b(within\s+\d+\s*(hours?|days?|weeks?)|reply\s+within|you(?:'|’)ll receive|you will receive|confirmation|we(?:'|’)ll (?:reply|contact|send|email)|first call (?:lasts?|is)\s+\d+\s*minutes?\s*(?:and\s+)?(?:is\s+)?free|after you (?:submit|book|click|apply)|after clicking|next step.{0,50}\b(call|intake|form|email|confirmation)\b|(?:fee|cost|price)\s*(?:is|of)?\s*[$€£]\s?\d+|(?:term|commitment|agreement)\s+(?:is\s+)?\d+\s*(months?|years?)|next,?\s+we|calendar invite|redirect(?:ed)? to)\b/i.test(text);
}

function hasCommitmentGate(text: string): boolean {
  const withoutReference = text.replace(/\b(before|without|after)\s+(?:you\s+)?(?:sign\s*up|signup|log\s*in|login)\b/gi, "");
  return /\b(log\s*in|login|sign\s*up|create (?:an? )?account|register|enter your email|email required|credit card required|payment required|pay\s+(?:[$€£]\s?\d+\s+)?(?:now|to (?:continue|access|unlock|see))|purchase to (?:continue|access|unlock)|subscribe to (?:continue|access|unlock))\b/i.test(withoutReference);
}

function isCommitAsk(section: TaggedSection): boolean {
  return section.stage === "Ask" &&
    !/\b(nav|navigation|menu|footer)\b/i.test(section.content) &&
    /\b(book|schedule|apply|buy|purchase|start|join|enroll|register|checkout|reserve|claim|sign\s*up|submit|log\s*in|login|create (?:an? )?account)\b/i.test(section.content);
}

function isVisitorConsequence(section: TaggedSection): boolean {
  const visitorWorldConsequence = /\b(compounds?|keeps? getting worse|gets? worse|continues?|worsens?|if you do nothing|another month without|competitors? (?:keep|continue|will)|pipeline (?:shrinks?|dries|gets worse))\b/i.test(section.content);
  if (visitorWorldConsequence) return true;
  const sellerUrgency = /\b(discount|sale ends?|limited time|only \d+ seats?|\d+ seats? left|seat count|deadline to buy)\b/i.test(section.content);
  return section.stage === "Consequence" && !sellerUrgency;
}

function hasValueBeenDelivered(section: TaggedSection): boolean {
  return /\b(real sample|sample output|preview shows?|sample (?:result|report|analysis)|here(?:'s| is) (?:your|a) (?:result|analysis|recommendation)|your (?:result|analysis|recommendation) (?:shows?|reveals?|is displayed)|analysis reveals?|recommendations? (?:for|based on)|you can see (?:your|the) (?:result|analysis|recommendation)|you receive (?:a|your|the) (?:result|analysis|recommendation)|generated (?:a|your|the) (?:sample|result|report))\b/i.test(section.content);
}

function audienceIdentities(text: string): string[] {
  const identities = [
    "agency owner", "business owner", "ecommerce seller", "fitness coach", "real estate agent",
    "coach", "founder", "creator", "student", "consultant", "freelancer", "marketer", "developer", "designer", "therapist",
  ];
  const lower = text.toLowerCase();
  return identities.filter((identity) => lower.includes(identity));
}

function makeRule(ruleId: RuleId, stage: DecisionStage, test: RuleCheck["test"]): RuleCheck {
  return { ruleId, stage, test };
}

export function findDecisionBreakCandidates(
  pageDocument: PageDocument,
  taggedSections: TaggedSection[] = [],
  ruleIds?: readonly RuleId[],
  structuralRecognitionSections: ReadonlySet<number> = new Set(),
): DecisionBreakRecord[] {
  if (pageDocument.coverage === "not_read" || !pageDocument.text.trim()) {
    return [];
  }

  const sections = taggedSections.length > 0 ? taggedSections : [];
  if (sections.length === 0) {
    return [];
  }

  const lines = readingLines(sections, structuralRecognitionSections);
  const recognitionForCheck = (line: ReadingLine) =>
    structuralRecognitionSections.has(line.section.sectionIndex) ? 0 : recognitionOffset(line);
  const recognition = firstReadingMatch(lines, recognitionForCheck);
  const cost = firstReadingMatch(lines, (line) => {
    const index = line.quote.search(COST_CUE);
    if (index >= 0) return index;
    // Preserve qualitative Cost tags, but do not let the primary tag put a
    // later explicit cost line ahead of other material in a mixed section.
    return line.section.stage === "Cost" && !hasCostCue(line.section.content) ? 0 : -1;
  });
  const firstCommit = firstReadingMatch(lines, commitOffset);

  const rules: RuleCheck[] = [
    makeRule("1A", "Recognition", () => {
      const positioning = firstReadingMatch(lines, positioningEvidenceOffset);
      return positioning && (!recognition || positioning.at < recognition.at) ? evidenceSection(positioning) : null;
    }),
    makeRule("1B", "Recognition", (input) => {
      const recognition = input.filter((section) => section.stage === "Recognition");
      return recognition.length > 0 && input.some((section) => ["Pain", "Cost", "Consequence"].includes(section.stage)) &&
        !recognition.some((section) => hasPronounFocus(section.content)) ? recognition[0] : null;
    }),
    makeRule("1C", "Recognition", () => {
      if (!recognition) return null;
      const positioning = firstReadingMatch(lines, (line) => {
        const start = Math.max(0, recognition.at - line.order + 1);
        const match = line.quote.slice(start).search(POSITIONING_CUE);
        const index = match < 0 ? -1 : start + match;
        const at = line.order + index;
        return index >= 0 && at > recognition.at && (!cost || at < cost.at) ? index : -1;
      });
      return positioning ? evidenceSection(positioning) : null;
    }),
    makeRule("2A", "Pain", (input) => {
      const problemSections = input.filter((section) => ["Recognition", "Pain"].includes(section.stage) && hasProblemCue(section.content));
      if (problemSections.length === 0 || problemSections.some((section) => containsActionOrMoment(section.content))) return null;
      return problemSections[0];
    }),
    makeRule("3A", "Cost", (input) => {
      const solutionSections = rule3ASolutionSectionIndexes(input);
      const solutionIndex = input.findIndex((section, index) => index > 0 &&
        solutionSections.has(index));
      if (solutionIndex === -1) return null;
      const recognitionSections = new Set(lines.filter((line) => recognitionForCheck(line) >= 0)
        .map((line) => line.section.sectionIndex));
      // Only problem evidence already read before this solution defines the
      // window. Later Recognition, fallback R labels, and Cost itself cannot
      // reset that boundary and erase an earlier valid cost line.
      const lastProblemIndex = input.slice(0, solutionIndex).reduce((last, section, index) =>
        recognitionSections.has(section.sectionIndex) ||
        (["Recognition", "Pain"].includes(section.stage) && hasProblemCue(section.content)) ? index : last, -1,
      );
      const start = Math.max(0, lastProblemIndex);
      const beforeSolution = input.slice(start, solutionIndex);
      const hasCost = beforeSolution.some((section) => {
        if (section.stage === "Cost") return true;
        const evidence = visitorResourceCostContext(section.content);
        if (evidence.hasVisitorResourceCost || hasCurrentRule3ALossCost(evidence.scoringText)) return true;
        const costText = evidence.scoringText;
        if (!hasCostCue(costText)) return false;
        // Loss words require resolved visitor ownership and current polarity;
        // a raw match cannot restore evidence rejected or left unresolved.
        if (!["Proof", "Result and price", "Ask"].includes(section.stage)) return !/\b(wasting|losing)\b/i.test(costText);
        // A proof result, price, or call duration is not the visitor's cost of
        // staying the same. Mixed material must actually name that loss.
        return /\b(missed (sales|revenue|clients|deals)|another month|another week|costs? you)\b/i.test(costText);
      });
      return !hasCost ? input[solutionIndex] : null;
    }),
    makeRule("3B", "Cost", (input) => {
      const priceIndex = findFirstIndex(input, ["Result and price", "Ask"]);
      if (priceIndex === -1) return null;
      const costIndex = input.slice(0, priceIndex).findIndex((section) => section.stage === "Cost" || hasCostCue(section.content));
      return costIndex === -1 || priceIndex < costIndex ? input[priceIndex] : null;
    }),
    makeRule("4A", "Consequence", (input) => {
      const problem = findFirstMatchingSection(input, (section) => ["Recognition", "Pain"].includes(section.stage) && hasProblemCue(section.content));
      const problemIndex = problem ? input.indexOf(problem) : -1;
      const consequenceIndex = findFirstMatchingIndex(input, isVisitorConsequence);
      const consequence = consequenceIndex > problemIndex ? input[consequenceIndex] : null;
      return problem && !consequence ? problem : null;
    }),
    makeRule("5A", "Mechanism", (input) => {
      const promiseIndex = findFirstMatchingIndex(input, (section) => ["Proof", "Result and price"].includes(section.stage) ||
        /\b(promise|guarantee|you will (?:get|grow|reach|earn|generate)|we will (?:get|grow|reach|earn|generate)|\d+x|\d+\s+(?:leads?|clients?|sales?))\b/i.test(section.content));
      if (promiseIndex === -1) return null;
      const askIndex = findFirstIndex(input, "Ask");
      const mechanismIndex = findFirstIndex(input, "Mechanism");
      const mechanismBeforeAsk = mechanismIndex !== -1 && (askIndex === -1 || mechanismIndex < askIndex);
      return !mechanismBeforeAsk ? input[promiseIndex] : null;
    }),
    makeRule("5B", "Mechanism", (input) => {
      const mechanismIndex = findFirstMatchingIndex(input, (section) => section.stage === "Mechanism" &&
        /\b(step\s*\d+|phase\s*\d+|first.{0,20}then|next.{0,20}finally)\b/i.test(section.content));
      if (mechanismIndex === -1) return null;
      const askIndex = findFirstIndex(input, "Ask");
      const mechanismContext = input.slice(mechanismIndex, askIndex === -1 ? undefined : askIndex).map((section) => section.content).join(" ");
      const stepNumbers = [...mechanismContext.matchAll(/\b(?:step|phase)\s*(\d+)\b/gi)].map((match) => match[1]);
      const everyStepMapped = stepNumbers.length > 0 && stepNumbers.every((stepNumber) => {
        const stepMapping = new RegExp(`\\b(?:step|phase)\\s*${stepNumber}\\b[^.;\\n]{0,120}\\b(pain|struggle|problem|ends?|solves?|fixes?|stops?)\\b`, "i");
        return stepMapping.test(mechanismContext);
      });
      const allStepsCovered = everyStepMapped ||
        /\b(each|every)\s+(step|phase)\b.{0,100}\b(pain|problem|struggle|solves?|fixes?)\b/i.test(mechanismContext);
      return allStepsCovered ? null : input[mechanismIndex];
    }),
    makeRule("5C", "Mechanism", (input) => {
      const mechanismIndex = findFirstIndex(input, "Mechanism");
      if (mechanismIndex === -1) return null;
      const featureIndex = findFirstMatchingIndex(input, (section) => input.indexOf(section) > mechanismIndex && section.stage === "Mechanism" && hasFeatureStack(section.content));
      if (featureIndex === -1) return null;
      const featureStack = input[featureIndex];
      return hasFeatureResultMapping(featureStack.content) ? null : featureStack;
    }),
    makeRule("6A", "Proof", (input) => {
      const proofIndex = findFirstIndex(input, "Proof");
      if (proofIndex === -1) return null;
      const mechanismIndex = findFirstIndex(input, "Mechanism");
      return mechanismIndex === -1 || proofIndex < mechanismIndex ? input[proofIndex] : null;
    }),
    makeRule("6B", "Proof", (input) => {
      const promise = findFirstMatchingSection(input, (section) => ["Recognition", "Mechanism"].includes(section.stage) &&
        /\b(promise|guarantee|will\s+(?:generate|increase|grow|reach|produce|get)|you(?:'ll| will)\s+(?:generate|increase|grow|reach|get)|generate|increase|grow from|reach|deliver)\b/i.test(section.content));
      const proof = findFirstSection(input, "Proof");
      if (!promise || !proof) return null;
      const categories: Array<[RegExp, RegExp]> = [
        [/\b(leads?|prospects?|inquiries?)\b/i, /\b(leads?|prospects?|inquiries?)\b/i],
        [/\b(followers?|subscribers?|audience|views?)\b/i, /\b(followers?|subscribers?|audience|views?)\b/i],
        [/\b(revenue|income|\$\s?\d|sales?)\b/i, /\b(revenue|income|\$\s?\d|sales?)\b/i],
        [/\b(clients?|customers?|members?|students?)\b/i, /\b(clients?|customers?|members?|students?)\b/i],
        [/\b(conversion|bookings?|calls?)\b/i, /\b(conversion|bookings?|calls?)\b/i],
      ];
      const promisedMetric = categories.find(([promisePattern]) => hasMetric(promise.content, promisePattern));
      return promisedMetric && !hasMetric(proof.content, promisedMetric[1]) ? proof : null;
    }),
    makeRule("6C", "Proof", (input) => {
      const proof = findFirstSection(input, "Proof");
      if (!proof) return null;
      const hasStartAndEnd = /\b(from\s+\S+\s+to\s+\S+|grew\s+from\s+\S+\s+to\s+\S+|went\s+from\s+\S+\s+to\s+\S+)\b/i.test(proof.content);
      const hasUnit = /[$€£]\s?\d|\b(%|percent|dollars?|euros?|pounds?|leads?|sales?|clients?|customers?|followers?|members?|students?|users?|subscribers?|downloads?|signups?|bookings?|calls?|revenue|views?|posts?|comments?)\b/i.test(proof.content);
      const recognition = findFirstSection(input, "Recognition");
      const visitorIdentities = recognition ? audienceIdentities(recognition.content) : [];
      const proofIdentities = audienceIdentities(proof.content);
      const identityMismatch = visitorIdentities.length > 0 && proofIdentities.length > 0 &&
        !visitorIdentities.some((identity) => proofIdentities.includes(identity));
      return !hasStartAndEnd || !hasUnit || !hasTimeFrame(proof.content) || identityMismatch ? proof : null;
    }),
    makeRule("6D", "Proof", (input) => {
      const count = findFirstMatchingIndex(input, (section) => /\b(?:(?:only|just)\s+\d+|[1-9]|small group of\s+\d+|a handful of)\s+(members?|students?|clients?|customers?|users?|people|founders?)\b/i.test(section.content));
      if (count === -1) return null;
      const recognitionIndex = findFirstIndex(input, "Recognition");
      const mechanismIndex = findFirstIndex(input, "Mechanism");
      return (recognitionIndex === -1 || count < recognitionIndex || mechanismIndex === -1 || count < mechanismIndex) ? input[count] : null;
    }),
    makeRule("7A", "Result and price", (input) => {
      const result = findFirstSection(input, ["Proof", "Result and price"]);
      if (!result) return null;
      const hasNumber = /\b\d[\d,.]*(?:\s*%|\s*[$€£])?/i.test(result.content);
      return !hasNumber || !hasNumberAndUnit(result.content) || !hasTimeFrame(result.content) ? result : null;
    }),
    makeRule("7B", "Result and price", (input) => {
      const price = findFirstSection(input, "Result and price");
      if (!price) return null;
      const hasPrice = /[$€£]\s?\d|\b\d+\s*(?:credits?|tokens?)\b/i.test(price.content);
      const comparedToAlternatives = /\b(vs\.?|versus|compared with|compared to|instead of|alternative|workshop|course)\b/i.test(price.content);
      return hasPrice && (comparedToAlternatives || !hasResultTranslation(price.content)) ? price : null;
    }),
    makeRule("8A", "Ask", () => {
      if (!firstCommit) return null;
      const problem = firstReadingMatch(lines, (line) => {
        const at = recognitionForCheck(line);
        if (at >= 0) return at;
        if (!["Pain", "Cost", "Consequence"].includes(line.section.stage)) return -1;
        // A mixed section's primary tag must not credit its CTA with problem
        // material that the visitor only reads later in that section.
        const ask = commitOffset(line);
        const beforeAsk = ask < 0 ? line.quote : line.quote.slice(0, ask);
        if (hasProblemCue(line.section.content) || hasCostCue(line.section.content)) {
          return hasProblemCue(beforeAsk) || hasCostCue(beforeAsk) ? 0 : -1;
        }
        return ask < 0 ? 0 : -1;
      });
      return !problem || firstCommit.at < problem.at ? evidenceSection(firstCommit) : null;
    }),
    makeRule("8B", "Ask", (input) => {
      const paths = input.filter((section) => ["Result and price", "Ask"].includes(section.stage));
      const allPaths = paths.map((section) => section.content).join(" ");
      const tierCount = (allPaths.match(/\b(starter|basic|standard|pro|premium|enterprise)\b/gi) ?? []).length;
      const routes = [
        /\b(book|schedule)\b.{0,30}\b(call|consult|demo|interview)\b/i,
        /\b(DM|message)\b/i,
        /\b(email|contact)\b/i,
        /\b(apply|application)\b/i,
        /\b(checkout|buy|purchase|pay)\b/i,
      ].filter((pattern) => pattern.test(allPaths)).length;
      const hasMultiplePaths = tierCount >= 2 ||
        (routes >= 2 && /\b(or|either|choose between|select between)\b/i.test(allPaths)) ||
        /\b(three|3)\s+(?:pricing\s+)?tiers?\b/i.test(allPaths) ||
        paths.filter((section) => /\b(price|\$\s?\d+|€\s?\d+|£\s?\d+|package|service|tier|plan)\b/i.test(section.content)).length >= 2;
      if (!hasMultiplePaths) return null;
      const hasRoutingRule = /\bif\s+.{1,120}\b(choose|select|use|book|pick)\b/i.test(allPaths);
      return hasRoutingRule ? null : paths[0] ?? null;
    }),
    makeRule("8C", "Ask", (input) => {
      const askIndex = findFirstMatchingIndex(input, isCommitAsk);
      if (askIndex === -1) return null;
      const afterClickText = input.slice(askIndex).map((section) => section.content).join(" ");
      return hasAfterClickDetails(afterClickText) ? null : input[askIndex];
    }),
    makeRule("8D", "Ask", (input) => {
      const form = findFirstMatchingSection(input, (section) =>
        /\b(what does success look like|what is your (?:biggest )?(?:goal|struggle|challenge|problem)|what are you struggling with|describe your (?:goal|challenge|struggle)|in the next \d+ months?)\b/i.test(section.content));
      if (!form) return null;
      const questionIsOutcome = /\b(success|goal|outcome|result)\b/i.test(form.content);
      const questionIsStruggle = /\b(struggle|challenge|problem|pain)\b/i.test(form.content);
      const priorPageText = input.filter((section) => section.stage !== "Ask").map((section) => section.content).join(" ");
      const alreadyAnswered = (questionIsOutcome && /\b(success|goal|outcome|result|achieve|reach|grow|earn)\b/i.test(priorPageText)) ||
        (questionIsStruggle && hasProblemCue(priorPageText));
      return alreadyAnswered ? null : form;
    }),
    makeRule("8E", "Ask", (input) => {
      const gateIndex = findFirstMatchingIndex(input, (section) => hasCommitmentGate(section.content));
      if (gateIndex === -1) return null;
      const valueDelivered = input.slice(0, gateIndex).some(hasValueBeenDelivered);
      return valueDelivered ? null : input[gateIndex];
    }),
  ];

  const candidates: DecisionBreakRecord[] = [];
  const seen = new Set<string>();
  const selectedRules = ruleIds ? new Set(ruleIds) : null;

  for (const rule of rules) {
    if (selectedRules && !selectedRules.has(rule.ruleId)) continue;
    const matchingSection = rule.test(sections);
    if (!matchingSection) {
      continue;
    }

    const key = `${rule.ruleId}:${matchingSection.sectionIndex}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const theyThinkNow =
      rule.ruleId === "1A"
        ? "This looks promising, but is this actually about my situation?"
        : rule.ruleId === "1C"
          ? "I understand the story or comparison, but I do not yet know why this matters to me."
          : rule.ruleId === "2A"
            ? "I recognize the labels, but I have not seen my problem in a real moment."
        : rule.ruleId === "3A"
          ? "I understand the offer, but I still don’t feel what I lose by waiting."
          : rule.ruleId === "6A"
            ? "Why did it work for them? I still don’t know how this works for me."
            : rule.ruleId === "8A"
              ? "Why am I being asked to commit before I know this is even relevant to me?"
              : "The page is not yet giving me enough reason to move forward.";

    const theyNeedToThink =
      rule.ruleId === "1A"
        ? "This is my situation before any product or proof is shown."
        : rule.ruleId === "1C"
          ? "I need to see the need before evaluating the story, comparison, or positioning."
          : rule.ruleId === "2A"
            ? "I need to see the problem as an action and moment, not only a label."
        : rule.ruleId === "3A"
          ? "I need to see the cost of staying the same before I judge the solution."
          : rule.ruleId === "6A"
            ? "I need to see the mechanism before the proof can matter."
            : rule.ruleId === "8A"
              ? "I need the problem and the need to be established before any commitment ask."
              : "I need the missing decision element to appear before I can move forward.";

    const missing =
      rule.ruleId === "1A"
        ? "Recognition of the visitor’s actual situation before product, proof, or positioning."
        : rule.ruleId === "1C"
          ? "A felt need before story, comparison, or positioning."
          : rule.ruleId === "2A"
            ? "A specific problem scene with an action and a moment."
        : rule.ruleId === "3A"
          ? "A clear cost of staying the same before the solution appears."
          : rule.ruleId === "6A"
            ? "Visible mechanism or method before proof is shown."
            : rule.ruleId === "8A"
              ? "A clear problem line before the first commit ask."
              : "The missing decision element required by this stage in the DIAG sequence.";

    candidates.push({
      rule_id: rule.ruleId,
      stage: rule.stage,
      break_name: `${RULE_REGISTRY[rule.ruleId].J ? "Possible break — human check required: " : ""}${RULE_REGISTRY[rule.ruleId].name}`,
      quote: matchingSection.content,
      position: sectionPosition(matchingSection),
      they_think_now: theyThinkNow,
      they_need_to_think: theyNeedToThink,
      missing,
      root_or_caused_by: ROOT_PLACEHOLDER,
      fix_in_sequence: FIX_PLACEHOLDER,
    });
  }

  const sortedCandidates = candidates.sort((a, b) => {
    const aIndex = Number.parseInt(a.position.match(/Section (\d+)/)?.[1] ?? "0", 10);
    const bIndex = Number.parseInt(b.position.match(/Section (\d+)/)?.[1] ?? "0", 10);
    return aIndex - bIndex;
  });
  return sortedCandidates;
}

export const breakFinderRuleIds = RULE_IDS;

export function findDecisionBreaksForPage(pageDocument: PageDocument, taggedSections: TaggedSection[]) {
  return findDecisionBreakCandidates(pageDocument, taggedSections);
}
