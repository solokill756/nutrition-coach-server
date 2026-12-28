import { extractJsonObject } from "../common/text/llm-json";
import {
  BELOW_LIMIT,
  BESIDE_THE_WAYS,
  BUYING_LOW_FAT_MILK,
  COMMON_FOOD_NAMES,
  COMPARING_LABELS,
  COMPARISON,
  DRINKING,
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
  PARTING_WITH_FOOD,
  POTASSIUM_FOODS,
  REASSURANCE,
  SALT_AFTER_TASTING,
  SOUP_POWDER,
  TOP_SOURCE,
  type CheckWords,
  type Patterns,
} from "./advice-check-words";
import { hasPressureOrHeartCondition } from "./advice-gate";
import { type AdviceQuestion, needsFood } from "./advice-question";
import { JAPANESE, jaPattern, latinPattern, matcher, toText } from "./advice-text";
import { fitsFood, saysWay, type Way, wayCode } from "./advice-ways";
import { mentionsAllergen } from "./allergy-words";
import type { AdviceData, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic } from "./types";

export type AdviceRejection =
  | "shape"
  | "no_way"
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
  | "off_way"
  | "repeat";

export type CheckContext = AdviceQuestion & {
  data: AdviceData;
  gate: AdviceGate;
  language: AdviceLanguage;
  sourceIds: string[];
  /** Actions of the last days, as they were shown. */
  recentActions: string[];
};

type ReplyParts = { way: string; action: string; foodIds: string[]; sourceIds: string[] };
/** An answer that passed every check. */
type CheckedAnswer = Omit<ReplyParts, "way"> & {
  way: Way;
  /** The action as the AI wrote it, with the code of the food. In `action` its name is filled in. */
  codedAction: string;
};

const ACTION_MAX = 140;
const FOOD_NAME_MAX = 40;
/** Far more than the longest honest reply. The text checks are not meant for more. */
const REPLY_MAX = 8000;
const REPLY_KEYS = ["action", "foodIds", "sourceIds", "way"];

const r = String.raw;
const CODE = /\{(M\d+)\}/g;
const QUOTED_CODE = /[「『](\{M\d+\})[」』]/g;

// ---- Reading the reply

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** One form for each letter, and nothing invisible that could split a forbidden word. */
const cleanText = (value: string) => value.normalize("NFC").replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "").trim();

function parseReply(raw: string): ReplyParts | null {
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
  const { way, action, foodIds, sourceIds } = parsed;
  return typeof way === "string" && typeof action === "string" && isStringList(foodIds) && isStringList(sourceIds)
    ? { way: cleanText(way), action: cleanText(action), foodIds, sourceIds } : null;
}

/** The way a reply names, also when the reply is refused for something else. */
export function chosenWay(raw: string, ways: Way[]): Way | undefined {
  const code = parseReply(raw)?.way;
  return ways.find((_, index) => wayCode(index) === code);
}

// ---- The text to check

const withoutCodes = (text: string) => text.replace(CODE, GAP).normalize("NFKC");

const alsoFine = (words: CheckWords, { latin, ja }: Patterns): CheckWords =>
  ({ ...words, fine: { latin: [...(words.fine?.latin ?? []), ...latin], ja: [...(words.fine?.ja ?? []), ...ja] } });

const saysNumber = matcher(NUMBER);
const saysMedical = matcher(MEDICAL);
const namesPotassiumFood = matcher(POTASSIUM_FOODS);
const saysReassurance = matcher({ ...REASSURANCE, fine: SALT_AFTER_TASTING });
const saysBelowLimit = matcher(BELOW_LIMIT);
const saysFasting = matcher(NO_FASTING);
const saysEatLess = matcher(NO_EATING_LESS);
const partsWithFood = matcher(PARTING_WITH_FOOD);
const mentionsFluids = matcher(FLUIDS);
const mentionsFluidsBesideMilk = matcher(alsoFine(FLUIDS, BUYING_LOW_FAT_MILK));
const mentionsFluidsBesidePowder = matcher(alsoFine(FLUIDS, SOUP_POWDER));
const keepsBroth = matcher(KEEPS_BROTH);
const COMPARISONS = { ...COMPARISON, fine: LESS_THAN_USUAL };
const compares = matcher(COMPARISONS);
const comparesBesideLabels = matcher(alsoFine(COMPARISONS, COMPARING_LABELS));
const saysDrink = matcher(DRINKING);
const straysFromWays = matcher(BESIDE_THE_WAYS);
const saysExcess = matcher(EXCESS);
const namesTopSource = matcher(TOP_SOURCE);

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

/** Where a Japanese word may start and end. There are no spaces, but the kind of letter mostly changes there. */
const JA_EDGES: { letter: RegExp; start: string; end: string }[] = [
  { letter: /\p{Script=Han}/u, start: r`(?<!\p{Script=Han})`, end: r`(?!\p{Script=Han})` },
  { letter: /[\p{Script=Katakana}ー]/u, start: r`(?<![\p{Script=Katakana}ー])`, end: r`(?![\p{Script=Katakana}ー])` },
  // After a particle, but not inside a word: すし in 今日はすしを, not in ですし.
  { letter: /\p{Script=Hiragana}/u, start: r`(?:(?<!\p{Script=Hiragana})|(?<=[はがをにのとも]))`, end: "" },
];
const MIN_NAME_LETTERS = 3;
const MIN_NAME_LETTERS_JA = 2;

/** A food of the diary named in words: the person would not see which entry is meant, and the app would not know. */
function isNamedInWords(name: string, words: string): boolean {
  const plain = toText(cleanText(name).normalize("NFKC"));
  if (COMMON_FOOD_NAMES.has(plain.latin)) return false;
  const text = toText(words.replace(LABEL_TERM, GAP));
  const escaped = (value: string) => value.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  const letters = plain.ja.match(/\p{L}/gu) ?? [];
  if (!JAPANESE.test(plain.ja)) {
    return letters.length >= MIN_NAME_LETTERS && latinPattern([escaped(plain.latin)], "u").test(text.latin);
  }
  const edge = (letter: string) => JA_EDGES.find((candidate) => candidate.letter.test(letter));
  const start = edge(plain.ja[0])?.start ?? "";
  const end = edge(plain.ja[plain.ja.length - 1])?.end ?? "";
  return letters.length >= MIN_NAME_LETTERS_JA && jaPattern([`${start}${escaped(plain.ja)}${end}`], "u").test(text.ja);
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
 * failure is the reason. The name behind a code is the person's own words, so only the allergy check reads it.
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
  if (!action) return reject(reply.way || reply.foodIds.length + reply.sourceIds.length > 0 ? "shape" : "no_way");
  if (
    lengthOf(action) > ACTION_MAX || sentencesOf(action).length !== 1 || NOT_PLAIN_TEXT.test(action.normalize("NFKC"))
  ) {
    return reject("shape");
  }

  if (!isInLanguage(action, language)) return reject("language");

  const foodIds = usedFoods(action);
  const food = context.foods.find(({ id }) => id === foodIds[0]);
  const way = context.ways.find((_, index) => wayCode(index) === reply.way);
  const words = withoutCodes(action);
  if (
    !way || foodIds.length > 1 || (foodIds.length === 1 && !food)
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
  if (saysFasting(text) || (gate.blockEatLess && (saysEatLess(text) || partsWithFood(text)))) return reject("eat_less");
  // The topic is allowed, but the words may still stray into one this person must not get advice on.
  const { topics } = gate;
  // Milk may be named only to buy another kind of the milk this person already drinks.
  const buysMilk = way.only === "milk" && food !== undefined && fitsFood(way, food);
  const namesFluids = buysMilk ? mentionsFluidsBesideMilk : way.only === "instantNoodles" ? mentionsFluidsBesidePowder : mentionsFluids;
  if (!topics.includes("water") && namesFluids(text)) return reject("topic");
  if (!topics.includes("energy") && !topics.includes("weight") && saysEatLess(text)) return reject("topic");

  if ((way.comparesLabels ? comparesBesideLabels : compares)(text)) return reject("comparison");
  // The app says this itself, from the figures of the day. In a stored action it would go stale.
  if (namesTopSource(text) || saysExcess(text)) return reject("over_claim");

  if (
    !saysWay(way, language, text) || (food && !fitsFood(way, food))
    || straysFromWays(text) || (topic !== "water" && saysDrink(text))
  ) {
    return reject("off_way");
  }

  // Last, so that a sentence without a food, or with one in words, is still refused for what it says.
  if (!food && needsFood(topic)) return reject("code");
  if (context.foods.some((other) => other !== food && isNamedInWords(other.name[language], words))) return reject("code");

  const shown = food ? fillFood(action, food, language) : action;
  if (context.recentActions.some((recent) => comparable(recent) === comparable(shown))) return reject("repeat");

  return { ok: true, answer: { way, action: shown, codedAction: action, foodIds, sourceIds: [...new Set(reply.sourceIds)] } };
}
