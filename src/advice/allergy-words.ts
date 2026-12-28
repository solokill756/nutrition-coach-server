// Finds foods a person is allergic to in advice text.
import { foodsMadeWith } from "../nutrition/allergen-match";
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";
import { ALLERGY_WORDS, type Words } from "./allergy-word-lists";

// Zero-width characters and soft hyphens can sit unseen inside a word.
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;
// Dash look-alikes typed in place of the long vowel mark after katakana.
const KATAKANA_DASH = /(?<=[ァ-ヺー])[-‐‑–—−―─]/g;
// Romanised Japanese: nattō, gyūdon. Vietnamese has no macrons, so none of its letters change.
const MACRONS: Record<string, string> = { ā: "a", ī: "i", ū: "u", ē: "e", ō: "o" };
// Stands in for a masked phrase. No word contains it, so the text around it cannot join up.
const BLANK = "|";

const split = (lists: (string | undefined)[], separator: RegExp) =>
  lists.flatMap((list) => (list ?? "").split(separator)).map((word) => word.trim()).filter(Boolean);

/** Katakana to hiragana, so that ちーず and チーズ compare equal. */
const toHiragana = (text: string) =>
  text.replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));

// Only Latin letters end a word: in "eggを" the Japanese letter does not.
const latinPattern = (words: string[], flags: string) =>
  new RegExp(
    `(?<![\\p{Script=Latin}\\p{M}])(?:${words.join("|").replace(/\s+/g, "[\\s\\-‐–]*")})(?:e?s)?(?![\\p{Script=Latin}\\p{M}])`,
    flags,
  );

// An empty list must match nothing.
const orNothing = (words: string[]) => (words.length > 0 ? words : ["(?!)"]);

// Written in the other kana these are ordinary speech (はむずかしい, 夜になると), so the word lists say when they are food.
const SPEECH = new Set(["ハム", "チョコ", "タルト", "なると", "おこし", "イクラ"]);
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** The products the food search takes out by what is usually in them. */
const products = (key: string) => {
  const words = foodsMadeWith(key).filter((word) => !SPEECH.has(word));
  return {
    latin: words.filter((word) => !JAPANESE.test(word)).join(","),
    // The text is searched without its spaces.
    ja: words.filter((word) => JAPANESE.test(word)).map((word) => word.replace(/\s+/g, "")).join(" "),
  };
};

const MATCHERS = new Map(
  Object.entries(ALLERGY_WORDS).map(([key, words]): [string, Words[]] => [key, [...words, products(key)]]).map(([key, sets]) => [
    key,
    {
      latin: latinPattern(split(sets.map((set) => set.latin), /,/), "u"),
      latinMask: latinPattern(orNothing(split(sets.map((set) => set.latinMask), /,/)), "gu"),
      ja: new RegExp(toHiragana(split(sets.map((set) => set.ja), /\s+/).join("|"))),
      jaExact: new RegExp(orNothing(split(sets.map((set) => set.jaExact), /\s+/)).join("|")),
      jaMask: new RegExp(orNothing(split(sets.map((set) => set.jaMask), /\s+/)).join("|"), "g"),
    },
  ]),
);

/**
 * Whether the text names a food one of the allergies reacts to. All three languages are always searched,
 * because a food name may be in another language than the text. An allergy without words here counts as named.
 */
export function mentionsAllergen(text: string, allergies: string[]): boolean {
  const normalized = text.normalize("NFKC").replace(INVISIBLE, "").toLowerCase();
  const latinText = normalized.replace(/[āīūēō]/g, (letter) => MACRONS[letter]);
  const jaText = normalized.replace(/\s+/g, "").replace(KATAKANA_DASH, "ー");
  return allergies.filter((label) => label.trim()).some((label) => {
    const matcher = MATCHERS.get(allergyLabelToKey(label) ?? "");
    if (!matcher) return true;
    // Masks run before the kana are made equal: いかが is polite speech, イカが is squid.
    const ja = jaText.replace(matcher.jaMask, BLANK);
    return (
      matcher.latin.test(latinText.replace(matcher.latinMask, BLANK)) ||
      matcher.jaExact.test(ja) ||
      matcher.ja.test(toHiragana(ja))
    );
  });
}
