declare module "wink-lexicon/src/lexicon.js" {
  const wordClasses: Readonly<Record<string, readonly string[] | undefined>>;
  export default wordClasses;
}

declare module "wink-lexicon/src/wn-words.js" {
  const words: Readonly<Record<string, number | undefined>>;
  export default words;
}

declare module "wink-lexicon/src/wn-word-senses.js" {
  const senses: readonly (readonly number[] | undefined)[];
  export default senses;
}

declare module "wink-lexicon/src/wn-senses.js" {
  const names: readonly string[];
  export default names;
}

declare module "wink-lexicon/src/wn-verb-exceptions.js" {
  const bases: Readonly<Record<string, string | undefined>>;
  export default bases;
}
