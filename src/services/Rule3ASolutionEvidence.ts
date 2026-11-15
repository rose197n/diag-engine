/// <reference path="../types/wink-lexicon.d.ts" />

import englishWordClasses from "wink-lexicon/src/lexicon.js";
import semanticWordIds from "wink-lexicon/src/wn-words.js";
import semanticWordSenses from "wink-lexicon/src/wn-word-senses.js";
import semanticSenseNames from "wink-lexicon/src/wn-senses.js";
import verbBases from "wink-lexicon/src/wn-verb-exceptions.js";

// This bounded grammar belongs only to 3A. Dictionary entries are possible
// word classes, never a contextual parse or solution evidence by themselves.
interface Token {
  text: string;
  word: string;
  classes: readonly string[];
  speech?: SpeechContext;
}

interface SpeechContext {
  speaker?: NominalSpan;
  parent?: SpeechContext;
}

interface NominalSpan {
  tokens: Token[];
  head: Token;
  possessors: NominalSpan[];
  modifiers: Array<{ kind: "prepositional" | "reduced-relative"; marker: Token; span: NominalSpan }>;
  conjuncts: Array<{ marker: Token; span: NominalSpan }>;
  number: "singular" | "plural";
}

interface ClauseScope {
  kind: "main" | "relative" | "embedded" | "subordinate";
  tokens: Token[];
  children: ClauseScope[];
  antecedent?: NominalSpan;
  inheritedSubject: boolean;
  mechanismContext?: MechanismContext;
  relativeMarker?: Token;
  relativeObjectGap?: boolean;
}

interface MechanismContext {
  referent: NominalSpan;
  ownership: "page";
  basis: "explicit-owner" | "offered-to-visitor";
}

interface Predicate {
  verb: Token;
  complement: Token[];
  object?: NominalSpan;
  copular: boolean;
  nominalComplements?: NominalSpan[];
  clausalObject?: boolean;
  auxiliaries: Token[];
  voice: "active" | "passive";
  form: "finite" | "infinitive";
  governed?: { marker: Token; nominal: NominalSpan };
  particles: Token[];
  passiveAgent?: NominalSpan;
}

interface AttributedPredicate extends Predicate {
  subject?: NominalSpan;
  attribution: "matrix" | "object-control" | "subject-control" | "quoted-speaker" | "unresolved";
  governor?: Token;
  grammaticalSubject?: NominalSpan;
}

interface ClauseAnalysis {
  subject: NominalSpan;
  predicates: AttributedPredicate[];
}

// Only the final gate constructs qualifying evidence. Earlier layers can
// propose candidates, but cannot promote incomplete context into a break.
interface ScopedCandidate {
  scope: ClauseScope;
  predicate: AttributedPredicate;
  origin: "clause" | "imperative";
}

interface ControlledCandidate extends ScopedCandidate {
  actor: NominalSpan;
  mechanismBinding?: {
    context: MechanismContext;
    subject: NominalSpan;
    relation: "component-function" | "passive-patient" | "subject-reference";
  };
}

interface PredicateCandidate extends ControlledCandidate {
  lexicalPredicate: Predicate;
}

interface ArgumentCandidate extends PredicateCandidate {
  arguments: NominalSpan[];
  intransitive: boolean;
}

type SolutionRole = "definition" | "composition" | "operation" | "method";
interface RoleCandidate extends ArgumentCandidate {
  role: SolutionRole;
}

interface GroundedCandidate extends RoleCandidate {
  referent: NominalSpan;
  ownership: "page";
}

interface Qualifying3AEvidence extends GroundedCandidate {
  qualification: "solution-introduction";
}

type PredicateRole = "definition" | "composition" | "operation" | "method" |
  "price" | "proof" | "interaction" | "report" | "unknown";

interface PredicateFrame {
  forms: RegExp;
  role: "operation" | "method" | "construction" | "composition" | "possession" | "price" | "interaction" | "report";
  control?: "object" | "subject";
  prepositions?: RegExp;
  intransitive?: boolean;
  provision?: boolean;
}

const DETERMINER = /^(?:a|an|the|my|your|our|their|his|her|its|this|that|these|those|each|every|some|any|no|several|many|few)$/i;
const PRONOUN = /^(?:we|you|they|he|she|it|i|us|them|me|him|her)$/i;
const PREPOSITION = /^(?:with|without|of|for|from|in|on|at|after|before|through|during|under|over|between|among|about|around|by|to|via|within|inside|outside|as|into)$/i;
const COORDINATOR = /^(?:and|or|but|then|&)$/i;
const AUXILIARY = /^(?:can|could|will|would|shall|should|may|might|must|do|does|did|have|has|had)$/i;
const COPULA = /^(?:is|are|was|were|be|been)$/i;
const GET_PASSIVE = /^(?:get|gets|got|gotten|getting)$/i;
// Existing solution cues supply semantic frames, not proximity-based matches.
const DESCRIPTION = /^(?:provides?|offers?|includes?|contains?|helps?|automates?|maps?|turns?|connects?|works?|uses?|delivers?)$/i;
const RELATIONAL = /^(?:works?|helps?|connects?|turns?)$/i;
const RELATIONAL_COMPLEMENT = /^(?:with|by|through|for|in|on|at|without|into|to)$/i;
const REPORTING = /^(?:say(?:s|ing)?|said|tell(?:s|ing)?|told|report(?:s|ed|ing)?|explain(?:s|ed|ing)?|confirm(?:s|ed|ing)?|not(?:e[sd]?|ing)|stat(?:e[sd]?|ing)|claim(?:s|ed|ing)?|mention(?:s|ed|ing)?)$/i;
const PRODUCT = /^(?:products?|programs?|courses?|curricul(?:um|a)|modules?|services?|features?|tools?|platforms?|methods?|systems?|frameworks?|process(?:es)?|playbooks?|workflows?)$/i;
const OFFER = /^(?:offers?|solutions?|packages?)$/i;
const TIME_MEASURE = /^(?:time|seconds?|minutes?|hours?|days?|weeks?|months?|quarters?|years?)$/i;

// Explicit valency frames retain special control/content relationships. They
// are not an admission list: other verbs can establish operation evidence from
// their lexical semantic classes and the types/attachment of their arguments.
const PREDICATE_FRAMES: readonly PredicateFrame[] = [
  { forms: /^(?:ask(?:s|ed|ing)?|encourag(?:e[sd]?|ing)|invit(?:e[sd]?|ing)|advis(?:e[sd]?|ing)|tell(?:s|ing)?|told|persuad(?:e[sd]?|ing)|urg(?:e[sd]?|ing)|requir(?:e[sd]?|ing)|forc(?:e[sd]?|ing))$/i, role: "interaction", control: "object" },
  { forms: /^(?:allow(?:s|ed|ing)?|enabl(?:e[sd]?|ing)|permit(?:s|ted|ting)?|help(?:s|ed|ing)?|teach(?:es|ing)?|taught)$/i, role: "operation", control: "object" },
  { forms: /^(?:build(?:s|ing)?|built|design(?:s|ed|ing)?|organiz(?:e[sd]?|ing)|structur(?:e[sd]?|ing)|configur(?:e[sd]?|ing)|compos(?:e[sd]?|ing)|bas(?:e[sd]?|ing)|creat(?:e[sd]?|ing)|mak(?:e[sd]?|ing)|made)$/i, role: "construction", control: "subject", prepositions: /^(?:around|on|from|of|with|into)$/i },
  { forms: /^(?:consist(?:s|ed|ing)?)$/i, role: "composition", prepositions: /^of$/i },
  { forms: /^(?:compris(?:e[sd]?|ing)|includ(?:e[sd]?|ing)|contain(?:s|ed|ing)?)$/i, role: "composition" },
  { forms: /^(?:have|has|had|having)$/i, role: "possession" },
  { forms: /^(?:cost(?:s|ing)?|pric(?:e[sd]?|ing)|charg(?:e[sd]?|ing)|retail(?:s|ed|ing)?)$/i, role: "price" },
  { forms: /^(?:us(?:e[sd]?|ing)|appl(?:y|ies|ied|ying)|employ(?:s|ed|ing)?)$/i, role: "method", control: "subject" },
  { forms: /^work(?:s|ed|ing)?$/i, role: "operation", control: "subject", intransitive: true },
  { forms: /^(?:provid(?:e[sd]?|ing)|offer(?:s|ed|ing)?|deliver(?:s|ed|ing)?)$/i, role: "operation", control: "subject", provision: true },
  { forms: /^(?:automat(?:e[sd]?|ing)|map(?:s|ped|ping)?|turn(?:s|ed|ing)?|connect(?:s|ed|ing)?|rout(?:e[sd]?|ing)|schedul(?:e[sd]?|ing)|maintain(?:s|ed|ing)?)$/i, role: "operation", control: "subject" },
  { forms: /^(?:plan(?:s|ned|ning)?|tr(?:y|ies|ied|ying)|aim(?:s|ed|ing)?|decid(?:e[sd]?|ing)|intend(?:s|ed|ing)?)$/i, role: "interaction", control: "subject" },
  { forms: REPORTING, role: "report" },
];

const CONTENT_HEAD = /^(?:lessons?|exercises?|coaching|training|practice|guidance|resources?|sessions?|assessments?|support|instructions?|activities|activity)$/i;
const AUTHORITY_HEAD = /^(?:awards?|honou?rs?|accolades?|reviews?|testimonials?|fans?|alumni|followers?|subscribers?|endorsements?|recognition|reputation)$/i;
const CURRENCY_UNIT = /^(?:dollars?|pounds?|euros?|rupees?|usd|gbp|eur|inr)$/i;

// Identity roles constrain possessive/affiliation relations. They do not make
// a person an author or a noun an offer without structural grounding.
const ORGANIZATION_ROLE = /^(?:compan(?:y|ies)|organizations?|organisations?|firms?|agenc(?:y|ies)|business(?:es)?|teams?|staff|workforces?)$/i;
const COMPANY_PERSON_ROLE = /^(?:founders?|co-founders?|owners?|co-owners?|employees?|directors?|executives?|officers?|engineers?|developers?|managers?|ceos?|ctos?)$/i;
const CUSTOMER_ROLE = /^(?:clients?|customers?|students?|graduates?|users?|members?)$/i;
const FOREIGN_ROLE = /^(?:competitors?|rivals?)$/i;
type Grounding = "page" | "external" | "unresolved";

const predicateFrame = (verb: Token): PredicateFrame | undefined => PREDICATE_FRAMES.find((frame) => frame.forms.test(verb.word));

function lexicalSenses(token: Token): ReadonlySet<string> {
  const word = token.word.replace(/['’]s$|['’]$/g, "");
  const bases = new Set([word, verbBases[word], word.replace(/ies$/, "y"), word.replace(/es$/, ""),
    word.replace(/s$/, ""), word.replace(/ed$/, ""), word.replace(/d$/, ""),
    word.replace(/ing$/, ""), word.replace(/ing$/, "e"), word.replace(/([b-df-hj-np-tv-z])\1(?:ed|ing)$/, "$1")]);
  const names = new Set<string>();
  for (const base of bases) {
    if (!base) continue;
    const id = semanticWordIds[base];
    if (typeof id !== "number") continue;
    for (const sense of semanticWordSenses[id] ?? []) names.add(semanticSenseNames[sense]);
  }
  return names;
}

function tokensFor(text: string): Token[] {
  const tokens: Token[] = [];
  const quotes: Array<{ close: string; context: SpeechContext }> = [];
  for (const match of text.matchAll(/[\p{L}\p{N}\p{Sc}%]+(?:[-/'’][\p{L}\p{N}]+)*(?:['’])?|[,;&()\[\].!?:\n]|["“”‘’']/gu)) {
    let raw = match[0];
    if (/^["“”‘’']$/.test(raw)) {
      if (quotes.at(-1)?.close === raw) quotes.pop();
      else quotes.push({ close: raw === "“" ? "”" : raw === "‘" ? "’" : raw,
        context: { parent: quotes.at(-1)?.context } });
      continue;
    }
    const quote = quotes.at(-1);
    const following = text.slice(match.index + match[0].length).trimStart().match(/^[\p{L}]+/u)?.[0].toLowerCase();
    // A trailing apostrophe can be a plural possessor only when another
    // nominal head can follow it. A coordinator/determiner/pronoun instead
    // restores the enclosing quotation context, including after plural words.
    const possessor = /s['’]$/i.test(raw) && following &&
      !COORDINATOR.test(following) && !DETERMINER.test(following) && !PRONOUN.test(following) &&
      !PREPOSITION.test(following) && !COPULA.test(following) && !AUXILIARY.test(following);
    const closing = quote && /['’]$/.test(raw) && raw.endsWith(quote.close) && !possessor;
    if (closing) raw = raw.slice(0, -1);
    const word = raw.toLowerCase();
    tokens.push({ text: raw, word, classes: englishWordClasses[word.replace(/['’]s$|['’]$/g, "")] ?? [], speech: quote?.context });
    if (closing) quotes.pop();
  }
  return tokens;
}

const hasClass = (token: Token | undefined, pattern: RegExp): boolean =>
  token !== undefined && token.classes.some((tag) => pattern.test(tag));
const isAdverb = (token: Token): boolean => hasClass(token, /^RB/) || token.word === "not";
const isPredicateAdverb = (token: Token): boolean => isAdverb(token) &&
  !PREPOSITION.test(token.word) && !DETERMINER.test(token.word) &&
  !PRONOUN.test(token.word) && !COORDINATOR.test(token.word) && !hasClass(token, /^(?:NN|JJ)/);
const isPossessor = (token: Token): boolean => /['’]s$|['’]$/.test(token.word);
const isPunctuation = (token: Token): boolean => /^[,;&()\[\]]$/.test(token.word);
function lexicalVerb(word: string): boolean {
  const id = semanticWordIds[word];
  return typeof id === "number" && (semanticWordSenses[id] ?? []).some((sense) => semanticSenseNames[sense].startsWith("verb."));
}
function inflectedVerb(token: Token): boolean {
  // Regular inflection is a candidate only when its base is a dictionary verb;
  // suffix spelling alone never establishes a predicate or an adjective.
  const bases = [token.word.replace(/ies$/, "y"), token.word.replace(/es$/, ""), token.word.replace(/s$/, "")];
  return bases.some((base) => base !== token.word &&
    ((englishWordClasses[base] ?? []).includes("VB") || lexicalVerb(base)));
}
const isFinite = (token: Token): boolean => {
  if (COPULA.test(token.word) || AUXILIARY.test(token.word)) return true;
  if (PREPOSITION.test(token.word) || DETERMINER.test(token.word) || PRONOUN.test(token.word) ||
      COORDINATOR.test(token.word) || isPossessor(token)) return false;
  return DESCRIPTION.test(token.word) || hasClass(token, /^(?:VB|VBP|VBZ|VBD)$/) || inflectedVerb(token) || lexicalVerb(token.word);
};
const isRelative = (token: Token | undefined): boolean => hasClass(token, /^(?:WDT|WP\$?|WRB)$/);
const isPlural = (head: Token): boolean => hasClass(head, /^NNS$/) ||
  /^(?:products|programs|courses|curricula|modules|services|features|tools|platforms|methods|systems|frameworks|processes|playbooks|workflows|we|you|they)$/i.test(head.word);

function completeNominal(tokens: Token[], head: Token, possessors: NominalSpan[] = [],
  modifiers: NominalSpan["modifiers"] = [], conjuncts: NominalSpan["conjuncts"] = []): NominalSpan {
  let number: NominalSpan["number"] = isPlural(head) ? "plural" : "singular";
  for (const conjunct of conjuncts) {
    number = /^(?:and|&)$/i.test(conjunct.marker.word) ? "plural" : conjunct.span.number;
  }
  return { tokens, head, possessors, modifiers, conjuncts, number };
}

/** A noun phrase has a head independent of its possessors and PP heads. */
function nominalSpan(tokens: Token[]): NominalSpan | undefined {
  const material = tokens.filter((token) => !/^[,()[\]]$/.test(token.word));
  if (!material.length) return undefined;
  let head: Token | undefined;
  const possessors: NominalSpan[] = [];
  const modifiers: NominalSpan["modifiers"] = [];
  let determined = false;
  for (let index = 0; index < material.length; index += 1) {
    const token = material[index];
    if (PREPOSITION.test(token.word)) {
      if (!head) return undefined;
      // An infinitival purpose complement does not change the nominal head.
      if (token.word === "to" && material[index + 1] && isFinite(material[index + 1])) {
        return completeNominal(tokens, head, possessors, modifiers);
      }
      const modifier = nominalSpan(material.slice(index + 1));
      if (!modifier) return undefined;
      modifiers.push({ kind: "prepositional", marker: token, span: modifier });
      return completeNominal(tokens, head, possessors, modifiers);
    }
    // Reduced passive modifiers belong to the NP, not its main VP.
    if (head && hasClass(token, /^VBN$/) && material[index + 1]?.word === "by") {
      const modifier = nominalSpan(material.slice(index + 2));
      if (!modifier) return undefined;
      modifiers.push({ kind: "reduced-relative", marker: token, span: modifier });
      return completeNominal(tokens, head, possessors, modifiers);
    }
    if (/^(?:and|or|&)$/i.test(token.word)) {
      if (!head) return undefined;
      const conjunct = nominalSpan(material.slice(index + 1));
      if (!conjunct) return undefined;
      return completeNominal(tokens, head, possessors, modifiers, [{ marker: token, span: conjunct }]);
    }
    if (DETERMINER.test(token.word)) {
      if (head || determined) return undefined;
      determined = true;
      continue;
    }
    // Cardinal quantifiers modify the following head; they do not prevent a
    // complete subject (and its product object) from being resolved.
    if (hasClass(token, /^CD$/) && material[index + 1] && !PREPOSITION.test(material[index + 1].word)) continue;
    if (isPossessor(token)) {
      possessors.push(completeNominal(material.slice(0, index + 1), token, [...possessors]));
      head = undefined;
      determined = false;
      continue;
    }
    if (PRONOUN.test(token.word)) {
      if (head || determined) return undefined;
      head = token;
      continue;
    }
    if (AUXILIARY.test(token.word) || COPULA.test(token.word)) return undefined;
    if (isAdverb(token) && !hasClass(token, /^NN/)) continue;
    if (hasClass(token, /^(?:JJ|VBN|VBG)/) && !hasClass(token, /^NN/)) continue;
    if (token.classes.length && !hasClass(token, /^(?:NN|JJ)/) && !/^\d/.test(token.word)) return undefined;
    if (hasClass(token, /^JJ/) && !hasClass(token, /^NN/)) continue;
    if (isPunctuation(token)) return undefined;
    // Unknown dictionary entries may be nominal heads (e.g. new compounds),
    // but never independently establish a finite verb.
    head = token;
  }
  return head ? completeNominal(tokens, head, possessors, modifiers) : undefined;
}

/** Complete NP alternatives precede agreement; PP coordination can attach to
 * either the modifier or the whole subject. The finite predicate resolves the
 * grammatical number, rather than silently using the first head's number. */
function subjectSpans(tokens: Token[]): NominalSpan[] {
  const nominal = nominalSpan(tokens);
  const spans = nominal ? [nominal] : [];
  for (let index = 1; index < tokens.length; index += 1) {
    if (!/^(?:and|or|&)$/i.test(tokens[index].word) ||
        !tokens.slice(0, index).some((token) => PREPOSITION.test(token.word))) continue;
    const rightStart = tokens[index + 1];
    if (!rightStart || !(DETERMINER.test(rightStart.word) || PRONOUN.test(rightStart.word) || isPossessor(rightStart))) continue;
    const left = nominalSpan(tokens.slice(0, index));
    const right = nominalSpan(tokens.slice(index + 1));
    if (left && right) spans.push(completeNominal(tokens, left.head, left.possessors, left.modifiers,
      [...left.conjuncts, { marker: tokens[index], span: right }]));
  }
  return spans;
}

function complementMaterial(tokens: Token[]): Token[] {
  const end = tokens.findIndex((token, index) => {
    if (token.word !== "," && !COORDINATOR.test(token.word)) return false;
    let start = index + 1;
    while (tokens[start] && (tokens[start].word === "," || COORDINATOR.test(tokens[start].word))) start += 1;
    let finish = start;
    while (tokens[finish] && tokens[finish].word !== "," && !COORDINATOR.test(tokens[finish].word)) finish += 1;
    const right = tokens.slice(start, finish);
    if (!right.length || !nominalSpan(right)) return true;
    // A determined/quantified NP continues the argument list. Otherwise an
    // independently licensed finite VP supplies a predicate boundary instead.
    if (DETERMINER.test(right[0].word) || isPossessor(right[0]) || hasClass(right[0], /^CD$/)) return false;
    if (!isFinite(right[0]) || right.length === 1) return false;
    if (PREPOSITION.test(right[1].word)) return RELATIONAL.test(right[0].word);
    return nominalSpan(right.slice(1)) !== undefined || right.slice(1).every(isAdverb);
  });
  let material = tokens.slice(0, end < 0 ? undefined : end);
  // Frequency and duration phrases attach to a VP outside its object. Resolve
  // them before considering a noun reading of an ambiguous action token.
  const temporalStart = material.findIndex((token, index) => {
    const tail = material.slice(index);
    const measured = tail.some((item) => TIME_MEASURE.test(item.word));
    return measured && (/^(?:each|every|this|that|last|next)$/i.test(token.word) ||
      isAdverb(tail.at(-1)!));
  });
  if (temporalStart >= 0) material = material.slice(0, temporalStart);
  return material;
}

function nominalComplementSpans(tokens: Token[]): NominalSpan[] {
  const material = complementMaterial(tokens);
  const spans: NominalSpan[] = [];
  // Keep the complete NP as well as grammatical NP + adjunct alternatives.
  // Lexical ambiguity can add an alternative, never delete a valid noun head.
  for (let end = material.length; end > 0; end -= 1) {
    const nominal = nominalSpan(material.slice(0, end));
    if (nominal) spans.push(nominal);
    if (!isAdverb(material[end - 1])) break;
  }
  return spans;
}

function singleObjectSpan(tokens: Token[]): NominalSpan | undefined {
  let material = complementMaterial(tokens);
  while (material.length > 1 && isAdverb(material.at(-1)!)) {
    const nominal = nominalSpan(material.slice(0, -1));
    if (!nominal || (hasClass(material.at(-1), /^NN/) &&
        !hasClass(nominal.head, /^NN/) && !PRODUCT.test(nominal.head.word))) break;
    material = material.slice(0, -1);
  }
  if (!material.length || PREPOSITION.test(material[0].word)) return undefined;
  // An unanchored adverbial reading cannot establish an object merely because
  // the dictionary also lists a noun reading (daily/weekly, for example).
  if (!DETERMINER.test(material[0].word) && !isPossessor(material[0]) && isAdverb(material[0]) &&
      (!hasClass(material[0], /^JJ/) || material.length === 1 || PREPOSITION.test(material[1].word))) return undefined;
  if (PRONOUN.test(material[0].word)) return nominalSpan(material.slice(0, 1));
  const complete = nominalSpan(material);
  if (complete) return complete;
  // A bare object can control a following infinitive/complement VP ("helps
  // teams reach buyers"). That VP does not become part of the object's NP.
  for (let index = 1; index < material.length; index += 1) {
    if (isFinite(material[index]) && !hasClass(material[index], /^NN/)) {
      const object = nominalSpan(material.slice(0, index));
      if (object) return object;
    }
  }
  return undefined;
}

function objectSpan(tokens: Token[]): NominalSpan | undefined {
  const material = complementMaterial(tokens);
  const members: Array<{ marker?: Token; nominal: NominalSpan }> = [];
  let start = 0;
  let marker: Token | undefined;
  for (let end = 0; end <= material.length; end += 1) {
    if (end < material.length && material[end].word !== "," && !COORDINATOR.test(material[end].word)) continue;
    if (end > start) {
      const nominal = singleObjectSpan(material.slice(start, end));
      if (!nominal) return singleObjectSpan(material);
      members.push({ marker, nominal });
    }
    marker = material[end];
    start = end + 1;
  }
  if (!members.length) return undefined;
  const first = members[0].nominal;
  if (members.length === 1) return first;
  return completeNominal(material, first.head, first.possessors, first.modifiers,
    [...first.conjuncts, ...members.slice(1).map((member) => ({ marker: member.marker!, span: member.nominal }))]);
}

function argumentMembers(nominal: NominalSpan): NominalSpan[] {
  if (!nominal.conjuncts.length) return [nominal];
  const marker = nominal.conjuncts[0].marker;
  const end = nominal.tokens.indexOf(marker);
  const own = { ...nominal, tokens: end < 0 ? nominal.tokens : nominal.tokens.slice(0, end), conjuncts: [] };
  return [own, ...nominal.conjuncts.flatMap((conjunct) => argumentMembers(conjunct.span))];
}

function agrees(subject: NominalSpan, verb: Token): boolean {
  if (COPULA.test(verb.word) || AUXILIARY.test(verb.word) || hasClass(verb, /^VBD$/)) return true;
  if (hasClass(verb, /^VBZ$/) || inflectedVerb(verb)) return subject.number === "singular";
  if (DESCRIPTION.test(verb.word)) return /s$/.test(verb.word) === (subject.number === "singular");
  return isFinite(verb) && subject.number === "plural";
}

/** Layer A: parse VP syntax and its direct/governed complements. No role or
 * product inference occurs here; an intransitive VP is still a valid VP. */
function parsePredicate(tokens: Token[], index: number, infinitive = false): Predicate | undefined {
  let verb = tokens[index];
  if (!verb || !isFinite(verb)) return undefined;
  const auxiliaries: Token[] = [];
  let voice: Predicate["voice"] = "active";
  let next = index + 1;
  while (tokens[next] && isPredicateAdverb(tokens[next])) next += 1;
  // Resolve the whole auxiliary chain before exposing a lexical predicate.
  // Nominal complements (including participial modifiers) stay nominal.
  while (tokens[next] && (AUXILIARY.test(verb.word) || COPULA.test(verb.word) || GET_PASSIVE.test(verb.word))) {
    const nominalPossession = /^(?:have|has|had)$/i.test(verb.word) && hasClass(tokens[next], /^JJ/) &&
      tokens[next + 1] && !DETERMINER.test(tokens[next + 1].word) && !PRONOUN.test(tokens[next + 1].word) &&
      !PREPOSITION.test(tokens[next + 1].word) && nominalSpan(complementMaterial(tokens.slice(next))) !== undefined;
    const participle = hasClass(tokens[next], /^(?:VBN|VBG)$/) &&
      [...lexicalSenses(tokens[next])].some((sense) => sense.startsWith("verb."));
    const passive = (COPULA.test(verb.word) || GET_PASSIVE.test(verb.word)) && hasClass(tokens[next], /^VBN$/) &&
      (GET_PASSIVE.test(verb.word) || (tokens[next + 1] &&
        (PREPOSITION.test(tokens[next + 1].word) || DETERMINER.test(tokens[next + 1].word) ||
          PRONOUN.test(tokens[next + 1].word) || hasClass(tokens[next + 1], /^RP$/))));
    const progressive = COPULA.test(verb.word) && hasClass(tokens[next], /^VBG$/) && participle;
    if (nominalPossession || (GET_PASSIVE.test(verb.word) ? !passive : COPULA.test(verb.word) ?
      !passive && !progressive : !isFinite(tokens[next]) && !participle)) break;
    auxiliaries.push(verb);
    if (passive) voice = "passive";
    index = next;
    verb = tokens[index];
    next = index + 1;
    while (tokens[next] && isPredicateAdverb(tokens[next])) next += 1;
  }
  if (!auxiliaries.length && hasClass(verb, /^VBN$/) && tokens[index + 1]?.word === "by") return undefined;
  const particles: Token[] = [];
  let argumentStart = next;
  while (tokens[argumentStart] && hasClass(tokens[argumentStart], /^RP$/) &&
      !PRONOUN.test(tokens[argumentStart].word) && !DETERMINER.test(tokens[argumentStart].word) &&
      !COORDINATOR.test(tokens[argumentStart].word) &&
      (!PREPOSITION.test(tokens[argumentStart].word) || PREPOSITION.test(tokens[argumentStart + 1]?.word ?? ""))) {
    particles.push(tokens[argumentStart]);
    argumentStart += 1;
  }
  let complement = tokens.slice(argumentStart);
  const agentAt = voice === "passive" ? complement.findIndex((token) => token.word === "by") : -1;
  const passiveAgent = agentAt >= 0 ? objectSpan(complement.slice(agentAt + 1)) : undefined;
  if (agentAt > 0 && passiveAgent) complement = complement.slice(0, agentAt);
  const copular = COPULA.test(verb.word);
  const nominalComplements = copular ? nominalComplementSpans(complement) : undefined;
  const object = copular ? nominalComplements?.[0] : objectSpan(complement);
  const marker = complement[0];
  const nominal = marker && PREPOSITION.test(marker.word) ? objectSpan(complement.slice(1)) : undefined;
  const governed = marker && nominal ? { marker, nominal } : undefined;
  return { verb, complement, object, copular, nominalComplements, auxiliaries, voice,
    form: infinitive ? "infinitive" : "finite", governed, particles, passiveAgent };
}

/** Layer B: resolve subject/number and nominal protection independently of
 * whether the parsed predicate will later count as solution evidence. */
function attributePredicate(predicate: Predicate, subject: NominalSpan | undefined,
  attribution: AttributedPredicate["attribution"], governor?: Token): AttributedPredicate | undefined {
  if (!subject) return { ...predicate, attribution: "unresolved", governor };
  const finiteHead = predicate.auxiliaries[0] ?? predicate.verb;
  if (predicate.form === "finite" && !agrees(subject, finiteHead)) return undefined;
  const relational = RELATIONAL.test(predicate.verb.word) && predicate.governed &&
    RELATIONAL_COMPLEMENT.test(predicate.governed.marker.word);
  const material = complementMaterial(predicate.complement);
  const intransitive = predicateFrame(predicate.verb)?.intransitive === true && material.every(isAdverb);
  const content = predicate.complement.filter((token) => !isPunctuation(token));
  if (content[0]?.word === "that") content.shift();
  const clausal = REPORTING.test(predicate.verb.word) && (content[0]?.speech !== undefined || content.some((token, index) =>
    index > 0 && isFinite(token) && nominalSpan(content.slice(0, index)) !== undefined));
  if (subject.modifiers.length && hasClass(predicate.verb, /^NN/) && !predicate.copular && !relational && !intransitive && !clausal) {
    if (!predicate.object || (!DETERMINER.test(predicate.complement[0].word) && !PRONOUN.test(predicate.complement[0].word) &&
        isFinite(predicate.complement[0]) && predicate.complement[1] &&
        !PREPOSITION.test(predicate.complement[1].word) && !isAdverb(predicate.complement[1]))) return undefined;
  }
  const speech = subject.head.speech;
  if (speech && /^(?:we|i|us|me)$/i.test(subject.head.word)) {
    // Agreement belongs to the quoted pronoun; eligibility belongs to its
    // speaker. Direct-speech "we" is not automatically the page author.
    return { ...predicate, grammaticalSubject: subject, subject: speech.speaker,
      attribution: speech.speaker ? "quoted-speaker" : "unresolved", governor };
  }
  return { ...predicate, subject, grammaticalSubject: subject, attribution, governor };
}

function predicateAt(tokens: Token[], index: number, subject: NominalSpan, infinitive = false): AttributedPredicate | undefined {
  const parsed = parsePredicate(tokens, index, infinitive);
  return parsed && attributePredicate(parsed, subject, "matrix");
}

function infinitiveController(governor: AttributedPredicate): { subject?: NominalSpan; attribution: AttributedPredicate["attribution"] } {
  const control = predicateFrame(governor.verb)?.control;
  if (control === "object" && governor.voice === "active") {
    return { subject: governor.object, attribution: governor.object ? "object-control" : "unresolved" };
  }
  if (control === "subject" || (control === "object" && governor.voice === "passive")) {
    const subject = control === "subject" && governor.voice === "passive" && governor.passiveAgent ?
      governor.passiveAgent : governor.grammaticalSubject ?? governor.subject;
    return { subject, attribution: subject ? "subject-control" : "unresolved" };
  }
  return { attribution: "unresolved" };
}

function predicateSequence(tokens: Token[], index: number, subject: NominalSpan,
  infinitive = false): AttributedPredicate[] {
  const predicate = predicateAt(tokens, index, subject, infinitive);
  if (!predicate) return [];
  const predicates = [predicate];
  let governing = predicate;
  for (let next = index + 1; next < tokens.length; next += 1) {
    const coordinated = COORDINATOR.test(tokens[next].word) || tokens[next].word === ",";
    const infinitival = tokens[next].word === "to";
    if (!coordinated && !infinitival) continue;
    let at = next + 1;
    while (tokens[at] && (isAdverb(tokens[at]) || COORDINATOR.test(tokens[at].word))) at += 1;
    if (!tokens[at]) continue;
    const nonfinite = infinitival || governing.form === "infinitive" || governing.auxiliaries.length > 0;
    const parsed = parsePredicate(tokens, at, nonfinite);
    if (!parsed) continue;
    const controller = infinitival ? infinitiveController(governing) :
      { subject: governing.grammaticalSubject ?? governing.subject, attribution: governing.attribution };
    const attached = attributePredicate(parsed, controller.subject, controller.attribution,
      infinitival ? governing.verb : governing.governor);
    if (attached && !predicates.some((existing) => existing.verb === attached.verb)) {
      predicates.push(attached);
      governing = attached;
    }
  }
  // Share an object only within the same controlled VP, never across a new
  // infinitival subject. This also handles implicit-subject imperatives.
  for (let at = predicates.length - 2; at >= 0; at -= 1) {
    const current = predicates[at];
    const following = predicates[at + 1];
    if (!current.object && current.subject === following.subject &&
        /^(?:and|or|,)$/i.test(current.complement[0]?.word ?? "")) current.object = following.object;
  }
  return predicates;
}

/** Identify a complete subject before attributing any predicate to it. */
function identifyClause(scope: ClauseScope): ClauseAnalysis | undefined {
  const tokens = scope.tokens;
  for (let index = 1; index < tokens.length; index += 1) {
    if (!isFinite(tokens[index])) continue;
    // A participial adjective inside an unfinished possessor is not a main
    // predicate. Resolve the full nominal chain instead of treating a possible
    // noun reading of an earlier adjective as a completed subject.
    if (hasClass(tokens[index], /^VBN$/) &&
        !tokens.slice(0, index).some((token) => hasClass(token, /^NN/) && !hasClass(token, /^(?:JJ|VBN)/)) &&
        tokens.slice(index + 1).some(isPossessor)) continue;
    const subject = subjectSpans(tokens.slice(0, index)).find((span) => predicateAt(tokens, index, span));
    if (!subject) continue;
    const predicates = predicateSequence(tokens, index, subject);
    for (const attached of predicates) {
      if (REPORTING.test(attached.verb.word)) attached.clausalObject = scope.children.some((child) =>
        child.kind === "embedded" && identifyClause(child) !== undefined);
    }
    return { subject, predicates };
  }
  if (scope.inheritedSubject && scope.antecedent) {
    const subject = scope.antecedent;
    let index = 0;
    while (tokens[index] && isAdverb(tokens[index])) index += 1;
    const predicates = tokens[index] ? predicateSequence(tokens, index, subject) : [];
    if (predicates.length) return { subject, predicates };
  }
  return undefined;
}

function relativeAntecedent(scope: ClauseScope, tail: Token[] = []): NominalSpan | undefined {
  const clause = identifyClause(scope);
  let nominal = nominalSpan(scope.tokens) || clause?.predicates.at(-1)?.object;
  // A relative at the end of a PP attaches to that PP's nominal constituent,
  // not a nearby product in an enclosing possessor or subject span.
  while (nominal?.modifiers.at(-1)?.kind === "prepositional") nominal = nominal.modifiers.at(-1)!.span;
  if (nominal?.conjuncts.length) {
    let nearest = nominal.conjuncts.at(-1)!.span;
    while (nearest.conjuncts.length) nearest = nearest.conjuncts.at(-1)!.span;
    const at = predicateStart(tail);
    // Agreement distinguishes a relative modifying the last argument from a
    // relative modifying the whole coordinated constituent.
    if (tail[at] && predicateAt(tail, at, nearest) && !predicateAt(tail, at, nominal)) nominal = nearest;
  }
  return nominal;
}

function predicateStart(tokens: Token[]): number {
  let index = 0;
  while (tokens[index] && (isAdverb(tokens[index]) || COORDINATOR.test(tokens[index].word))) index += 1;
  return index;
}

function hasPredicateComplement(predicate: Predicate): boolean {
  return predicate.object !== undefined || predicate.governed !== undefined;
}

function isCompletePredicate(predicate: Predicate): boolean {
  const material = complementMaterial(predicate.complement);
  return predicate.object !== undefined || predicate.governed !== undefined ||
    (predicate.copular && Boolean(predicate.nominalComplements?.length)) ||
    material.every(isAdverb);
}

/** Check the whole VP list and the pending parent scopes before accepting a
 * comma as a close. An inner relative cannot consume predicates its still-
 * unfinished outer relative needs in order to restore the main clause. */
function continuesPredicateList(scope: ClauseScope, remaining: Token[], parents: ClauseScope[]): boolean {
  const analysis = identifyClause(scope);
  if (!analysis) return false;
  const pending = [...parents].reverse().filter((parent) => !identifyClause(parent));
  const boundaries = remaining.flatMap((token, index) => token.word === "," ? [index] : []);
  boundaries.push(remaining.length);
  for (const boundary of boundaries) {
    const continuation = remaining.slice(0, boundary);
    const at = predicateStart(continuation);
    const predicates = continuation[at] ? predicateSequence(continuation, at, analysis.subject) : [];
    if (!predicates.length || !predicates.every(isCompletePredicate)) continue;
    // A final coordinator licenses the comma-separated predicate list. A
    // single VP without a coordinator can simply be the parent predicate.
    const linked = COORDINATOR.test(continuation[0]?.word ?? "") || predicates.some((predicate, index) => index > 0 &&
      continuation.slice(continuation.indexOf(predicates[index - 1].verb), continuation.indexOf(predicate.verb))
        .some((token) => COORDINATOR.test(token.word)));
    if (!linked) continue;
    let tail = remaining.slice(boundary + 1);
    let restored = true;
    for (const parent of pending) {
      const end = tail.findIndex((token) => token.word === ",");
      const segment = tail.slice(0, end < 0 ? undefined : end);
      const start = predicateStart(segment);
      if (!segment[start] || !subjectSpans(parent.tokens).some((subject) => {
        const predicate = predicateAt(segment, start, subject);
        return predicate && (predicate.copular || hasPredicateComplement(predicate));
      })) {
        restored = false;
        break;
      }
      tail = end < 0 ? [] : tail.slice(end + 1);
    }
    if (restored) return true;
  }
  return false;
}

/** Bind speech before collecting evidence, including trailing/inverted
 * attributions. A conflicting or absent attribution remains unresolved. */
function bindQuotedSpeakers(tokens: Token[]): void {
  const contexts = [...new Set(tokens.flatMap((token) => token.speech ? [token.speech] : []))];
  for (const context of contexts) {
    const start = tokens.findIndex((token) => token.speech === context);
    let end = tokens.length - 1;
    while (tokens[end].speech !== context) end -= 1;
    const surrounding = context.parent;
    let before = start;
    while (before > 0 && tokens[before - 1].speech === surrounding && !/^[.!?;\n]$/.test(tokens[before - 1].word)) before -= 1;
    let after = end + 1;
    while (after < tokens.length && tokens[after].speech === surrounding && !/^[.!?;\n]$/.test(tokens[after].word)) after += 1;
    const reporters: NominalSpan[] = [];
    for (const [material, trailing] of [[tokens.slice(before, start), false], [tokens.slice(end + 1, after), true]] as const) {
      const words = material.filter((token) => !isPunctuation(token));
      for (let at = 0; at < words.length; at += 1) {
        if (!REPORTING.test(words[at].word)) continue;
        const subject = subjectSpans(words.slice(0, at)).find((span) => agrees(span, words[at])) ??
          (trailing && at === 0 ? subjectSpans(words.slice(1)).find((span) => agrees(span, words[at])) : undefined);
        if (subject) reporters.push(subject);
      }
    }
    const identities = new Set(reporters.map((reporter) => reporter.tokens.map((token) => token.word).join(" ")));
    context.speaker = identities.size === 1 ? reporters[0] : undefined;
  }
}

/**
 * Build a tree before looking for solution evidence. Each recursive relative
 * owns its commas; a comma closes that scope only after its own VP is complete.
 * Parent tokens exclude child tokens, so nested predicates cannot leak upward.
 */
function buildScope(source: Token[], kind: ClauseScope["kind"], depth = 0,
  antecedent?: NominalSpan, inheritedSubject = false, stopAtClose = false, parents: ClauseScope[] = []): { scope: ClauseScope; consumed: number } {
  const scope: ClauseScope = { kind, tokens: [], children: [], antecedent, inheritedSubject };
  if (depth > 32) return { scope, consumed: source.length };
  // A leading subordinator can contain a complete subject/VP independently
  // of the main clause. Grammar on both sides, rather than a comma alone,
  // licenses the split. Unresolved subordinate assertion scope is not promoted.
  if (hasClass(source[0], /^(?:IN|WRB)$/) && !DETERMINER.test(source[0].word)) {
    for (let boundary = 1; boundary < source.length; boundary += 1) {
      if (source[boundary].word !== ",") continue;
      const child = buildScope(source.slice(1, boundary), "subordinate", depth + 1);
      const main = buildScope(source.slice(boundary + 1), kind, depth + 1, antecedent, inheritedSubject, stopAtClose, parents);
      if (identifyClause(child.scope) && identifyClause(main.scope)) {
        main.scope.children.unshift(child.scope);
        return { scope: main.scope, consumed: source.length };
      }
    }
  }
  for (let index = 0; index < source.length; index += 1) {
    const token = source[index];
    if (index === 0 && kind === "embedded" && hasClass(token, /^WRB$/)) continue;
    if (stopAtClose && antecedent && isFinite(token) &&
        scope.tokens.length && !COORDINATOR.test(scope.tokens.at(-1)!.word) && scope.tokens.at(-1)!.word !== "," &&
        identifyClause(scope)) {
      const parentSubject = antecedent;
      const parentPredicate = predicateAt(source, index, parentSubject);
      // A restrictive relative can close at a separately licensed parent VP,
      // without punctuation. Neither a nominal object nor an unfinished child
      // clause supplies such a boundary.
      if (parentPredicate && (parentPredicate.copular || hasPredicateComplement(parentPredicate))) {
        return { scope, consumed: index };
      }
    }
    if (token.word === "," && isRelative(source[index + 1])) {
      // Leave the separator to the relative's own recursive scope.
      continue;
    }
    if (isRelative(token) && scope.tokens.length && token.word !== "that") {
      const parentHead = relativeAntecedent(scope, source.slice(index + 1));
      const inherited = !hasClass(token, /^(?:WP\$|WRB)$/);
      const child = buildScope(source.slice(index + 1), "relative", depth + 1, parentHead, inherited, true, [...parents, scope]);
      child.scope.relativeMarker = token;
      scope.children.push(child.scope);
      index += child.consumed;
      continue;
    }
    // A content-taking verb licenses a provisional embedded scope. A nominal
    // report object will remain without a subject/VP and contributes nothing.
    // A reporting VP may need its content clause to disambiguate a nominal
    // reading after a modified subject. Inspect that complement before
    // deciding whether to open the embedded scope, rather than accepting an
    // unfinished reporting token or dropping the subject's PP attachment.
    const attachedReportingPredicate = identifyClause({ ...scope, tokens: [...scope.tokens, token,
      ...(REPORTING.test(token.word) ? source.slice(index + 1) : [])] })
      ?.predicates.find((predicate) => predicate.verb === token);
    if (attachedReportingPredicate && (REPORTING.test(token.word) ||
        (source[index + 1]?.word === "that" && isFinite(token)))) {
      let start = index + 1;
      if (/^(?:to)$/i.test(source[start]?.word ?? "")) start += 1;
      if (/^(?:me|us|you|him|her|them)$/i.test(source[start]?.word ?? "")) start += 1;
      if (source[start]?.word === "that") start += 1;
      const child = buildScope(source.slice(start), "embedded", depth + 1,
        scope.inheritedSubject ? scope.antecedent : undefined, scope.inheritedSubject, stopAtClose, [...parents, scope]);
      if (identifyClause(child.scope)) {
        scope.tokens.push(token);
        scope.children.push(child.scope);
        return { scope, consumed: start + child.consumed };
      }
      // No embedded subject/VP: retain the nominal object in this clause.
      // In particular, a demonstrative determiner is not a complementizer.
    }
    if (token.word === "that" && scope.tokens.length) {
      const parentHead = relativeAntecedent(scope, source.slice(index + 1));
      const child = buildScope(source.slice(index + 1), "relative", depth + 1, parentHead, true, true, [...parents, scope]);
      if (identifyClause(child.scope)) {
        child.scope.relativeMarker = token;
        scope.children.push(child.scope);
        index += child.consumed;
        continue;
      }
    }
    const currentClause = COORDINATOR.test(token.word) ? identifyClause(scope) : undefined;
    if (currentClause) {
      // Distinguish another finite clause with its own complete subject from
      // an NP conjunct or a coordinated VP retaining the current controller.
      const tail = source.slice(index + 1);
      const at = predicateStart(tail);
      const continuation = tail[at] && predicateAt(tail, at, currentClause.subject);
      if (!continuation || !isCompletePredicate(continuation)) {
        const child = buildScope(tail, kind, depth + 1, undefined, false, stopAtClose, parents);
        if (identifyClause(child.scope)) {
          scope.children.push(child.scope);
          return { scope, consumed: index + 1 + child.consumed };
        }
      }
    }
    if (token.word === "," && identifyClause(scope)) {
      if (stopAtClose) {
        if (!continuesPredicateList(scope, source.slice(index + 1), parents)) return { scope, consumed: index + 1 };
        scope.tokens.push(token);
        continue;
      }
      // Only a syntactically complete new subject/VP starts another main
      // clause; commas inside adjective/PP modifiers are retained.
      let start = index + 1;
      while (source[start] && COORDINATOR.test(source[start].word)) start += 1;
      const tail = source.slice(start);
      const at = predicateStart(tail);
      const current = identifyClause(scope)!;
      const continuation = tail[at] && predicateAt(tail, at, current.subject);
      if (continuation && isCompletePredicate(continuation)) {
        scope.tokens.push(token);
        continue;
      }
      const child = buildScope(source.slice(start), "main", depth + 1, undefined, false, false, parents);
      if (identifyClause(child.scope)) {
        scope.children.push(child.scope);
        return { scope, consumed: source.length };
      }
    }
    scope.tokens.push(token);
  }
  return { scope, consumed: source.length };
}

function isContents(span: NominalSpan): boolean {
  return PRODUCT.test(span.head.word) || OFFER.test(span.head.word) || CONTENT_HEAD.test(span.head.word) ||
    span.conjuncts.some((conjunct) => isContents(conjunct.span));
}

function monetaryOnly(predicate: Predicate): boolean {
  const material = complementMaterial(predicate.complement);
  const currency = material.some((token) => /\p{Sc}/u.test(token.word) || CURRENCY_UNIT.test(token.word));
  return currency && material.every((token) => /\p{Sc}|^\d/u.test(token.word) ||
    CURRENCY_UNIT.test(token.word) || hasClass(token, /^CD$/) || DETERMINER.test(token.word) ||
    TIME_MEASURE.test(token.word) || isAdverb(token) || /^(?:per|from|at|for)$/i.test(token.word));
}

function financialNominal(nominal: NominalSpan): boolean {
  const senses = [...lexicalSenses(nominal.head)].filter((sense) => sense.startsWith("noun."));
  if (!senses.includes("noun.possession")) return false;
  const service = CONTENT_HEAD.test(nominal.head.word) && senses.some((sense) =>
    /^noun\.(?:act|artifact|cognition|communication)$/.test(sense));
  const consideration = nominal.modifiers.some((modifier) => modifier.kind === "prepositional" &&
    /^(?:for|at)$/i.test(modifier.marker.word) && modifier.span.tokens.some((token) =>
      /\p{Sc}/u.test(token.word) || CURRENCY_UNIT.test(token.word)));
  // A service with a separate price consideration is still service content.
  // A financial head (fee/payment) or an amount OF financial support is not.
  if (service && consideration) return false;
  const measuredMoney = nominal.tokens.some((token) => /\p{Sc}/u.test(token.word) || CURRENCY_UNIT.test(token.word));
  // A financial head governs the amount even when modifiers intervene or the
  // amount is in an "of" complement. Currency need not be the nominal head.
  const informationOrArtifact = senses.some((sense) => /^noun\.(?:artifact|cognition|communication)$/.test(sense));
  return measuredMoney || (!service && !informationOrArtifact) || senses.every((sense) => sense === "noun.possession");
}

function quantifiedResult(predicate: Predicate): boolean {
  const argument = predicate.object;
  if (!argument) return false;
  const verbs = lexicalSenses(predicate.verb);
  const nouns = lexicalSenses(argument.head);
  const quantified = (nominal: NominalSpan) => nominal.tokens.some((token) =>
    /^\d/.test(token.word) || /\p{Sc}/u.test(token.word) || hasClass(token, /^CD$/));
  const delta = argument.modifiers.some((modifier) => modifier.kind === "prepositional" && modifier.marker.word === "by" &&
    modifier.span.tokens.some((token) => /^\d/.test(token.word) || hasClass(token, /^CD$/)));
  const scalar = [...nouns].some((sense) => /^noun\.(?:attribute|quantity|state|possession|relation|feeling)$/.test(sense));
  const measuredActivity = [...nouns].some((sense) => /^noun\.(?:act|event|group)$/.test(sense));
  const material = [...nouns].some((sense) => /^noun\.(?:artifact|object|substance)$/.test(sense));
  // A measured change in an abstract value/activity is result evidence, even
  // if the lexicon also allows a communication sense for its nominal head.
  // Physical/information processing still needs its own functional role.
  if (delta && verbs.has("verb.change") && (scalar || measuredActivity) && !material) return true;
  // Creating a quantified financial value is a result claim. Processing or
  // calculating a charge is a function, as is creating an invoice/document:
  // preserve those process/information roles instead of treating all amounts
  // in a product sentence as proof or price.
  const value = nouns.has("noun.possession") &&
    ![...nouns].some((sense) => /^noun\.(?:act|artifact|cognition|communication)$/.test(sense));
  const amount = argument.modifiers.some((modifier) => modifier.kind === "prepositional" &&
    /^(?:of|at)$/i.test(modifier.marker.word) && quantified(modifier.span));
  return value && amount && verbs.has("verb.creation") && !verbs.has("verb.cognition");
}

function passiveParticipant(predicate: Predicate, argument: NominalSpan): "instrument" | "agent" | "state-change" | "unresolved" {
  const head = argument.head.word.replace(/['’]s$|['’]$/g, "");
  const nouns = lexicalSenses(argument.head);
  if (ORGANIZATION_ROLE.test(head) || COMPANY_PERSON_ROLE.test(head) || CUSTOMER_ROLE.test(head) || FOREIGN_ROLE.test(head) ||
      (nouns.has("noun.person") && !nouns.has("noun.artifact"))) return "agent";
  const verbs = lexicalSenses(predicate.verb);
  // A passive patient undergoing a change is not thereby defined by the
  // replacement/causing participant. Instrumental evidence needs an actual
  // energy/creation relationship, rather than any physical verb class.
  if (verbs.has("verb.change") && !verbs.has("verb.consumption") && !verbs.has("verb.creation")) return "state-change";
  if (verbs.has("verb.consumption") || verbs.has("verb.creation")) return "instrument";
  return "unresolved";
}

function inferredFunctionRole(predicate: Predicate): PredicateRole {
  const argument = predicate.object ?? predicate.governed?.nominal;
  if (!argument || AUTHORITY_HEAD.test(argument.head.word)) return "unknown";
  const verbSenses = lexicalSenses(predicate.verb);
  const nounSenses = lexicalSenses(argument.head);
  const person = nounSenses.has("noun.person") && ![...nounSenses].some((sense) =>
    /^noun\.(?:artifact|cognition|communication|group)$/.test(sense));
  // Open lexical classes support a PROCESS + material/information relationship;
  // finite syntax alone or a product mentioned anywhere in the clause cannot.
  const process = [...verbSenses].some((sense) => /^verb\.(?:body|change|cognition|communication|consumption|contact|creation|motion|perception)$/.test(sense));
  const material = [...nounSenses].some((sense) => /^noun\.(?:act|artifact|cognition|communication|event|group|object|process|quantity|relation|state|substance|possession)$/.test(sense)) ||
    isContents(argument);
  if (person) return "unknown";
  if (predicate.voice === "passive" && predicate.governed) {
    return passiveParticipant(predicate, argument) === "instrument" && material ? "definition" : "unknown";
  }
  // Possession-class verbs can describe information storage/transfer. A
  // financial or social-result argument cannot establish that reading.
  const information = [...nounSenses].some((sense) => /^noun\.(?:artifact|cognition|communication|group)$/.test(sense));
  const transfer = verbSenses.has("verb.possession") && information && !financialNominal(argument);
  if (financialNominal(argument) && !verbSenses.has("verb.cognition")) return "unknown";
  // A communication received from another actor can be endorsement, input,
  // or mere possession. Those broad senses do not establish a function.
  // Without a resolved valency frame or a disambiguating particle, skip the
  // ambiguous receipt/transfer rather than promoting it to an operation.
  if (!predicate.particles.length && verbSenses.has("verb.possession") && verbSenses.has("verb.stative") &&
      nounSenses.has("noun.communication") && !nounSenses.has("noun.artifact") && !nounSenses.has("noun.cognition")) return "unknown";
  return material && (process || transfer) ? "operation" : "unknown";
}

/** Layer C: semantic role is evaluated from a parsed verb frame and its actual
 * arguments. POS/finite agreement alone never supplies a solution role. */
function singleArgumentRole(predicate: Predicate, subject?: NominalSpan): PredicateRole {
  const frame = predicateFrame(predicate.verb);
  if (monetaryOnly(predicate)) return frame?.role === "price" || predicate.copular ? "price" : "proof";
  if (quantifiedResult(predicate)) return "proof";
  const argument = predicate.object ?? predicate.governed?.nominal;
  if (argument && financialNominal(argument) &&
      (predicate.copular || frame?.role === "composition" || frame?.role === "possession" || frame?.provision)) return "price";
  if (predicate.copular) {
    const definition = (predicate.nominalComplements ?? []).some((object) => {
      const determined = DETERMINER.test(object.tokens[0].word) || object.possessors.length > 0;
      return (determined || (subject?.number === "plural" && object.number === "plural")) &&
        (PRODUCT.test(object.head.word) || OFFER.test(object.head.word));
    });
    return definition ? "definition" : "unknown";
  }
  if (frame?.role === "price") return "price";
  if (argument && AUTHORITY_HEAD.test(argument.head.word) &&
      frame?.role !== "operation" && frame?.role !== "method") return "proof";
  if (!frame) return inferredFunctionRole(predicate);
  if (frame.role === "interaction") return "interaction";
  if (frame.role === "report") {
    return /^explain/i.test(predicate.verb.word) && predicate.clausalObject ? "definition" : "report";
  }
  if (frame.role === "possession") return argument && isContents(argument) ? "composition" : "unknown";
  if (frame.role === "composition") {
    const contents = frame.prepositions ? predicate.governed && frame.prepositions.test(predicate.governed.marker.word) &&
      predicate.governed.nominal : predicate.object;
    return contents && !AUTHORITY_HEAD.test(contents.head.word) ? "composition" : "unknown";
  }
  if (frame.role === "construction") {
    if (predicate.governed && frame.prepositions?.test(predicate.governed.marker.word) &&
        isContents(predicate.governed.nominal)) return "definition";
    return predicate.object ? "operation" : "unknown";
  }
  if (frame.role === "method") return predicate.object ? "method" : "unknown";
  if (frame.provision && argument && !isContents(argument)) {
    const senses = lexicalSenses(argument.head);
    const content = senses.has("noun.artifact") || senses.has("noun.cognition") || senses.has("noun.process") ||
      (senses.has("noun.act") && ![...senses].some((sense) => /^noun\.(?:communication|event|state|person)$/.test(sense)));
    // Provision of an abstract result/endorsement is not a resolved service
    // or mechanism just because its controller is the page's product.
    if (!content) return "unknown";
  }
  const relational = RELATIONAL.test(predicate.verb.word) && predicate.governed &&
    RELATIONAL_COMPLEMENT.test(predicate.governed.marker.word);
  const intransitive = frame.intransitive === true && complementMaterial(predicate.complement).every(isAdverb);
  return predicate.object || relational || intransitive ? "operation" : "unknown";
}

function predicateRole(predicate: Predicate, subject?: NominalSpan): PredicateRole {
  const nominal = predicate.object ?? predicate.governed?.nominal;
  if (!nominal || !nominal.conjuncts.length) return singleArgumentRole(predicate, subject);
  // Classify each coordinated argument in its own scope. A financial first
  // member must neither erase a later mechanism nor contaminate its amount.
  const roles = argumentMembers(nominal).map((member) => singleArgumentRole({ ...predicate,
    object: predicate.object ? member : undefined,
    governed: predicate.governed ? { ...predicate.governed, nominal: member } : undefined,
    complement: predicate.object ? member.tokens : [predicate.governed!.marker, ...member.tokens],
    nominalComplements: predicate.copular ? [member] : predicate.nominalComplements,
  }, subject));
  return roles.find(isSolutionRole) ?? roles.find((role) => role !== "unknown") ?? "unknown";
}

const isSolutionRole = (role: PredicateRole): role is SolutionRole =>
  role === "definition" || role === "composition" || role === "operation" || role === "method";

function identityHead(nominal: NominalSpan): string {
  return nominal.head.word.replace(/['’]s$|['’]$/g, "");
}

function foreignOwner(owner: NominalSpan): boolean {
  return FOREIGN_ROLE.test(identityHead(owner)) || owner.possessors.some(foreignOwner) ||
    owner.modifiers.some((modifier) => modifier.kind === "prepositional" && modifier.marker.word === "of" && foreignOwner(modifier.span));
}

function foreignReference(nominal: NominalSpan): boolean {
  return nominal.possessors.some(foreignOwner) || nominal.modifiers.some((modifier) =>
    modifier.kind === "prepositional" && modifier.marker.word === "of" && foreignOwner(modifier.span));
}

function actorGrounding(actor: NominalSpan, seen: Set<NominalSpan> = new Set()): Grounding {
  if (seen.has(actor)) return "unresolved";
  seen.add(actor);
  const head = identityHead(actor);
  if (FOREIGN_ROLE.test(head) || CUSTOMER_ROLE.test(head) || foreignReference(actor)) return "external";
  if (/^(?:we|i|us|me)$/i.test(head)) {
    return actor.head.speech ? actor.head.speech.speaker && actorGrounding(actor.head.speech.speaker, seen) || "unresolved" : "page";
  }
  const entity = lexicalSenses(actor.head);
  if (!ORGANIZATION_ROLE.test(head) && !COMPANY_PERSON_ROLE.test(head) && !PRODUCT.test(head) &&
      !entity.has("noun.person") && !entity.has("noun.group")) return "unresolved";
  if (actor.possessors.length) {
    // Possessors bind before a leading "our": our customer's founder belongs
    // to the customer, while our company's founder is a company speaker.
    return actorGrounding(actor.possessors.at(-1)!, seen);
  }
  const beforeHead = actor.tokens.slice(0, actor.tokens.indexOf(actor.head));
  const ownership = beforeHead.find((token) => /^(?:our|my)$/i.test(token.word));
  if (ownership) {
    return ownership.speech ? ownership.speech.speaker && actorGrounding(ownership.speech.speaker, seen) || "unresolved" : "page";
  }
  for (const modifier of actor.modifiers) {
    if (modifier.kind === "prepositional" && /^(?:of|from|at)$/i.test(modifier.marker.word) &&
        ORGANIZATION_ROLE.test(identityHead(modifier.span))) return actorGrounding(modifier.span, seen);
  }
  return "unresolved";
}

function ownerGrounding(owner: NominalSpan): Grounding {
  const actor = actorGrounding(owner);
  if (actor !== "unresolved") return actor;
  if (owner.possessors.length) return ownerGrounding(owner.possessors.at(-1)!);
  const prefix = owner.tokens.slice(0, owner.tokens.indexOf(owner.head));
  const ownership = prefix.find((token) => /^(?:our|my)$/i.test(token.word));
  if (ownership) return ownership.speech ? ownership.speech.speaker && actorGrounding(ownership.speech.speaker) || "unresolved" : "page";
  return "unresolved";
}

/** Only parsed ownership relations participate here. A builder/author in a
 * different reduced relative (for example "designed by") is not an owner. */
function hasExplicitExternalOwnership(nominal: NominalSpan): boolean {
  const owners = [...nominal.possessors, ...nominal.modifiers.filter((modifier) =>
    (modifier.kind === "prepositional" && modifier.marker.word === "of") ||
    (modifier.kind === "reduced-relative" && /^(?:own(?:s|ed|ing)?|possess(?:es|ed|ing)?)$/i.test(modifier.marker.word)),
  ).map((modifier) => modifier.span)];
  return owners.some(explicitOwnerIsExternal);
}

function explicitOwnerIsExternal(owner: NominalSpan): boolean {
  if (hasExplicitExternalOwnership(owner)) return true;
  const grounding = ownerGrounding(owner);
  if (grounding === "external") return true;
  const prefix = owner.tokens.slice(0, owner.tokens.indexOf(owner.head));
  const role = [...prefix.map((token) => token.word), identityHead(owner)].join(" ");
  if (/\b(?:third|3rd)\s*(?:-\s*)?part(?:y|ies)\b/i.test(role)) return true;
  // "Our other company" retains its established page ownership. In an
  // unresolved owner NP, an explicit distinct/external entity does not.
  if (grounding === "page") return false;
  const senses = lexicalSenses(owner.head);
  const entity = ORGANIZATION_ROLE.test(identityHead(owner)) || COMPANY_PERSON_ROLE.test(identityHead(owner)) ||
    senses.has("noun.person") || senses.has("noun.group");
  return entity && prefix.some((token) => /^(?:another|other|different|external)$/i.test(token.word));
}

function attachedRelatives(product: NominalSpan, scope: ClauseScope): ClauseScope[] {
  return scope.children.flatMap((child) => [
    ...(child.kind === "relative" && child.antecedent?.head === product.head ? [child] : []),
    ...attachedRelatives(product, child),
  ]);
}

function hasExternalRelativeOwner(product: NominalSpan, scope: ClauseScope): boolean {
  return attachedRelatives(product, scope).some((relative) => {
    const clause = identifyClause(relative);
    if (!clause) return false;
    return clause.predicates.some((predicate) => {
      if (/^(?:own(?:s|ed|ing)?|possess(?:es|ed|ing)?)$/i.test(predicate.verb.word)) {
        if (predicate.voice === "passive" && predicate.subject?.head === product.head && predicate.passiveAgent) {
          return explicitOwnerIsExternal(predicate.passiveAgent);
        }
        // An explicit relative subject owns the antecedent in an object gap,
        // rather than owning some other object mentioned inside the relative.
        if (predicate.voice === "active" && relative.inheritedSubject && !predicate.object &&
            predicate.subject && predicate.subject.head !== product.head) return explicitOwnerIsExternal(predicate.subject);
      }
      return relative.relativeMarker?.word === "whose" && /^(?:owners?|proprietors?|possessors?)$/i.test(clause.subject.head.word) &&
        predicate.copular && predicate.object !== undefined && explicitOwnerIsExternal(predicate.object);
    });
  });
}

function productGrounding(product: NominalSpan, methodOwner?: NominalSpan, scope?: ClauseScope): Grounding {
  if (foreignReference(product) || hasExplicitExternalOwnership(product) ||
      (scope && hasExternalRelativeOwner(product, scope))) return "external";
  if (product.possessors.length) return ownerGrounding(product.possessors.at(-1)!);
  const speech = product.head.speech;
  const prefix = product.tokens.slice(0, product.tokens.indexOf(product.head));
  if (prefix.some((token) => /^(?:our|my)$/i.test(token.word))) return actorGrounding(product);
  if (prefix.some((token) => /^(?:their|his|her|its)$/i.test(token.word))) return "external";
  if (prefix.some((token) => token.word === "your")) {
    if (!speech?.speaker) return "unresolved";
    const speaker = actorGrounding(speech.speaker);
    return speaker === "external" ? "page" : speaker === "page" ? "external" : "unresolved";
  }
  for (const modifier of product.modifiers) {
    if (modifier.kind === "prepositional" && modifier.marker.word === "of") {
      const grounding = actorGrounding(modifier.span);
      if (grounding !== "unresolved") return grounding;
    }
  }
  // Resolve an author-method relationship here, with the complete controller
  // and semantic context already available. Explicit owners never fall back
  // to the page, and an unresolved grounding result is final.
  if (methodOwner && actorGrounding(methodOwner) === "page" &&
      !product.modifiers.some((modifier) => modifier.marker.word === "of")) return "page";
  return "unresolved";
}

/** A heading supplies referential context, never solution evidence. An
 * unowned noun needs an explicit offered-to-visitor relation; adjacency alone
 * cannot establish ownership, and explicit third-party owners take precedence. */
function headingMechanismContext(text: string): MechanismContext | undefined {
  const tokens = tokensFor(text);
  if (tokens.some((token) => token.speech || /^[.!?;:\n]$/.test(token.word))) return undefined;
  const referent = nominalSpan(tokens);
  if (!referent || AUTHORITY_HEAD.test(referent.head.word)) return undefined;
  if (hasExplicitExternalOwnership(referent)) return undefined;
  const senses = lexicalSenses(referent.head);
  if (!PRODUCT.test(referent.head.word) && !OFFER.test(referent.head.word) &&
      !senses.has("noun.artifact") && !senses.has("noun.process")) return undefined;
  const owner = ownerGrounding(referent);
  if (owner === "page") return { referent, ownership: "page", basis: "explicit-owner" };
  const prefix = referent.tokens.slice(0, referent.tokens.indexOf(referent.head));
  if (owner === "external" || referent.possessors.length || foreignReference(referent) ||
      prefix.some((token) => /^(?:your|their|his|her|its)$/i.test(token.word))) return undefined;
  const recipient = referent.modifiers.find((modifier) => modifier.kind === "prepositional" && modifier.marker.word === "for");
  if (!recipient) return undefined;
  const audience = recipient.span;
  const audiencePrefix = audience.tokens.slice(0, audience.tokens.indexOf(audience.head));
  const visitor = audience.head.word === "you" || audiencePrefix.some((token) => token.word === "your");
  const audienceSenses = lexicalSenses(audience.head);
  const offeredToVisitor = visitor && !audience.possessors.length && !foreignReference(audience) &&
    (PRONOUN.test(audience.head.word) || PRODUCT.test(audience.head.word) || OFFER.test(audience.head.word) ||
      audienceSenses.has("noun.group") || audienceSenses.has("noun.person"));
  return offeredToVisitor ? { referent, ownership: "page", basis: "offered-to-visitor" } : undefined;
}

/** Bind only a description's own clauses/coordinated clauses. Relative and
 * reporting children retain their subjects and cannot borrow a product actor. */
function omittedBuilderScope(tokens: Token[], context: MechanismContext): ClauseScope | undefined {
  for (let start = 1; start < tokens.length - 2; start += 1) {
    if (isRelative(tokens[start]) || tokens[start].word === "that") continue;
    const antecedent = nominalSpan(tokens.slice(0, start));
    if (!antecedent || antecedent.modifiers.length || (!PRODUCT.test(antecedent.head.word) &&
        !OFFER.test(antecedent.head.word) && antecedent.head.word !== context.referent.head.word)) continue;
    for (let finish = start + 2; finish < tokens.length; finish += 1) {
      const relative = buildScope(tokens.slice(start, finish), "relative", 1, antecedent).scope;
      const builder = identifyClause(relative);
      if (!builder || !builder.predicates.length || !builder.predicates.every((predicate) =>
        predicateFrame(predicate.verb)?.role === "construction" && predicate.voice === "active" &&
        predicate.form === "finite" && !predicate.object && !predicate.governed)) continue;
      const parent = buildScope([...tokens.slice(0, start), ...tokens.slice(finish)], "main").scope;
      const main = identifyClause(parent);
      if (!main || main.subject.head !== antecedent.head || !main.predicates.some((predicate) =>
          predicate.verb === tokens[finish] && isCompletePredicate(predicate))) continue;
      relative.relativeObjectGap = true;
      parent.children.unshift(relative);
      return parent;
    }
  }
  return undefined;
}

function mechanismDescriptionScope(tokens: Token[], context: MechanismContext): ClauseScope {
  const material = tokens[0]?.word === "how" ? tokens.slice(1) : tokens;
  const boundary = material.findIndex((token, index) => index > 0 && token.word === "how" &&
    (COORDINATOR.test(material[index - 1].word) || material[index - 1].word === ","));
  const left = boundary < 0 ? material : material.slice(0, boundary).filter((token, index, all) =>
    index !== all.length - 1 || !COORDINATOR.test(token.word));
  const scope = omittedBuilderScope(left, context) ?? buildScope(left, "main").scope;
  const bind = (clause: ClauseScope) => {
    clause.mechanismContext = context;
    for (const child of clause.children) if (child.kind === "main") bind(child);
  };
  bind(scope);
  if (boundary >= 0) scope.children.push(mechanismDescriptionScope(material.slice(boundary), context));
  return scope;
}

function functionComponent(subject: NominalSpan): boolean {
  const subjects = [subject, ...subject.conjuncts.flatMap((conjunct) => argumentMembers(conjunct.span))];
  if (subjects.some((span) => {
    const head = identityHead(span);
    const senses = lexicalSenses(span.head);
    const explicitOwner = span.possessors.length || span.tokens.slice(0, span.tokens.indexOf(span.head))
      .some((token) => /^(?:your|their|his|her|its)$/i.test(token.word));
    return CUSTOMER_ROLE.test(head) || FOREIGN_ROLE.test(head) || ORGANIZATION_ROLE.test(head) ||
      COMPANY_PERSON_ROLE.test(head) || foreignReference(span) || explicitOwner ||
      (senses.has("noun.person") && ![...senses].some((sense) => /^noun\.(?:artifact|cognition|communication|object|substance)$/.test(sense)));
  })) return false;
  return subjects.some((span) => [...lexicalSenses(span.head)].some((sense) =>
    /^noun\.(?:artifact|cognition|communication|object|process|quantity|substance)$/.test(sense)));
}

function mechanismController(candidate: ScopedCandidate): ControlledCandidate | undefined {
  const context = candidate.scope.mechanismContext;
  const { predicate } = candidate;
  const subject = predicate.subject;
  if (!context || !subject || predicate.verb.speech || predicate.attribution !== "matrix") return undefined;
  // A named passive agent is authoritative; a heading must not replace a
  // client/competitor controller or reinterpret a testimonial's agency.
  if (predicate.voice === "passive" && predicate.passiveAgent) return undefined;
  // Resolve ownership before lending heading context, including owners in
  // "of" complements and coordinated subjects. External ownership is final;
  // already page-grounded subjects retain their own ordinary evidence path.
  const subjects = [subject, ...subject.conjuncts.flatMap((conjunct) => argumentMembers(conjunct.span))];
  if (subjects.some((span) => productGrounding(span, undefined, candidate.scope) !== "unresolved")) return undefined;
  // A non-author builder does not establish that an unowned product is the
  // page's offer. Explicit page ownership remains independent of its builder.
  if (subjects.some((span) => ownerGrounding(span) !== "page" && (
    span.modifiers.some((modifier) => modifier.kind === "reduced-relative" &&
      predicateFrame(modifier.marker)?.role === "construction" && actorGrounding(modifier.span) !== "page") ||
    attachedRelatives(span, candidate.scope).some((relative) => {
      const clause = identifyClause(relative);
      return clause?.predicates.some((predicate) => predicateFrame(predicate.verb)?.role === "construction" &&
        ((predicate.voice === "passive" && predicate.subject?.head === span.head && predicate.passiveAgent &&
          actorGrounding(predicate.passiveAgent) !== "page") ||
         (predicate.voice === "active" && (relative.inheritedSubject || relative.relativeObjectGap) && !predicate.object &&
          predicate.subject?.head !== span.head && actorGrounding(clause.subject) !== "page")));
    })
  ))) return undefined;
  const reference = subject.head.word === "it" || subject.head.word === context.referent.head.word;
  if (!reference && !functionComponent(subject)) return undefined;
  if (reference && (subject.possessors.length || foreignReference(subject) ||
      subject.tokens.slice(0, subject.tokens.indexOf(subject.head)).some((token) => /^(?:your|their|his|her|its)$/i.test(token.word)))) return undefined;
  const active = predicate.voice === "passive" ? { ...predicate, subject: context.referent,
    object: subject, voice: "active" as const, complement: subject.tokens } : predicate;
  return { ...candidate, actor: context.referent, predicate: active,
    mechanismBinding: { context, subject, relation: predicate.voice === "passive" ? "passive-patient" :
      reference ? "subject-reference" : "component-function" } };
}

/** Candidate discovery has no acceptance authority, including imperatives.
 * A successful nominal parse blocks the former relational-fragment fallback. */
function scopedCandidates(scope: ClauseScope): ScopedCandidate[] {
  if (scope.kind === "subordinate") return [];
  const analysis = identifyClause(scope);
  let candidates: ScopedCandidate[] = analysis ? analysis.predicates.map((predicate) => ({ scope, predicate, origin: "clause" })) : [];
  if (!analysis && scope.kind === "main" && scope.tokens[0] && DESCRIPTION.test(scope.tokens[0].word) && !nominalSpan(scope.tokens)) {
    const visitor = completeNominal([], { text: "", word: "you", classes: ["PRP"] });
    candidates = predicateSequence(scope.tokens, 0, visitor).map((predicate) => ({ scope, predicate, origin: "imperative" }));
  }
  return [...candidates, ...scope.children.flatMap(scopedCandidates)];
}

function resolveController(candidate: ScopedCandidate): ControlledCandidate | undefined {
  const { predicate } = candidate;
  if (!predicate.subject || predicate.attribution === "unresolved" ||
      (predicate.verb.speech && !predicate.verb.speech.speaker)) return undefined;
  const contextual = mechanismController(candidate);
  if (contextual) return contextual;
  if (predicate.voice !== "passive") return { ...candidate, actor: predicate.subject };
  const agent = predicate.passiveAgent;
  if (!agent) {
    // A product's resolved construction frame can describe its mechanism
    // without naming its builder. Other missing passive actors stay unresolved.
    return predicateFrame(predicate.verb)?.role === "construction" ? { ...candidate, actor: predicate.subject } : undefined;
  }
  const participation = passiveParticipant(predicate, agent);
  const productAgent = PRODUCT.test(agent.head.word) && !PRODUCT.test(predicate.subject.head.word);
  if (participation === "instrument" && !productAgent) return { ...candidate, actor: predicate.subject };
  if (participation !== "agent" && !productAgent) return undefined;
  // Resolve the active semantic relationship before role classification. In a
  // passive, the by-actor performs the lexical action on the grammatical subject.
  const active = { ...predicate, subject: agent, object: predicate.subject,
    voice: "active" as const, governed: undefined, passiveAgent: undefined,
    complement: predicate.subject.tokens, copular: false };
  return { ...candidate, actor: agent, predicate: active };
}

function resolveLexicalPredicate(candidate: ControlledCandidate): PredicateCandidate | undefined {
  const predicate = candidate.predicate;
  if (!predicate.copular && !predicateFrame(predicate.verb) &&
      ![...lexicalSenses(predicate.verb)].some((sense) => sense.startsWith("verb."))) return undefined;
  if (COPULA.test(predicate.verb.word) && !predicate.copular) return undefined;
  return { ...candidate, lexicalPredicate: predicate };
}

function resolveArguments(candidate: PredicateCandidate): ArgumentCandidate | undefined {
  const predicate = candidate.lexicalPredicate;
  const arguments_ = predicate.copular ? predicate.nominalComplements ?? [] :
    predicate.object ? argumentMembers(predicate.object) : predicate.governed ? argumentMembers(predicate.governed.nominal) : [];
  const intransitive = predicateFrame(predicate.verb)?.intransitive === true &&
    complementMaterial(predicate.complement).every(isAdverb);
  if (!arguments_.length && !intransitive) return undefined;
  return { ...candidate, arguments: arguments_, intransitive };
}

function resolveSemanticRole(candidate: ArgumentCandidate): RoleCandidate | undefined {
  // An isolated/intransitive claim can be grammatical without introducing a
  // function. No later grounding stage may manufacture the missing content.
  if (!candidate.arguments.length) return undefined;
  const role = predicateRole(candidate.lexicalPredicate, candidate.actor);
  return isSolutionRole(role) ? { ...candidate, role } : undefined;
}

function productReferences(span: NominalSpan): NominalSpan[] {
  return [...(PRODUCT.test(span.head.word) || OFFER.test(span.head.word) ? [span] : []),
    // Only partitive/provenance/instrument relations support a method's
    // product reference. Incidental subject matter and target/price PPs do not.
    ...span.modifiers.flatMap((modifier) => /^(?:of|from|with|by|through|via)$/i.test(modifier.marker.word) ? productReferences(modifier.span) : []),
    ...span.conjuncts.flatMap((conjunct) => productReferences(conjunct.span))];
}

function groundReferent(candidate: RoleCandidate): GroundedCandidate | undefined {
  if (candidate.mechanismBinding) {
    const { context } = candidate.mechanismBinding;
    return { ...candidate, referent: context.referent, ownership: context.ownership };
  }
  // Only subject heads/conjuncts can be product actors; a product inside a
  // client's PP modifier or possessor does not control the predicate.
  const actors = [candidate.actor, ...candidate.actor.conjuncts.flatMap((conjunct) => argumentMembers(conjunct.span))];
  const productActor = actors.find((actor) => (PRODUCT.test(actor.head.word) || OFFER.test(actor.head.word)) && productGrounding(actor, undefined, candidate.scope) === "page");
  if (productActor) return { ...candidate, referent: productActor, ownership: "page" };
  const author = actorGrounding(candidate.actor) === "page";
  if (!author && candidate.origin !== "imperative") return undefined;
  const frame = predicateFrame(candidate.lexicalPredicate.verb);
  const methodOwner = author && (candidate.role === "method" || frame?.provision) ? candidate.actor : undefined;
  for (const reference of candidate.arguments.flatMap(productReferences)) {
    const grounding = productGrounding(reference, methodOwner, candidate.scope);
    if (grounding === "page") return { ...candidate, referent: reference, ownership: "page" };
  }
  return undefined;
}

/** Sole final acceptance boundary. Each stage consumes a resolved predecessor;
 * discovery, cue matchers and the boolean adapter cannot construct ACCEPT. */
function qualify3AEvidence(candidate: ScopedCandidate): Qualifying3AEvidence | undefined {
  if (!candidate.scope.tokens.length || candidate.scope.kind === "subordinate") return undefined;
  const controlled = resolveController(candidate);
  if (!controlled) return undefined;
  const predicate = resolveLexicalPredicate(controlled);
  if (!predicate) return undefined;
  const arguments_ = resolveArguments(predicate);
  if (!arguments_) return undefined;
  const semantic = resolveSemanticRole(arguments_);
  if (!semantic) return undefined;
  const grounded = groundReferent(semantic);
  if (!grounded) return undefined;
  return { ...grounded, qualification: "solution-introduction" };
}

/** Structured text can retain headings as complete lines inside one section.
 * Only a grounded nominal heading (not a finite clause or quoted material)
 * lends context to the next nonempty line. Context never crosses a section or
 * skips an intervening description, and supplies no accepted evidence itself. */
function inlineMechanismContexts(tokens: Token[]): ReadonlyMap<Token, MechanismContext> {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    if (token.word === "\n") lines.push([]);
    else lines.at(-1)!.push(token);
  }
  const contexts = new Map<Token, MechanismContext>();
  for (const [index, line] of lines.entries()) {
    if (!line.length || line.some((token) => token.speech)) continue;
    const context = headingMechanismContext(line.map((token) => token.text).join(" "));
    if (!context || identifyClause(buildScope(line, "main").scope)) continue;
    let following = index + 1;
    while (following < lines.length && !lines[following].length) following += 1;
    for (const token of lines[following] ?? []) contexts.set(token, context);
  }
  return contexts;
}

function solutionEvidence(text: string, mechanismContext?: MechanismContext): Qualifying3AEvidence[] {
  const tokens = tokensFor(text);
  bindQuotedSpeakers(tokens);
  const inlineContexts = inlineMechanismContexts(tokens);
  const evidence: Qualifying3AEvidence[] = [];
  let sentence: Token[] = [];
  const collect = () => {
    if (!sentence.length) return;
    const context = inlineContexts.get(sentence[0]) ?? mechanismContext;
    const scope = context ? mechanismDescriptionScope(sentence, context) : buildScope(sentence, "main").scope;
    for (const candidate of scopedCandidates(scope)) {
      const qualified = qualify3AEvidence(candidate);
      if (qualified) evidence.push(qualified);
    }
  };
  for (const [index, token] of tokens.entries()) {
    if (/^[.!?;:\n]$/.test(token.word)) {
      // A reporting colon followed by a quote keeps its speaker and speech in
      // one scope. Other sentence boundaries retain the existing behavior.
      if (token.word === ":" && tokens[index + 1]?.speech &&
          sentence.some((item) => REPORTING.test(item.word))) {
        sentence.push({ ...token, text: ",", word: "," });
        continue;
      }
      collect();
      sentence = [];
    } else sentence.push(token);
  }
  collect();
  return evidence;
}

export function containsRule3ASolutionIntroduction(text: string): boolean {
  return solutionEvidence(text).length > 0;
}

/** 3A-only section adapter. It preserves actual section boundaries and consumes
 * heading context for one description only. Neither a hero nor an unrelated
 * intervening section supplies an inherited offer context. */
export function rule3ASolutionSectionIndexes(sections: readonly { heading?: string; content: string }[]): ReadonlySet<number> {
  const result = new Set<number>();
  let pending: MechanismContext | undefined;
  for (const [index, section] of sections.entries()) {
    if (index === 0) continue;
    const heading = section.heading?.trim();
    const content = section.content.trim();
    const own = heading ? headingMechanismContext(heading) : undefined;
    const context = heading ? own : pending;
    if (solutionEvidence(`${heading ?? ""} ${content}`).length ||
        (context && (!heading || heading !== content) && solutionEvidence(content, context).length)) result.add(index);
    pending = heading && heading === content ? own : undefined;
  }
  return result;
}
