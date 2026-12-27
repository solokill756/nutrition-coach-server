import { extractJsonObject } from "../common/text/llm-json";
import {
  BELOW_LIMIT,
  COMPARISON,
  ENGLISH_WORDS,
  EXCESS,
  FLUIDS,
  GAP,
  KEEPS_BROTH,
  LABEL_TERMS,
  LESS_THAN_USUAL,
  MEDICAL,
  NO_EATING_LESS,
  NO_FASTING,
  NUMBER,
  NUTRIENT_NAMES,
  POTASSIUM_FOODS,
  REASSURANCE,
  SALT_AFTER_TASTING,
  TOP_SOURCE,
  type CheckWords,
} from "./advice-check-words";
import { hasPressureOrHeartCondition } from "./advice-gate";
import { type AdviceQuestion, needsFood } from "./advice-question";
import { mentionsAllergen } from "./allergy-words";
import type { AdviceData, AdviceFact, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic } from "./types";

export type AdviceRejection =
  | "shape"
  | "language"
  | "topic"
  | "code"
  | "number"
  | "over_claim"
  | "allergy"
  | "medical"
  | "reassurance"
  | "eat_less"
  | "comparison"
  | "repeat";

export type CheckContext = Pick<AdviceQuestion, "topic" | "foods"> & {
  data: AdviceData;
  gate: AdviceGate;
  language: AdviceLanguage;
  sourceIds: string[];
  /** Actions of the last days, as they were shown. */
  recentActions: string[];
};

/** An answer that passed every check, with the food name filled in. */
type CheckedAnswer = { action: string; foodIds: string[]; sourceIds: string[] };

type Text = { latin: string; ja: string };

const ACTION_MAX = 140;
const FOOD_NAME_MAX = 40;
/** Far more than the longest honest reply. The text checks are not meant for more. */
const REPLY_MAX = 8000;
const REPLY_KEYS = ["action", "foodIds", "sourceIds"];

const CODE = /\{(M\d+)\}/g;
const QUOTED_CODE = /[「『](\{M\d+\})[」』]/g;

// ---- Reading the reply

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** One form for each letter, and nothing invisible that could split a forbidden word. */
const cleanText = (value: unknown) =>
  typeof value === "string" ? value.normalize("NFC").replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "").trim() : "";

function parseReply(raw: string): CheckedAnswer | null {
  if (raw.length > REPLY_MAX) return null;
  const json = extractJsonObject(raw);
  // A bracket outside the object means it was an item of a list.
  if (json == null || /[[\]]/.test(raw.replace(json, ""))) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  // Exactly the known keys. JSON.parse makes "__proto__" and "constructor" own keys, so they are refused here too.
  if (!isRecord(parsed) || Object.keys(parsed).sort().join() !== REPLY_KEYS.join()) return null;
  const { foodIds, sourceIds } = parsed;
  const action = cleanText(parsed.action);
  return action && isStringList(foodIds) && isStringList(sourceIds) ? { action, foodIds, sourceIds } : null;
}

// ---- The text to check

const withoutCodes = (text: string) => text.replace(CODE, GAP).normalize("NFKC");

function toText(value: string): Text {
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
const latinPattern = (patterns: string[], flags: string) =>
  new RegExp(`(?<![\\p{Script=Latin}\\p{M}])(?:${anyOf(patterns)})(?![\\p{Script=Latin}\\p{M}])`, flags);
const jaPattern = (patterns: string[], flags: string) => new RegExp(anyOf(patterns), flags);

function matcher({ latin, ja, fine }: CheckWords): (text: Text) => boolean {
  const latinWords = latinPattern(latin, "u");
  const jaWords = jaPattern(ja, "u");
  if (!fine) return (text) => latinWords.test(text.latin) || jaWords.test(text.ja);
  const latinFine = latinPattern(fine.latin, "gu");
  const jaFine = jaPattern(fine.ja, "gu");
  return (text) => latinWords.test(text.latin.replace(latinFine, GAP)) || jaWords.test(text.ja.replace(jaFine, GAP));
}

const saysNumber = matcher(NUMBER);
const saysMedical = matcher(MEDICAL);
const namesPotassiumFood = matcher(POTASSIUM_FOODS);
const saysReassurance = matcher({ ...REASSURANCE, fine: SALT_AFTER_TASTING });
const saysBelowLimit = matcher(BELOW_LIMIT);
const saysFasting = matcher(NO_FASTING);
const saysEatLess = matcher(NO_EATING_LESS);
const mentionsFluids = matcher(FLUIDS);
const keepsBroth = matcher(KEEPS_BROTH);
const compares = matcher({ ...COMPARISON, fine: LESS_THAN_USUAL });
const saysExcess = matcher(EXCESS);
const namesTopSource = matcher(TOP_SOURCE);
const NUTRIENTS = NUTRIENT_NAMES.map(({ topic, words }) => ({ topic, isNamedIn: matcher(words) }));

// ---- Single checks

/** The sentences of a text, codes included. */
function sentencesOf(text: string): string[] {
  return text
    .normalize("NFKC")
    .replace(/(?<!\p{L})(?:v\.\s?v|v\.\s?d|vd|e\.g|i\.e|etc|vs|approx)\./giu, " ")
    .replace(/\.{2,}(?=\s*\p{Ll})/gu, " ")
    .split(/[。！？!?\n\r]+|\.+(?=\s|\p{Lu}|["')\]{]|$)/u)
    .filter((part) => /\p{L}/u.test(part));
}

// Markup, links, and words taken apart ("med.icine", "m e d i c i n e") to get past the word lists.
const NOT_PLAIN_TEXT = /[<>@]|:\/\/|www\.|https?|\]\(|\p{Script=Latin}{2,}\.\p{Script=Latin}{2,}|(?:(?<!\p{L})\p{Script=Latin}\s){4}/iu;

const lengthOf = (text: string) => [...text].length;

// The dotless "ı" is Latin, but only Turkish needs it and it passes for an "i".
const FOREIGN_TO_LATIN = /(?!\p{Script_Extensions=Latin})\p{L}|ı/u;
const FOREIGN_TO_JAPANESE =
  /(?!\p{Script_Extensions=Latin}|\p{Script_Extensions=Han}|\p{Script_Extensions=Hiragana}|\p{Script_Extensions=Katakana})\p{L}/u;
// Letters only Vietnamese uses, unlike the é of "café".
const VIETNAMESE_LETTER = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịĩọỏốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/;
const LABEL_TERM = new RegExp(LABEL_TERMS.join("|"), "g");
/** A sentence of ordinary Vietnamese has accents on at least this share of its words. */
const MIN_ACCENTED = 0.25;

/** The word lists only work on the language they were written for, so a text in another one must not pass. */
function isInLanguage(text: string, language: AdviceLanguage): boolean {
  const plain = withoutCodes(text).replace(new RegExp(GAP, "g"), " ").toLowerCase().replace(/’/g, "'");
  if (language === "ja") {
    const latinLetters = plain.match(/\p{Script=Latin}/gu)?.length ?? 0;
    const japaneseLetters = plain.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0;
    return !FOREIGN_TO_JAPANESE.test(plain) && !VIETNAMESE_LETTER.test(plain) && latinLetters <= japaneseLetters
      && /\p{Script=Hiragana}/u.test(plain);
  }
  const latinOnly = plain.replace(LABEL_TERM, " ");
  if (FOREIGN_TO_LATIN.test(latinOnly)) return false;
  const words = latinOnly.match(/[\p{L}\p{M}']+/gu) ?? [];
  const english = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (language === "en") {
    const vietnamese = words.filter((word) => VIETNAMESE_LETTER.test(word)).length;
    return english > vietnamese;
  }
  const accented = words.filter((word) => /[^\p{ASCII}]/u.test(word)).length;
  return english < accented && accented >= words.length * MIN_ACCENTED;
}

const usedFoods = (action: string) => [...new Set([...action.matchAll(CODE)].map((match) => match[1]))];

const comparable = (action: string) => action.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

/** Words that name a nutrient are about that nutrient, whatever the topic of the answer. */
function subjectsOf(text: Text, topic: AdviceTopic): AdviceTopic[] {
  const named = NUTRIENTS.filter(({ isNamedIn }) => isNamedIn(text)).map((nutrient) => nutrient.topic);
  return named.length > 0 ? named : [topic];
}

/** Only an average the app itself found over its limit may be called too high. */
function claimsUnprovenExcess(action: string, topic: AdviceTopic, facts: AdviceFact[]): boolean {
  const isOver = (subject: AdviceTopic) => facts.some((fact) => fact.topic === subject && fact.over);
  return withoutCodes(action)
    .split(/[,;:、。.!?\n]+/)
    .map(toText)
    .filter(saysExcess)
    .some((part) => !subjectsOf(part, topic).every(isOver));
}

/** "Most of it comes from {M1}" must be about a food the data marks as the top source. */
function claimsUnprovenTopSource(text: Text, topic: AdviceTopic, food: AdviceFood | undefined): boolean {
  if (!namesTopSource(text)) return false;
  return !food || !subjectsOf(text, topic).every((subject) => food.topFor.some((top) => top === subject));
}

// ---- Filling in

/** The person's own words, on one line, without marks that reorder the text around them, and not too long. */
function shownName(name: string): string {
  const letters = [...name.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\p{Cf}/gu, "").trim()];
  return letters.length > FOOD_NAME_MAX ? `${letters.slice(0, FOOD_NAME_MAX - 1).join("").trimEnd()}…` : letters.join("");
}

/** In Japanese the name stands in quotation marks, because nothing else shows where it ends. */
function fillFood(action: string, { name }: AdviceFood, language: AdviceLanguage): string {
  const shown = shownName(name[language]);
  if (language !== "ja") return action.replace(CODE, () => shown);
  return action.replace(QUOTED_CODE, "$1").replace(CODE, () => `「${shown}」`);
}

// ---- All checks

/**
 * The last gate between the model and the person: one failed check refuses the whole answer, and the first
 * failure is the reason. Food names are the person's own words, so only the allergy check reads them.
 */
export function checkAdvice(
  raw: string,
  context: CheckContext,
): { ok: true; answer: CheckedAnswer } | { ok: false; reason: AdviceRejection } {
  const reject = (reason: AdviceRejection) => ({ ok: false as const, reason });
  const { data, gate, topic, language } = context;

  const reply = parseReply(raw);
  if (!reply) return reject("shape");
  const { action } = reply;
  if (
    lengthOf(action) > ACTION_MAX || sentencesOf(action).length !== 1 || NOT_PLAIN_TEXT.test(action.normalize("NFKC"))
  ) {
    return reject("shape");
  }

  if (!isInLanguage(action, language)) return reject("language");

  const foodIds = usedFoods(action);
  const food = context.foods.find(({ id }) => id === foodIds[0]);
  const words = withoutCodes(action);
  if (
    foodIds.length > 1 || (foodIds.length === 1 && !food)
    // Any other code or bracket is still there.
    || /[{}]/.test(words)
    || [...new Set(reply.foodIds)].join() !== foodIds.join()
    || !reply.sourceIds.every((id) => context.sourceIds.includes(id))
  ) {
    return reject("code");
  }

  const text = toText(words);
  if (/\p{N}/u.test(action.replace(CODE, GAP)) || saysNumber(text)) return reject("number");

  const { allergies } = data.profile;
  if ([words, ...(food ? Object.values(food.name) : [])].some((part) => mentionsAllergen(part, allergies))) {
    return reject("allergy");
  }
  if (saysMedical(text)) return reject("medical");
  if (hasPressureOrHeartCondition(data.profile) && (namesPotassiumFood(text) || keepsBroth(text))) return reject("medical");
  if (saysReassurance(text) || (topic !== "water" && saysBelowLimit(text))) return reject("reassurance");
  if (saysFasting(text) || (gate.blockEatLess && saysEatLess(text))) return reject("eat_less");
  // The topic is allowed, but the words may still stray into one this person must not get advice on.
  const { topics } = gate;
  if (!topics.includes("water") && mentionsFluids(text)) return reject("topic");
  if (!topics.includes("energy") && !topics.includes("weight") && saysEatLess(text)) return reject("topic");

  if (compares(text)) return reject("comparison");
  if (claimsUnprovenTopSource(text, topic, food) || claimsUnprovenExcess(action, topic, data.facts)) return reject("over_claim");

  // Last, so that a sentence without a food is still refused for what it says.
  if (!food && needsFood(topic)) return reject("code");

  const shown = food ? fillFood(action, food, language) : action;
  if (context.recentActions.some((recent) => comparable(recent) === comparable(shown))) return reject("repeat");

  return { ok: true, answer: { action: shown, foodIds, sourceIds: [...new Set(reply.sourceIds)] } };
}
