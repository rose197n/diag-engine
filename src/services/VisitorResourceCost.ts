import wordClasses from "wink-lexicon/src/lexicon.js";

/** Bounded visitor expenditure, loss and delay-Cost evidence. */
interface Token {
  word: string;
  start: number;
  end: number;
}

interface ExpenditureFrame {
  forms: RegExp;
  attachments: RegExp;
  gerund: boolean;
}

const EXPENDITURES: ExpenditureFrame[] = [
  { forms: /^(spend|spends|spending|spent)$/, attachments: /^(on)$/, gerund: true },
  { forms: /^(devote|devotes|devoting|devoted)$/, attachments: /^(to)$/, gerund: false },
  { forms: /^(allocate|allocates|allocating|allocated)$/, attachments: /^(to|for)$/, gerund: false },
];
const ACTOR_START = /^(you|your|our|my|their|his|her|its|we|i|he|she|they|it|a|an|the)$/;
const CLAUSE_LINK = /^(and|but|or|while|whereas|although|because|when|if|where|that|who|whose)$/;
const AUXILIARY = /^(am|is|are|was|were|have|has|been|keep|keeps|still|currently|regularly|often)$/;
const FINITE_AUXILIARY = /^(am|is|are|was|were|has|have|had|does|do|did|can|could|will|would|should|must|may|might)$/;
const PREPOSITION = /^(on|to|for|in|with|without|from|by|of|at|through|into)$/;
const RELATIVE_SUBJECT = /^(that|which|who|whose)$/;
const EXTERNAL_ACTOR = /^(client|customer|competitor|rival)(?:['’]s)?$/;
const VISITOR_CONTROLLED_GROUP = /^(teams?|compan(?:y|ies)|business(?:es)?|organizations?|organisations?|firms?|agenc(?:y|ies)|staff|workforces?)$/;
const RESOURCE_UNIT = /^(minutes?|hours?|days?|weeks?|months?|dollars?)$/;
const QUANTITY_MODIFIER = /^(about|over|at|least|more|than|up|to)$/;
const GOAL = "(?:clients?|customers?|leads?|buyers?|sales|revenue|results?|conversions?|return)";
const INEFFECTIVE_ACTIVITY = new RegExp(`\\b(?:(?:but\\s+no|without)\\s+${GOAL}|(?:never|not|do\\s+not|does\\s+not|don't|doesn't)\\s+(?:convert\\w*|bring\\w*|generat\\w*|produc\\w*)\\b.*\\b${GOAL})\\b`, "i");
const GOAL_HEAD = new RegExp(`^${GOAL}$`, "i");
const LOSS_PREDICATE = /^(?:wast(?:e|es|ed|ing)|los(?:e|es|ing|t)|miss(?:es|ed|ing)?)$/;
const LOSS_RESOLUTION = /^(?:stop(?:s|ped|ping)?|ceas(?:e|es|ed|ing)|quit(?:s|ting)?|finish(?:es|ed|ing)?)$/;
const OUTCOME_PREDICATE = /^(?:reach(?:es|ed|ing)?|grew|grow(?:s|n|ing)?|increas(?:e|es|ed|ing)|decreas(?:e|es|ed|ing)|doubl(?:e|es|ed|ing)|tripl(?:e|es|ed|ing))$/;
const QUANTITY = "(?:[$€£]\\s*)?\\d+(?:[.,]\\d+)*(?:\\s*(?:[kmb]\\b|%))?";
const QUANTIFIED_CHANGE = new RegExp(`${QUANTITY}\\s*(?:→|\\bto\\b)\\s*${QUANTITY}`, "i");

interface FiniteClause {
  actor: Token[];
  predicateIndex: number;
}

function predicatePrefixWord(token: Token): boolean {
  return FINITE_AUXILIARY.test(token.word) || AUXILIARY.test(token.word) || LOSS_RESOLUTION.test(token.word) ||
    /^(not|never|no|longer)$/.test(token.word) || (wordClasses[token.word] ?? []).some((tag) => /^RB/.test(tag));
}

function actorPredicatePrefix(tokens: Token[]): { actor: Token[]; prefix: Token[] } {
  let end = tokens.length;
  while (end > 0 && predicatePrefixWord(tokens[end - 1])) end -= 1;
  return { actor: tokens.slice(0, end), prefix: tokens.slice(end) };
}

function currentPredicatePrefix(prefix: Token[]): boolean {
  let resolved = false;
  let negated = false;
  for (const token of prefix) {
    if (LOSS_RESOLUTION.test(token.word)) {
      if (!negated) resolved = true;
      negated = false;
    } else if (/^(not|never|no)$/.test(token.word)) negated = true;
    else if (!predicatePrefixWord(token)) return false;
  }
  return !resolved && !negated;
}

function finiteClause(tokens: Token[]): FiniteClause | undefined {
  // A nominal subject followed by a finite predicate/complement establishes a
  // boundary, irrespective of spelling/capitalization. It grants no ownership.
  // A bare gerund activity is not evidence of a new named actor.
  if (!tokens[0] || (/ing$/.test(tokens[0].word) && !ACTOR_START.test(tokens[0].word))) return undefined;
  for (let index = 1; index < tokens.length; index += 1) {
    const { actor: subject } = actorPredicatePrefix(tokens.slice(0, index));
    if (!subject.length || !subject.every((token) => /^\p{L}+(?:['’]\p{L}+)?$/u.test(token.word) &&
        !CLAUSE_LINK.test(token.word) && !AUXILIARY.test(token.word) && !FINITE_AUXILIARY.test(token.word) &&
        !/^(not|never)$/.test(token.word) && !PREPOSITION.test(token.word))) return undefined;
    // A known verbal head without a nominal/pronominal reading does not
    // establish an independent actor. Keep shared predicates in their scope;
    // unlisted names still use the existing finite-predicate boundary checks.
    const headClasses = wordClasses[subject.at(-1)!.word] ?? [];
    if (headClasses.some((tag) => /^VB/.test(tag)) && !headClasses.some((tag) => /^(NN|PRP)/.test(tag))) return undefined;
    const predicate = tokens[index];
    const complement = tokens[index + 1];
    if (!complement || !/^\p{L}|^\d|^\$/u.test(complement.word) || CLAUSE_LINK.test(complement.word)) continue;
    const baseAgreement = (wordClasses[predicate.word] ?? []).includes("VBP") &&
      ((subject.length === 1 && /^(?:you|we|they|i)$/.test(subject[0].word)) ||
       (wordClasses[subject.at(-1)!.word] ?? []).includes("NNS"));
    if (FINITE_AUXILIARY.test(predicate.word) || EXPENDITURES.some((frame) => frame.forms.test(predicate.word)) ||
        (wordClasses[predicate.word] ?? []).some((tag) => /^(?:VBD|VBZ)$/.test(tag)) ||
        baseAgreement || /^\p{L}+(s|ed)$/u.test(predicate.word)) return { actor: subject, predicateIndex: subject.length };
  }
  return undefined;
}

function explicitActorPredicate(tokens: Token[]): boolean {
  return finiteClause(tokens) !== undefined;
}

function clauseScopes(text: string, sourceTokens?: Token[]): Token[][] {
  const tokens: Token[] = sourceTokens ?? Array.from(text.matchAll(/\d+(?:[,.]\d+)*|\p{L}+(?:['’]\p{L}+)?|[^\s]/gu), (match) => ({
    word: match[0].toLowerCase(), start: match.index!, end: match.index! + match[0].length,
  }));
  const scopes: Token[][] = [];
  let current: Token[] = [];
  const close = () => { if (current.length) scopes.push(current); current = []; };
  for (const [index, token] of tokens.entries()) {
    const next = tokens[index + 1];
    // Punctuation is tokenized independently of whitespace and decimal amounts.
    if (/^[.!?;:]+$/.test(token.word)) { close(); continue; }
    // An explicit new subject starts an independent scope. Relative predicates
    // with an implicit activity subject stay with the expenditure's activity.
    const followsExpenditure = current.some((part) => LOSS_PREDICATE.test(part.word) ||
      EXPENDITURES.some((frame) => frame.forms.test(part.word)));
    const objectRelative = RELATIVE_SUBJECT.test(token.word) && expenditureObjectRelative(current);
    if (!objectRelative && (CLAUSE_LINK.test(token.word) || token.word === ",") && next && followsExpenditure &&
        (ACTOR_START.test(next.word) || (!RELATIVE_SUBJECT.test(token.word) && explicitActorPredicate(tokens.slice(index + 1))))) {
      close();
      continue;
    }
    // A line break alone is whitespace. Only an independently established new
    // actor/predicate can separate unpunctuated clauses across that formatting.
    if (followsExpenditure && current.length && !RELATIVE_SUBJECT.test(current.at(-1)!.word) &&
        /[\r\n]/.test(text.slice(current.at(-1)!.end, token.start)) &&
        explicitActorPredicate(tokens.slice(index))) close();
    current.push(token);
  }
  close();
  return scopes;
}

function visitorOwnsActor(prefix: Token[]): boolean {
  const words = prefix.map((token) => token.word);
  if (words.length === 1 && words[0] === "you") return true;
  // The complete actor must be visitor-possessed. A client inside that phrase
  // remains a third party; earlier reporting subjects are never discarded.
  if (words[0] !== "your" || words.length < 2 || !words.slice(1).every((word) =>
    /^\p{L}+(?:['’]\p{L}+)?$/u.test(word) && !EXTERNAL_ACTOR.test(word) &&
    !CLAUSE_LINK.test(word) && !ACTOR_START.test(word))) return false;
  // Each possessor closes its own NP. "Your" controls the first owned
  // organization, not a named person's company merely mentioned after it.
  return words.slice(1, -1).filter((word) => /['’]s$/.test(word)).every((possessor) =>
    VISITOR_CONTROLLED_GROUP.test(possessor.replace(/['’]s$/, "")));
}

function resourceEnd(tokens: Token[], start: number): number | undefined {
  let index = start;
  while (tokens[index] && QUANTITY_MODIFIER.test(tokens[index].word)) index += 1;
  const currency = tokens[index]?.word === "$";
  if (currency) index += 1;
  if (!/^\d+(?:[,.]\d+)*$/.test(tokens[index]?.word ?? "")) return undefined;
  index += 1;
  if (currency) {
    if (/^[kmb]$/.test(tokens[index]?.word ?? "")) index += 1;
    return index;
  }
  return RESOURCE_UNIT.test(tokens[index]?.word ?? "") ? index + 1 : undefined;
}

function activitySpan(tokens: Token[], frame: ExpenditureFrame): Token[] {
  const start = tokens.findIndex((token) => frame.attachments.test(token.word) ||
    (frame.gerund && /^\p{L}+ing$/u.test(token.word)));
  return start < 0 ? [] : tokens.slice(start + (frame.attachments.test(tokens[start].word) ? 1 : 0));
}

function qualifyingActivity(tokens: Token[], frame: ExpenditureFrame): boolean {
  const activity = activitySpan(tokens, frame);
  if (activity.length < 2) return false;
  if (INEFFECTIVE_ACTIVITY.test(activity.map((token) => token.word).join(" "))) return true;
  // A negative goal can be the verb's object ("bring no clients"), rather
  // than preceding the verb. Scope/actor boundaries have already been resolved.
  return activity.some((token, index) => {
    if (token.word !== "no" || !GOAL_HEAD.test(activity[index + 1]?.word ?? "")) return false;
    let predicate = index - 1;
    while (predicate >= 0 && (wordClasses[activity[predicate].word] ?? []).some((tag) => /^RB/.test(tag))) predicate -= 1;
    return predicate >= 0 && (wordClasses[activity[predicate].word] ?? []).some((tag) => /^VB/.test(tag));
  });
}

function activityRelativeContinues(tokens: Token[], frame: ExpenditureFrame): boolean {
  const activity = activitySpan(tokens, frame);
  return activity.some((token, index) => RELATIVE_SUBJECT.test(token.word) && index > 0 &&
    /^\p{L}/u.test(activity[index - 1].word) && !PREPOSITION.test(activity[index - 1].word) &&
    !(index === 1 && /ing$/.test(activity[0].word)));
}

function expenditureObjectRelative(scope: Token[]): boolean {
  for (const [index, token] of scope.entries()) {
    const frame = EXPENDITURES.find((candidate) => candidate.forms.test(token.word));
    const end = frame ? resourceEnd(scope, index + 1) : undefined;
    if (!frame || end === undefined) continue;
    const activity = activitySpan(scope.slice(end), frame);
    const previous = activity.at(-1);
    if (!previous) return false;
    // A relative marker following the object NP establishes a child scope,
    // even when that child supplies its own actor. Coordinated relatives keep
    // the same object antecedent; ordinary new-actor clauses still split.
    return (wordClasses[previous.word] ?? []).some((tag) => /^NN/.test(tag)) ||
      (CLAUSE_LINK.test(previous.word) && activityRelativeContinues(scope.slice(end), frame));
  }
  return false;
}

function activityObjectHead(activity: Token[]): number {
  let head = -1;
  for (const [index, token] of activity.entries()) {
    if (RELATIVE_SUBJECT.test(token.word) || CLAUSE_LINK.test(token.word) || token.word === "," ||
        (head >= 0 && (wordClasses[token.word] ?? []).includes("VBN"))) break;
    if ((wordClasses[token.word] ?? []).some((tag) => /^NN/.test(tag))) head = index;
  }
  return head;
}

function measuredOutcome(scope: Token[], text: string): boolean {
  const material = text.slice(scope[0].start, scope.at(-1)!.end);
  const change = QUANTIFIED_CHANGE.exec(material);
  const label = change ? material.slice(0, change.index) : "";
  const cardLabel = /^\s*\p{L}[\p{L}\p{N}'’/& -]*\s*[—–:]\s*$/u.test(label) ||
    (change?.index === 0 && /(?:^|[.!?;\n])\s*\p{L}[\p{L}\p{N}'’/& -]*:\s*$/u.test(text.slice(0, scope[0].start)));
  if (change && cardLabel && !scope.some((token) => LOSS_PREDICATE.test(token.word) ||
    /^costs?$/.test(token.word) || EXPENDITURES.some((frame) => frame.forms.test(token.word)))) return true;
  const clause = finiteClause(scope);
  return clause !== undefined && OUTCOME_PREDICATE.test(scope[clause.predicateIndex].word) &&
    scope.slice(clause.predicateIndex + 1).some((token) => /^\d/.test(token.word));
}

function historicalLossTime(scope: Token[]): boolean {
  return scope.some((token, index) => {
    if (/^(previously|formerly|historically|earlier)$/.test(token.word)) return true;
    const previous = scope[index - 1]?.word;
    const next = scope[index + 1]?.word;
    // "Since last year" anchors an ongoing loss rather than closing it.
    if (/^(last|previous|past)$/.test(token.word) && previous !== "since" &&
        /^(nights?|days?|weeks?|months?|quarters?|years?|decades?)$/.test(next ?? "")) return true;
    if (token.word === "ago" && /^(minutes?|hours?|days?|weeks?|months?|years?)$/.test(previous ?? "")) return true;
    return (token.word === "past" && previous === "the" && scope[index - 2]?.word === "in") ||
      (token.word === "then" && previous === "back");
  });
}

function expenditureTimingScope(scope: Token[], resourceEndIndex: number, frame: ExpenditureFrame): Token[] {
  const activity = activitySpan(scope.slice(resourceEndIndex), frame);
  const objectModifiers = new Set<Token>();
  for (let index = 1; index < activity.length; index += 1) {
    if (!(wordClasses[activity[index].word] ?? []).includes("VBN")) continue;
    const adverbAt = (offset: number) => activity[offset] && !RELATIVE_SUBJECT.test(activity[offset].word) &&
      (wordClasses[activity[offset].word] ?? []).some((tag) => /^RB/.test(tag)) &&
      !(wordClasses[activity[offset].word] ?? []).some((tag) => /^NN/.test(tag));
    let head = index - 1;
    while (head >= 0 && adverbAt(head)) head -= 1;
    let relative = false;
    let postposed = false;
    let modifierStart = head + 1;
    if (head >= 0 && (FINITE_AUXILIARY.test(activity[head].word) || AUXILIARY.test(activity[head].word))) {
      // Restore the nominal controller across an auxiliary-led relative clause,
      // rather than attributing that clause's timing to the expenditure.
      while (head >= 0 && (FINITE_AUXILIARY.test(activity[head].word) ||
          AUXILIARY.test(activity[head].word) || adverbAt(head))) head -= 1;
      if (head >= 0 && RELATIVE_SUBJECT.test(activity[head].word)) {
        relative = true;
        modifierStart = head + 1;
        head -= 1;
      }
    }
    if (!relative && head >= 0 && activity[head].word === ",") {
      // A comma-delimited participial modifier restores the established object
      // antecedent across any preceding object-relative clauses.
      modifierStart = head + 1;
      head = activityObjectHead(activity.slice(0, head));
      postposed = true;
    } else if (!relative) {
      // Explicit subjects belong to the object-relative clause, not the matrix
      // expenditure. Validate their predicate prefix before restoring its head.
      for (let marker = index - 1; marker > 0; marker -= 1) {
        if (!RELATIVE_SUBJECT.test(activity[marker].word)) continue;
        const clause = finiteClause(activity.slice(marker + 1));
        const predicate = clause ? marker + 1 + clause.predicateIndex : -1;
        if (clause && predicate <= index && activity.slice(predicate, index).every(predicatePrefixWord)) {
          head = marker - 1;
          modifierStart = marker + 1;
          relative = true;
        }
        break;
      }
    }
    if (head < 0 || !(wordClasses[activity[head].word] ?? []).some((tag) => /^NN/.test(tag))) continue;
    const coordinatedPredicate = (offset: number) => {
      let predicate = offset + 1;
      while (predicate < activity.length && (FINITE_AUXILIARY.test(activity[predicate].word) ||
          AUXILIARY.test(activity[predicate].word) || adverbAt(predicate))) predicate += 1;
      return activity[predicate] && (wordClasses[activity[predicate].word] ?? []).some((tag) => /^VB/.test(tag));
    };
    // Reduced modifiers close at the following relative clause. An established
    // full relative can also resume its object's predicate through coordination.
    let end = activity.findIndex((token, offset) => offset > index &&
      (RELATIVE_SUBJECT.test(token.word) || (postposed && token.word === ",") ||
        (relative && CLAUSE_LINK.test(token.word) &&
          (RELATIVE_SUBJECT.test(activity[offset + 1]?.word ?? "") || coordinatedPredicate(offset)))));
    if (end < 0 && postposed) end = activity.length;
    if (end < 0) continue;
    const modifier = activity.slice(index, end);
    if (modifier.some((token) => FINITE_AUXILIARY.test(token.word) || CLAUSE_LINK.test(token.word))) continue;
    // The restored nominal boundary also owns the intervening adverbs and
    // auxiliary chain; their timing must not leak into the matrix expenditure.
    for (const token of activity.slice(modifierStart, end)) objectModifiers.add(token);
  }
  // Keep matrix timing before/after the activity and any unresolved attachment.
  // Only timing within a structurally bounded object modifier is excluded.
  return scope.filter((token) => !objectModifiers.has(token));
}

function lossEvidence(scope: Token[], inheritedActor?: Token[], attribution?: DelayAttribution): { visitor: boolean; current: boolean } | undefined {
  if (!inheritedActor && /ing$/.test(scope[0]?.word ?? "") && LOSS_PREDICATE.test(scope[0].word)) {
    return { visitor: !attribution, current: !historicalLossTime(scope) }; // Existing implicit visitor problem cards.
  }
  const clause = inheritedActor ? { actor: inheritedActor, predicateIndex: 0 } : finiteClause(scope);
  if (!clause) return undefined;
  let index = clause.predicateIndex;
  while (scope[index] && predicatePrefixWord(scope[index])) index += 1;
  return scope[index] && LOSS_PREDICATE.test(scope[index].word) ?
    { visitor: visitorOwnsActor(clause.actor), current: currentPredicatePrefix(scope.slice(clause.predicateIndex, index)) &&
      !historicalLossTime(scope) } : undefined;
}

const DELAY_PERIOD = /^(minutes?|hours?|days?|weeks?|months?|quarters?|years?)$/;
const COST_PREDICATE = /^(costs?|costing)$/;
const DELAY_GOAL_HEAD = new RegExp(`^(?:${GOAL}|deals?)$`, "i");

interface DelayCause {
  absentGoal: boolean;
}

function delayCause(tokens: Token[]): DelayCause | undefined {
  const words = tokens.map((token) => token.word);
  if (words.join(" ") === "staying the same") return { absentGoal: false };
  if (words[0] === "continuing") {
    const object = words.slice(1);
    const head = object[0] === "this" ? 1 : object[0] === "the" && object[1] === "same" ? 2 :
      object[0] === "your" && visitorOwnsActor(tokens.slice(1)) ? 1 : -1;
    const headTags = wordClasses[object.at(-1) ?? ""] ?? [];
    // A definite object's head and modifier slots establish a nominal phrase;
    // ambiguous modifiers and unlisted ordinary nouns need not have NN entries.
    if (head > 0 && object.length > head && object.slice(head).every((word) =>
      /^\p{L}+$/u.test(word) && !FINITE_AUXILIARY.test(word) && !CLAUSE_LINK.test(word) && !PREPOSITION.test(word)) &&
      (!headTags.length || headTags.some((tag) => /^(NN|NNS)$/.test(tag)))) return { absentGoal: false };
    return undefined;
  }
  if (!/^(another|each|every)$/.test(words[0] ?? "") || !DELAY_PERIOD.test(words[1] ?? "")) return undefined;
  const rest = words.slice(2);
  if (!rest.length || rest.join(" ") === "of this") return { absentGoal: false };
  if (rest[0] === "without" && (rest.length === 2 || (rest.length === 3 && rest[1] === "any")) &&
      DELAY_GOAL_HEAD.test(rest.at(-1)!)) return { absentGoal: true };
  return undefined;
}

function visitorBearsDelayCost(tokens: Token[]): boolean {
  return visitorOwnsActor(tokens) && (tokens.length === 1 && tokens[0].word === "you" ||
    VISITOR_CONTROLLED_GROUP.test(tokens.at(-1)?.word ?? ""));
}

function delayResource(tokens: Token[], start: number): { end: number; quantified: boolean; concreteLoss: boolean } | undefined {
  const end = resourceEnd(tokens, start);
  if (end !== undefined) {
    const amount = tokens.slice(start, end).find((token) => /^\d/.test(token.word));
    if (amount && Number(amount.word.replaceAll(",", "")) > 0) return { end, quantified: true, concreteLoss: false };
    return undefined;
  }
  const goalIndex = /^(missed|lost)$/.test(tokens[start]?.word ?? "") ? start + 1 : start;
  return DELAY_GOAL_HEAD.test(tokens[goalIndex]?.word ?? "")
    ? { end: goalIndex + 1, quantified: false, concreteLoss: goalIndex > start } : undefined;
}

function delayArguments(tokens: Token[], start: number, nominalLoss: boolean): { quantified: boolean } | undefined {
  const first = delayResource(tokens, start);
  if (!first) return undefined;
  let index = first.end;
  let quantified = first.quantified;
  let lossMarker = first.concreteLoss;
  while (index < tokens.length) {
    const word = tokens[index].word;
    if (/^(a|per|each|every)$/.test(word) && DELAY_PERIOD.test(tokens[index + 1]?.word ?? "")) { index += 2; continue; }
    if (word === "in" && /^(missed|lost)$/.test(tokens[index + 1]?.word ?? "") &&
        DELAY_GOAL_HEAD.test(tokens[index + 2]?.word ?? "")) { index += 3; continue; }
    if (word === "and") {
      const next = delayResource(tokens, index + 1);
      if (!next) return undefined;
      quantified ||= next.quantified;
      lossMarker ||= next.concreteLoss;
      index = next.end;
      continue;
    }
    if (nominalLoss && /^(gone|lost|wasted)$/.test(word)) { lossMarker = true; index += 1; continue; }
    if (word === "since" && /^(last|previous)$/.test(tokens[index + 1]?.word ?? "") &&
        DELAY_PERIOD.test(tokens[index + 2]?.word ?? "")) { index += 3; continue; }
    if (word === "for") {
      const extent = resourceEnd(tokens, index + 1);
      if (extent !== undefined && DELAY_PERIOD.test(tokens[extent - 1]?.word ?? "")) { index = extent; continue; }
      return visitorBearsDelayCost(tokens.slice(index + 1)) && (!nominalLoss || lossMarker) ? { quantified } : undefined;
    }
    if (/^(now|today|currently|still)$/.test(word)) { index += 1; continue; }
    return undefined;
  }
  return !nominalLoss || lossMarker ? { quantified } : undefined;
}

function currentDelayPredicate(chain: Token[], predicate: Token): boolean {
  let presentAuxiliary = false;
  let resolved = false;
  let negated = false;
  let ongoing = false;
  for (let index = 0; index < chain.length; index += 1) {
    const word = chain[index].word;
    if (LOSS_RESOLUTION.test(word)) {
      if (!negated) resolved = true;
      negated = false;
    } else if (/^(not|never|no)$/.test(word)) negated = true;
    else if (/^(was|were|had|did|used)$/.test(word)) return false;
    else if (/^(am|is|are|has|have|do|does)$/.test(word)) presentAuxiliary = true;
    else if (/^(continue|continues|continuing|continued)$/.test(word)) {
      if (chain[index + 1]?.word !== "to" || (word !== "continues" && !presentAuxiliary)) return false;
      ongoing = true;
      index += 1;
    } else if (word !== "been" && word !== "be" && word !== "longer" &&
        !(wordClasses[word] ?? []).some((tag) => /^RB/.test(tag))) return false;
  }
  if (resolved || negated) return false;
  return predicate.word === "costs" ? !presentAuxiliary && !ongoing : presentAuxiliary || ongoing;
}

type DelayAttribution = "attributed" | "pricing";

interface DelayCostScope {
  tokens: Token[];
  attribution?: DelayAttribution;
}

function delayAttribution(label: Token[]): DelayAttribution | undefined {
  const head = label.at(-1)?.word ?? "";
  if (/^(price|pricing|fees?|investment)$/.test(head)) return "pricing";
  const externalActor = label.some((token) => EXTERNAL_ACTOR.test(token.word));
  if (/^(results?|story|testimonials?|study|reports?)$/.test(head) &&
      (label.length === 1 || externalActor || label[0]?.word === "case")) return "attributed";
  if (externalActor && (wordClasses[head] ?? []).some((tag) => /^VB/.test(tag))) return "attributed";
  return undefined;
}

function delayCostEvidence(scope: Token[], attribution?: DelayAttribution): { valid: boolean; quantified: boolean } | undefined {
  const predicateIndex = scope.findIndex((token) => COST_PREDICATE.test(token.word));
  if (predicateIndex >= 0) {
    // A cost noun inside an existing expenditure/loss is not a new predicate.
    if (scope.slice(0, predicateIndex).some((token) => LOSS_PREDICATE.test(token.word) ||
        EXPENDITURES.some((frame) => frame.forms.test(token.word)))) return undefined;
    if (attribution) return { valid: false, quantified: false };
    let recognizedCause = false;
    for (let end = 1; end <= predicateIndex; end += 1) {
      if (!delayCause(scope.slice(0, end))) continue;
      recognizedCause = true;
      // A shorter nominal prefix may still be followed by more modifiers or a
      // compound head. Test the complete cause before attaching the predicate.
      if (historicalLossTime(scope) || !currentDelayPredicate(scope.slice(end, predicateIndex), scope[predicateIndex])) continue;
      for (let start = predicateIndex + 1; start < scope.length; start += 1) {
        if (!delayResource(scope, start)) continue;
        // The cause is not the actor. An explicit bearer is authoritative;
        // only these bounded continuation causes may omit the reader bearer.
        const bearer = scope.slice(predicateIndex + 1, start);
        if (bearer.length && !visitorBearsDelayCost(bearer)) break;
        const resource = delayArguments(scope, start, false);
        if (resource) return { valid: true, quantified: resource.quantified };
        break;
      }
    }
    // Unrecognized text (including a section heading named "Cost") does not
    // grant evidence and must not erase existing expenditure/classifier input.
    return recognizedCause ? { valid: false, quantified: false } : undefined;
  }
  // Nominal delay-loss cards keep the cause and quantified loss together across
  // a colon; an amount alone (or an attributed owner's amount) cannot qualify.
  for (let end = 1; end < scope.length; end += 1) {
    if (!delayCause(scope.slice(0, end))?.absentGoal) continue;
    if (attribution) return { valid: false, quantified: false };
    const start = scope[end]?.word === ":" ? end + 1 : end;
    const resource = delayArguments(scope, start, true);
    return { valid: !!resource && !historicalLossTime(scope), quantified: resource?.quantified ?? false };
  }
  return undefined;
}

function delayCostScopes(text: string): DelayCostScope[] {
  const tokens: Token[] = Array.from(text.matchAll(/\d+(?:[,.]\d+)*|\p{L}+(?:['’]\p{L}+)?|[^\s]/gu), (match) => ({
    word: match[0].toLowerCase(), start: match.index!, end: match.index! + match[0].length,
  }));
  const scopes: DelayCostScope[] = [];
  let current: Token[] = [];
  let attribution: DelayAttribution | undefined;
  const close = () => { if (current.length) scopes.push({ tokens: current, attribution }); current = []; };
  for (const [index, token] of tokens.entries()) {
    if (/^[.!?;]$/.test(token.word)) { close(); attribution = undefined; continue; }
    // A colon introduces labelled/reported content. Child continuation scopes
    // retain that context instead of becoming implicitly visitor-owned.
    if (token.word === ":") attribution = delayAttribution(current) ?? attribution;
    const next = tokens[index + 1];
    const hasPredicate = finiteClause(current) !== undefined || lossEvidence(current) !== undefined ||
      delayCostEvidence(current, attribution) !== undefined;
    if ((attribution || hasPredicate) && /^(and|but|while|whereas)$/.test(token.word) && next &&
        (explicitActorPredicate(tokens.slice(index + 1)) || /^(another|each|every|staying|continuing)$/.test(next.word))) {
      close();
      continue;
    }
    // A recognized cause followed by its cost predicate is one delay frame,
    // even when the predicate also has a nominal dictionary reading.
    const continuesDelay = delayCause(current) !== undefined && COST_PREDICATE.test(token.word);
    const implicitLossChild = LOSS_PREDICATE.test(token.word) && /ing$/.test(token.word) && !finiteClause(current) &&
      !current.some((part) => LOSS_PREDICATE.test(part.word) || EXPENDITURES.some((frame) => frame.forms.test(part.word)));
    if (!continuesDelay && current.length && !RELATIVE_SUBJECT.test(current.at(-1)!.word) &&
        /[\r\n]/.test(text.slice(current.at(-1)!.end, token.start)) &&
        (implicitLossChild || explicitActorPredicate(tokens.slice(index)) || /^(another|each|every|staying|continuing)$/.test(token.word))) {
      // A source heading/label keeps its attribution when the following
      // independently parsed continuation starts on a new formatting line.
      attribution = delayAttribution(current) ?? attribution;
      close();
    }
    current.push(token);
  }
  close();
  return scopes;
}

export function visitorResourceCostContext(text: string): {
  scoringText: string; hasVisitorResourceCost: boolean; hasVisitorLossCost: boolean; hasMeasuredOutcome: boolean;
} {
  const scopes = clauseScopes(text);
  // All evidence frames consume the same authoritative source attribution.
  // Grammatical children retain source offsets and their enclosing context.
  const sourceScopes = delayCostScopes(text);
  const excluded: Array<{ start: number; end: number }> = [];
  let hasVisitorResourceCost = false;
  let hasVisitorLossCost = false;
  const exclude = (scope: Token[]) => excluded.push({ start: scope[0].start, end: scope.at(-1)!.end });
  const collect = (scope: Token[], inheritedActor?: Token[], attribution?: DelayAttribution) => {
    if (!scope.length) return;
    const loss = lossEvidence(scope, inheritedActor, attribution);
    if (loss && (!loss.visitor || !loss.current)) { exclude(scope); return; }
    if (loss) hasVisitorLossCost = true;
    let expenditure: { index: number; end: number; frame: ExpenditureFrame } | undefined;
    for (const [index, token] of scope.entries()) {
      const frame = EXPENDITURES.find((candidate) => candidate.forms.test(token.word));
      const end = frame ? resourceEnd(scope, index + 1) : undefined;
      if (frame && end !== undefined) { expenditure = { index, end, frame }; break; }
    }
    if (expenditure) {
      const controller = actorPredicatePrefix(scope.slice(0, expenditure.index));
      const actor = inheritedActor ?? controller.actor;
      const prefix = inheritedActor ? scope.slice(0, expenditure.index) : controller.prefix;
      // Coordinated matrix predicates keep their controller but get separate
      // resource/context checks. An independent loss predicate can still earn
      // its original Cost points when a preceding amount-only spend cannot.
      const coordinated = scope.findIndex((token, index) => index >= expenditure!.end && /^(and|but|or)$/.test(token.word) &&
        scope[index + 1] && (AUXILIARY.test(scope[index + 1].word) ||
          EXPENDITURES.some((frame) => frame.forms.test(scope[index + 1].word))) &&
        !activityRelativeContinues(scope.slice(expenditure!.end, index), expenditure!.frame));
      if (coordinated >= 0) {
        collect(scope.slice(0, coordinated), actor, attribution);
        collect(scope.slice(coordinated + 1), actor, attribution);
        return;
      }
      if (!visitorOwnsActor(actor) || !currentPredicatePrefix(prefix) ||
          historicalLossTime(expenditureTimingScope(scope, expenditure.end, expenditure.frame)) ||
          !qualifyingActivity(scope.slice(expenditure.end), expenditure.frame)) {
        exclude(scope);
        return;
      }
      hasVisitorResourceCost = true;
    }
    if (inheritedActor && !visitorOwnsActor(inheritedActor)) exclude(scope);
  };
  for (const source of sourceScopes) {
    for (const scope of clauseScopes(text, source.tokens)) collect(scope, undefined, source.attribution);
  }
  for (const scope of sourceScopes) {
    const delay = delayCostEvidence(scope.tokens, scope.attribution);
    if (!delay) continue;
    if (!delay.valid) { exclude(scope.tokens); continue; }
    if (delay.quantified) hasVisitorResourceCost = true;
    else hasVisitorLossCost = true;
  }
  // Preserve original text/punctuation for every other Cost pattern. Mask only
  // rejected expenditure scopes, leaving a boundary that cannot join phrases.
  let scoringText = "";
  let cursor = 0;
  for (const span of excluded.sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (span.end <= cursor) continue;
    scoringText += text.slice(cursor, Math.max(cursor, span.start)) + ";";
    cursor = span.end;
  }
  return { scoringText: scoringText + text.slice(cursor), hasVisitorResourceCost, hasVisitorLossCost,
    hasMeasuredOutcome: scopes.some((scope) => measuredOutcome(scope, text)) };
}
