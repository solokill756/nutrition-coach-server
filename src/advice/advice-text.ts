import { type CheckWords, GAP } from "./advice-check-words";

export const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** One text in the two forms the word lists are written for. */
export type Text = { latin: string; ja: string };

export function toText(value: string): Text {
  const plain = value
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/(?<!\p{L})'|'(?!\p{L})/gu, " ")
    .replace(/[*_~"“”«»「」『』()[\]\p{Pd}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { latin: plain, ja: plain.replace(/\s/g, "") };
}

// An empty list matches nothing, not everything.
const anyOf = (patterns: string[]) => (patterns.length > 0 ? patterns.join("|") : "(?!)");
// Only Latin letters end a word: in "dinnerを" the Japanese letter does not.
export const latinPattern = (patterns: string[], flags: string) =>
  new RegExp(`(?<![\\p{Script=Latin}\\p{M}])(?:${anyOf(patterns)})(?![\\p{Script=Latin}\\p{M}])`, flags);
export const jaPattern = (patterns: string[], flags: string) => new RegExp(anyOf(patterns), flags);

export function matcher({ latin, ja, fine }: CheckWords): (text: Text) => boolean {
  const latinWords = latinPattern(latin, "u");
  const jaWords = jaPattern(ja, "u");
  if (!fine) return (text) => latinWords.test(text.latin) || jaWords.test(text.ja);
  const latinFine = latinPattern(fine.latin, "gu");
  const jaFine = jaPattern(fine.ja, "gu");
  return (text) => latinWords.test(text.latin.replace(latinFine, GAP)) || jaWords.test(text.ja.replace(jaFine, GAP));
}
