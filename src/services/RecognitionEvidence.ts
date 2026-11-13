// A tag (including a high-confidence tag) is not evidence of Recognition.
// Look for a visitor describing their present situation, rather than a promise,
// seller statement, label, or invitation. Sentence/clause boundaries keep a
// seller's "we help you ..." from supplying Recognition.
const RECOGNITION_CUE = /(?:^|[,:—]\s*|\b(?:but|and)\s+)(you(?:['’]re|\s+are)\s+(?!(?:going to|about to|ready to|here\b|welcome\b|guaranteed\b))(?:(?:still|currently)\s+)?(?:not\s+)?(?:\w+ing\b|stuck\b|frustrated\b|overwhelmed\b|(?:a|an)\s+\w+)|you\s+(?:(?:still|currently|often)\s+)?(?:post|keep|struggle|feel|lose|sell|try|run|build|refresh|check|scroll|open|watch|spend|pay|work|wait|cannot|can['’]t|don['’]t)\b|your\s+(?:(?:current|present|existing)\s+)?(?:workflow|pipeline|situation|inbox|calendar|content|posts|leads|sales|business)\s+(?:is|are|keeps?|gets?|remains?)\b)/i;

export function recognitionEvidenceOffset(line: string): number {
  // A bare transactional state does not describe the visitor's situation.
  // Keep contextual uses (for example, applying for jobs without replies).
  if (/^\s*you(?:['’]re|\s+are)\s+(?:(?:still|currently)\s+)?(?:applying|booking)\s*[.!?;]?\s*$/i.test(line)) return -1;
  const match = RECOGNITION_CUE.exec(line);
  return match ? match.index + match[0].indexOf(match[1]) : -1;
}

export function hasRecognitionEvidence(content: string): boolean {
  return (content.match(/[^.!?;\n]+[.!?;]?/g) ?? [])
    .some((line) => recognitionEvidenceOffset(line.trim()) >= 0);
}
