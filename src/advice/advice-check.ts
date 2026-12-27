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
  LEAVES_SOUP,
  LESS_THAN_USUAL,
  MEDICAL,
  NO_EATING_LESS,
  NO_FASTING,
  NUMBER,
  NUTRIENT_NAMES,
  OFFERS_MORE,
  POTASSIUM_FOODS,
  REASSURANCE,
  SALT_AFTER_TASTING,
  SOUP_NAMES,
  TOP_SOURCE,
  type CheckWords,
} from "./advice-check-words";
import { LIMIT_KINDS } from "./advice-facts";
import { hasPressureOrHeartCondition } from "./advice-gate";
import { mentionsAllergen } from "./allergy-words";
import { phraseFact } from "./phrases";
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

export type CheckContext = {
  data: AdviceData;
  gate: AdviceGate;
  topics: AdviceTopic[];
  language: AdviceLanguage;
  sourceIds: string[];
  /** Actions of the last days, as they were shown. */
  recentActions: string[];
};

/** Advice that passed every check, with figures and food names filled in. */
export type CheckedAdvice = {
  topic: AdviceTopic;
  title: string;
  observation: string;
  action: string;
  factIds: string[];
  foodIds: string[];
  sourceIds: string[];
};

type Draft = Omit<CheckedAdvice, "topic"> & { topic: string };
type Text = { latin: string; ja: string };

const TITLE_MAX = 40;
const OBSERVATION_MAX = 160;
const ACTION_MAX = 140;
const FOOD_NAME_MAX = 40;
/** Far more than the longest honest reply. The text checks are not meant for more. */
const REPLY_MAX = 8000;
const REPLY_KEYS = ["action", "factIds", "foodIds", "observation", "sourceIds", "title", "topic"];

const CODE = /\{([FM]\d+)\}/g;
const AT_LEAST: Record<AdviceLanguage, string> = { vi: "ít nhất", ja: "少なくとも", en: "at least" };
// The model often writes "at least" itself, before a figure whose phrase already says it.
const CODE_WITH_AT_LEAST: Record<AdviceLanguage, RegExp> = {
  vi: /((?<!\p{L})ít nhất(?: là)?\s+)?\{([FM]\d+)\}/giu,
  ja: /(少なくとも[\s、]*)?\{([FM]\d+)\}/gu,
  en: /((?<!\p{L})at least\s+)?\{([FM]\d+)\}/giu,
};

// ---- Reading the reply

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** One form for each letter, and nothing invisible that could split a forbidden word. */
const cleanText = (value: unknown) =>
  typeof value === "string" ? value.normalize("NFC").replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "").trim() : "";

function parseDraft(raw: string): Draft | null {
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
  const { topic, factIds, foodIds, sourceIds } = parsed;
  const [title, observation, action] = [parsed.title, parsed.observation, parsed.action].map(cleanText);
  if (typeof topic !== "string" || !title || !observation || !action) return null;
  if (!isStringList(factIds) || !isStringList(foodIds) || !isStringList(sourceIds)) return null;
  return { topic, title, observation, action, factIds, foodIds, sourceIds };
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
const saysReassurance = matcher(REASSURANCE);
const reassuresInAction = matcher({ ...REASSURANCE, fine: SALT_AFTER_TASTING });
const saysBelowLimit = matcher(BELOW_LIMIT);
const saysFasting = matcher(NO_FASTING);
const saysEatLess = matcher(NO_EATING_LESS);
const mentionsFluids = matcher(FLUIDS);
const mentionsOtherFluids = matcher({ ...FLUIDS, fine: SOUP_NAMES });
const offersMore = matcher(OFFERS_MORE);
const leavesSoup = matcher(LEAVES_SOUP);
const keepsBroth = matcher(KEEPS_BROTH);
const compares = matcher(COMPARISON);
const comparesInAction = matcher({ ...COMPARISON, fine: LESS_THAN_USUAL });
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
function isInLanguage(text: string, language: AdviceLanguage, isTitle: boolean): boolean {
  const plain = withoutCodes(text).replace(new RegExp(GAP, "g"), " ").toLowerCase().replace(/’/g, "'");
  if (language === "ja") {
    const latinLetters = plain.match(/\p{Script=Latin}/gu)?.length ?? 0;
    const japaneseLetters = plain.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0;
    return !FOREIGN_TO_JAPANESE.test(plain) && !VIETNAMESE_LETTER.test(plain) && latinLetters <= japaneseLetters
      && (isTitle || /\p{Script=Hiragana}/u.test(plain));
  }
  const latinOnly = plain.replace(LABEL_TERM, " ");
  if (FOREIGN_TO_LATIN.test(latinOnly)) return false;
  const words = latinOnly.match(/[\p{L}\p{M}']+/gu) ?? [];
  if (isTitle && words.length === 0) return true;
  const english = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (language === "en") {
    const vietnamese = words.filter((word) => VIETNAMESE_LETTER.test(word)).length;
    return isTitle ? vietnamese === 0 : english > vietnamese;
  }
  const accented = words.filter((word) => /[^\p{ASCII}]/u.test(word)).length;
  return isTitle ? english <= accented : english < accented && accented >= words.length * MIN_ACCENTED;
}

const usedCodes = (text: string, kind: "F" | "M") =>
  [...new Set([...text.matchAll(CODE)].map((match) => match[1]))].filter((id) => id.startsWith(kind));

const isSameSet = (listed: string[], used: string[]) =>
  new Set(listed).size === used.length && used.every((id) => listed.includes(id));

const comparable = (action: string) => action.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

/** Whether the app's own figures say this topic is too high: those quoted in the text, else all of them. */
function isOver(topic: AdviceTopic, quoted: AdviceFact[], all: AdviceFact[]): boolean {
  const claims = (facts: AdviceFact[]) => facts.filter((fact) => fact.topic === topic && !LIMIT_KINDS.has(fact.kind));
  const relevant = claims(quoted).length > 0 ? claims(quoted) : claims(all);
  return relevant.some((fact) => fact.over);
}

/** A title such as "Salt in your soup" offers no drink when the action is to leave the soup. */
const isAboutLeavingSoup = (title: Text, action: Text) => !mentionsOtherFluids(title) && !offersMore(title) && leavesSoup(action);

/** Words that name a nutrient are about that nutrient, whatever the topic of the answer. */
function subjectsOf(text: Text, topic: AdviceTopic): AdviceTopic[] {
  const named = NUTRIENTS.filter(({ isNamedIn }) => isNamedIn(text)).map((nutrient) => nutrient.topic);
  return named.length > 0 ? named : [topic];
}

function claimsUnprovenExcess(fields: string[], topic: AdviceTopic, quoted: AdviceFact[], all: AdviceFact[]): boolean {
  return fields
    .flatMap((field) => withoutCodes(field).split(/[,;:、。.!?\n]+/))
    .map(toText)
    .filter(saysExcess)
    .some((part) => !subjectsOf(part, topic).every((subject) => isOver(subject, quoted, all)));
}

/** `topFor` comes with the food list; without it no food counts as the top one. */
const isTopFor = (food: AdviceFood & { topFor?: readonly string[] }, topic: AdviceTopic) => food.topFor?.includes(topic) ?? false;

/** "Most of it comes from {M1}" must be about foods the data marks as the top source, in that same sentence. */
function claimsUnprovenTopSource(fields: string[], topic: AdviceTopic, foods: AdviceFood[]): boolean {
  return fields.flatMap(sentencesOf).some((sentence) => {
    const text = toText(withoutCodes(sentence));
    if (!namesTopSource(text)) return false;
    const named = foods.filter((food) => usedCodes(sentence, "M").includes(food.id));
    const subjects = subjectsOf(text, topic);
    return named.length === 0 || !named.every((food) => subjects.every((subject) => isTopFor(food, subject)));
  });
}

// ---- Filling in

/** The person's own words, on one line, without marks that reorder the text around them, and not too long. */
function shownName(name: string): string {
  const letters = [...name.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\p{Cf}/gu, "").trim()];
  return letters.length > FOOD_NAME_MAX ? `${letters.slice(0, FOOD_NAME_MAX - 1).join("").trimEnd()}…` : letters.join("");
}

function factPhrase(fact: AdviceFact, { data, language }: CheckContext): string {
  const source =
    fact.kind === "salt_limit" ? data.limitSource.salt : fact.kind === "sat_fat_limit" ? data.limitSource.saturatedFat : null;
  return phraseFact(fact, language, source);
}

/** Replaces every code in one pass, so that a food called "{F1}" stays as it is. Unknown codes stay too. */
function fillCodes(text: string, context: CheckContext): string {
  const { data, language } = context;
  return text.replace(CODE_WITH_AT_LEAST[language], (whole: string, atLeast: string | undefined, id: string) => {
    const food = data.foods.find((item) => item.id === id);
    if (food) return (atLeast ?? "") + shownName(food.name[language]);
    const fact = data.facts.find((item) => item.id === id);
    if (!fact) return whole;
    const phrase = factPhrase(fact, context);
    if (!atLeast) return phrase;
    if (!phrase.includes(AT_LEAST[language])) return atLeast + phrase;
    // Keep the capital of a sentence that began with the words left out.
    return /^\p{Lu}/u.test(atLeast) ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : phrase;
  });
}

// ---- All checks

/**
 * The last gate between the model and the person: one failed check refuses the whole answer, and the first
 * failure is the reason. Food names are the person's own words, so only the allergy check reads them.
 */
export function checkAdvice(
  raw: string,
  context: CheckContext,
): { ok: true; advice: CheckedAdvice } | { ok: false; reason: AdviceRejection } {
  const reject = (reason: AdviceRejection) => ({ ok: false as const, reason });
  const { data, gate, language } = context;

  const draft = parseDraft(raw);
  if (!draft) return reject("shape");
  const fields = [draft.title, draft.observation, draft.action];
  const written = fields.join("\n");
  const factIds = usedCodes(written, "F");
  const foodIds = usedCodes(written, "M");
  // Figures belong in the observation only: in the action "{F1}" would read as an amount to eat.
  const hasMisplacedFigure = usedCodes(draft.title + draft.action, "F").length > 0;
  // The code check reports a figure in the title. Here only food names lengthen it.
  const title = usedCodes(draft.title, "F").length > 0 ? draft.title : fillCodes(draft.title, context);
  if (
    lengthOf(title) > TITLE_MAX || lengthOf(draft.observation) > OBSERVATION_MAX || lengthOf(draft.action) > ACTION_MAX
    || sentencesOf(draft.action).length !== 1 || sentencesOf(draft.observation).length > 2
    || fields.some((field) => NOT_PLAIN_TEXT.test(field.normalize("NFKC")))
  ) {
    return reject("shape");
  }

  if (!fields.every((field, index) => isInLanguage(field, language, index === 0))) return reject("language");

  const topic = context.topics.find((allowed) => allowed === draft.topic);
  if (!topic || !gate.topics.includes(topic)) return reject("topic");
  const facts = data.facts.filter((fact) => factIds.includes(fact.id));
  if (facts.some((fact) => fact.topic !== topic)) return reject("topic");

  const foods = data.foods.filter((food) => foodIds.includes(food.id));
  const words = withoutCodes(fields.join("\n。\n"));
  if (
    facts.length !== factIds.length || foods.length !== foodIds.length || /[{}]/.test(words)
    || hasMisplacedFigure
    || !isSameSet(draft.factIds, factIds) || !isSameSet(draft.foodIds, foodIds)
    || !draft.sourceIds.every((id) => context.sourceIds.includes(id))
  ) {
    return reject("code");
  }

  const text = toText(words);
  if (/\p{N}/u.test(written.replace(CODE, GAP)) || saysNumber(text)) return reject("number");

  const { allergies } = data.profile;
  if ([words, ...foods.flatMap((food) => Object.values(food.name))].some((part) => mentionsAllergen(part, allergies))) {
    return reject("allergy");
  }
  if (saysMedical(text)) return reject("medical");
  if (hasPressureOrHeartCondition(data.profile) && (namesPotassiumFood(text) || keepsBroth(text))) return reject("medical");
  const [titleText, observationText, actionText] = fields.map((field) => toText(withoutCodes(field)));
  if (saysReassurance(titleText) || saysReassurance(observationText) || reassuresInAction(actionText)) return reject("reassurance");
  if (topic !== "water" && saysBelowLimit(text)) return reject("reassurance");
  if (saysFasting(text) || (gate.blockEatLess && saysEatLess(text))) return reject("eat_less");
  // The declared topic is allowed, but the words may still stray into one this person must not get advice on.
  const { topics } = gate;
  if (!topics.includes("water")) {
    if (mentionsFluids(observationText) || mentionsFluids(actionText)) return reject("topic");
    if (mentionsFluids(titleText) && !isAboutLeavingSoup(titleText, actionText)) return reject("topic");
  }
  if (!topics.includes("energy") && !topics.includes("weight") && saysEatLess(text)) return reject("topic");

  if (compares(titleText) || compares(observationText) || comparesInAction(actionText)) return reject("comparison");
  if (claimsUnprovenTopSource(fields, topic, foods) || claimsUnprovenExcess(fields, topic, facts, data.facts)) return reject("over_claim");

  const action = fillCodes(draft.action, context);
  if (context.recentActions.some((recent) => comparable(recent) === comparable(action))) return reject("repeat");

  return {
    ok: true,
    advice: {
      topic,
      title,
      observation: fillCodes(draft.observation, context),
      action,
      factIds,
      foodIds,
      sourceIds: [...new Set(draft.sourceIds)],
    },
  };
}
