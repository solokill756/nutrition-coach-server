import { round, sum } from "../advice/advice-amounts";
import { allergyGroup, isKnownAllergy } from "../food-labels/allergens";
import type { MealPortion } from "./portion";
import type { MainMeal, ShopItemRole, SuggestItem } from "./shop-items/types";
import type { MealOption, MealTotals, Pick } from "./types";

export type MealNeed = {
  meal: MainMeal; portion: MealPortion; allergies: string[];
  avoidPotassium: boolean; avoidNatto: boolean; needsSaturatedFat: boolean;
};

export type MealRule = "allergen" | "salt" | "saturated_fat" | "potassium" | "natto" | "meal" | "count"
  | "base" | "protein" | "vegetable" | "mismatch" | "energy";

const MIN_FOODS = 2;
const MAX_FOODS = 4;
const MOST_STARCH_PORTIONS = 2;
const MOST_PER_ROLE: [ShopItemRole, number][] = [["soup", 1], ["protein", 2], ["vegetable", 2], ["fruit_dairy", 2]];
const PROTEIN_OF_A_FULL_MEAL = 10;
/** Room for the error of adding decimals. */
export const EPSILON = 1e-6;
/** Whether a total is not proven to be within its limit: NaN on either side counts as over. */
export const isOver = (total: number, limit: number) => !(total <= limit + EPSILON);
/** How far a figure of a stored meal may be from today's before the meal is stale. */
const SAME_FIGURE = 0.01;

// Annatto is a colour, often in cheese.
const NATTO = /納豆|なっとう|ナットウ|(?<!\ban)natt[oō]/i;
const MISO_SOUP = /味噌汁|みそ汁|豚汁|miso|tonjiru/i;

// Figures come from the database and from JSON: null, text and the like must not count as numbers.
// Looked up once: the meal search checks millions of figures, and a global is slow to reach inside Jest.
const { isFinite } = Number;
const isFiniteNumber = (value: unknown): value is number => isFinite(value);
const isAmount = (value: unknown) => isFiniteNumber(value) && value >= 0;
/** Null or undefined is allowed for saturated fat alone, and means unknown. */
const isFatFigure = (value: unknown) => value == null || isAmount(value);

const namesOf = ({ name }: SuggestItem) => [name.vi, name.ja, name.en];

/** Every pattern reads names this way, so that half-width kana and full-width letters are found too. */
const mentions = (name: string, words: RegExp) => words.test(name.normalize("NFKC"));

/** A scanned food says so itself: the names shown may not tell. */
export const isNatto = (item: SuggestItem): boolean =>
  item.natto === true || namesOf(item).some((name) => mentions(name, NATTO));

export const isStarch = ({ role }: SuggestItem) => role === "starch" || role === "full_meal";
export const isProtein = ({ role, nutrients }: SuggestItem) =>
  role === "protein" || (role === "full_meal" && nutrients.proteinG >= PROTEIN_OF_A_FULL_MEAL);

// Pairs that do not go together, looked up in the Japanese name so that scanned foods are covered too.
const MAIN_DISH = /さば|サバ|鯖|いわし|さんま|ツナ|鮭|ほっけ|あじの|アジの|うなぎ|から揚げ|唐揚げ|ナゲット|つくね|焼き鳥|ハンバーグ|餃子|しゅうまい|フライ|親子丼|牛丼|シチュー/;
// Two different foods, neither a starch nor a full meal, that match the same line.
const ONE_OF = [
  /木綿豆腐|絹ごし豆腐|麻婆豆腐|厚揚げ/,
  /木綿豆腐|絹ごし豆腐|厚揚げ|納豆|キャベツ|レタス|ブロッコリー/, // each needs a sauce, whose salt is not counted
  MAIN_DISH, /卵|たまご|親子丼/, /牛乳|加工乳|豆乳|ヨーグルト/,
];
const JAPANESE_SIDE = /木綿豆腐|絹ごし豆腐|麻婆豆腐|厚揚げ|納豆|みそ|(?<!水)煮|蒲焼|きんぴら|ごま和え|ナムル|焼き鳥|餃子|しゅうまい|丼の具|だし巻き|さば|サバ|鯖|いわし|さんま|ほっけ|あじの|アジの|八宝菜/;

// Natto follows the rules for 納豆 whatever its name is.
const ja = (words: RegExp) => (item: SuggestItem) => mentions(isNatto(item) ? `${item.name.ja} 納豆` : item.name.ja, words);
// One food matches the left side and the other the right side.
const PAIRS: [(item: SuggestItem) => boolean, (item: SuggestItem) => boolean][] = [
  [(i) => i.style === "bread" || ja(/肉まん|シチュー/)(i), ja(JAPANESE_SIDE)],
  [ja(/肉まん/), (i) => i.style === "rice" || ja(/缶/)(i) || ja(MAIN_DISH)(i)],
  [(i) => i.style === "rice", ja(/牛乳|加工乳|チーズ|クリームスープ/)],
  [ja(/おかゆ|おにぎり|むすび|チャーハン/), ja(/丼の具|麻婆|シチュー/)],
  [ja(/おかゆ/), ja(/ハンバーグ|から揚げ|唐揚げ|ナゲット|餃子|うなぎ/)],
  [ja(/チャーハン/), ja(/納豆|缶/)],
  [ja(/豆乳/), ja(/豆腐|厚揚げ|納豆/)],
];

function goBadly(a: SuggestItem, b: SuggestItem): boolean {
  const sameLine = a.code !== b.code && !isStarch(a) && !isStarch(b)
    && ONE_OF.some((words) => ja(words)(a) && ja(words)(b));
  return sameLine || PAIRS.some(([left, right]) => (left(a) && right(b)) || (left(b) && right(a)));
}

// The meal search asks about the same two foods many thousands of times. A food is never changed once made.
const askedPairs = new WeakMap<SuggestItem, WeakMap<SuggestItem, boolean>>();

/** Whether two foods should not be in one meal, in either order. */
export function badPair(a: SuggestItem, b: SuggestItem): boolean {
  let answers = askedPairs.get(a);
  if (!answers) askedPairs.set(a, answers = new WeakMap());
  let answer = answers.get(b);
  if (answer === undefined) answers.set(b, answer = goBadly(a, b));
  return answer;
}

const compareCodes = (a: Pick, b: Pick) => (a.item.code < b.item.code ? -1 : a.item.code > b.item.code ? 1 : 0);

/** The dish a meal is built around: the full meal, or else the starch with the most energy eaten. */
export function mainOf(picks: Pick[]): SuggestItem {
  const fullMeals = picks.filter(({ item }) => item.role === "full_meal");
  const candidates = fullMeals.length ? fullMeals : picks.filter(({ item }) => item.role === "starch");
  const energy = ({ item, servings }: Pick) => item.nutrients.calories * servings;
  return [...candidates].sort((a, b) => energy(b) - energy(a) || compareCodes(a, b))[0].item;
}

/** NaN when a food has a figure that is not an amount. */
const totalOf = (picks: Pick[], figure: (nutrients: SuggestItem["nutrients"]) => number, decimals: number) =>
  picks.every(({ item }) => isAmount(figure(item.nutrients)))
    ? round(sum(picks, ({ item, servings }) => figure(item.nutrients) * servings), decimals)
    : NaN;

function totalsOf(picks: Pick[]): MealTotals {
  const fats = picks.map(({ item }) => item.nutrients.saturatedFatG);
  // A wrong figure makes the total NaN even when another food's figure is unknown.
  const unknownFat = fats.every(isFatFigure) && fats.some((fat) => fat == null);
  return {
    calories: totalOf(picks, (n) => n.calories, 1),
    proteinG: totalOf(picks, (n) => n.proteinG, 2),
    saltG: totalOf(picks, (n) => n.saltG, 2),
    saturatedFatG: unknownFat ? null : totalOf(picks, (n) => n.saturatedFatG!, 2),
  };
}

export function toOption(picks: Pick[]): MealOption {
  const sorted = [...picks].sort(compareCodes);
  return {
    key: sorted.map(({ item, servings }) => `${item.code}x${servings}`).join("+"),
    items: sorted.map(({ item, servings }) => ({ code: item.code, servings })),
    totals: totalsOf(picks),
  };
}

// The type says 1 or 2, but a stored meal comes back from JSON.
const isServings = (servings: number) => servings === 1 || servings === 2;

/** A stored meal with today's foods. Null when a food is gone, or a figure or number of servings is not right. */
export function rebuild(option: MealOption, items: ReadonlyMap<string, SuggestItem>): Pick[] | null {
  const picks: Pick[] = [];
  for (const { code, servings } of option.items) {
    const item = items.get(code);
    if (!item || !isServings(servings)) return null;
    picks.push({ item, servings });
  }
  const totals = totalsOf(picks);
  const same = (Object.keys(totals) as (keyof MealTotals)[]).every((figure) => {
    const now = totals[figure];
    const stored = option.totals[figure];
    if (now === null || stored === null) return now === stored;
    return Math.abs(now - stored) <= SAME_FIGURE + EPSILON;
  });
  return same ? picks : null;
}

// With a label the app does not know, a blank one too, no food can be said to be free of it, so every food is barred.
function barredByAllergy(item: SuggestItem, allergies: string[]): boolean {
  if (!allergies.every(isKnownAllergy)) return true;
  const banned = allergies.flatMap(allergyGroup);
  return item.allergens.some((allergen) => banned.includes(allergen));
}

export function withoutAllergens(items: readonly SuggestItem[], allergies: string[]): SuggestItem[] {
  return items.filter((item) => !barredByAllergy(item, allergies));
}

const hasBadFigure = ({ nutrients }: SuggestItem) =>
  ![nutrients.calories, nutrients.proteinG, nutrients.saltG].every(isAmount);
const suitsMeal = (item: SuggestItem, need: MealNeed) => item.meals.includes(need.meal);
const tooMuchPotassium = (item: SuggestItem, need: MealNeed) => need.avoidPotassium && item.highPotassium;
const forbiddenNatto = (item: SuggestItem, need: MealNeed) => need.avoidNatto && isNatto(item);
const missingFat = (item: SuggestItem, need: MealNeed) =>
  need.needsSaturatedFat && item.nutrients.saturatedFatG == null;

/** The foods that may be part of a meal for this need at all. A bad row is left out, so it cannot spoil the search. */
export function usableItems(items: readonly SuggestItem[], need: MealNeed): SuggestItem[] {
  return withoutAllergens(items, need.allergies).filter((item) => !hasBadFigure(item) && suitsMeal(item, need)
    && !tooMuchPotassium(item, need) && !forbiddenNatto(item, need) && !missingFat(item, need));
}

/** Whether foods of a meal do not go together. Adding more foods never mends this. */
export function isMismatch(picks: Pick[]): boolean {
  const items = picks.map(({ item }) => item);
  const starches = picks.filter(({ item }) => isStarch(item));
  const hasStyle = (style: SuggestItem["style"]) => items.some((item) => item.style === style);

  if (hasStyle("rice") && hasStyle("bread")) return true;
  if (items.filter((item) => item.role === "full_meal").length > 1) return true;
  if (sum(starches, ({ servings }) => servings) > MOST_STARCH_PORTIONS) return true;
  if (MOST_PER_ROLE.some(([role, most]) => items.filter((item) => item.role === role).length > most)) return true;

  const breadWithJapaneseFood = items.some((bread) => bread.style === "bread" && items.some((other) => other !== bread
    && (isNatto(other) || namesOf(other).some((name) => mentions(name, MISO_SOUP)))));
  if (breadWithJapaneseFood) return true;

  return items.some((a, index) => items.slice(index + 1).some((b) => {
    if (badPair(a, b)) return true;
    if (!isStarch(a) || !isStarch(b)) return false;
    // Two one-portion starches are too much; of the same style, one of them is enough to be.
    return a.style === b.style
      ? a.maxServings === 1 || b.maxServings === 1
      : a.maxServings === 1 && b.maxServings === 1;
  }));
}

/**
 * The first rule a meal breaks, or null. Every meal shown to a person passes through here last.
 * Limits are written as "not proven to be within", so that NaN breaks a rule.
 */
export function brokenRule(picks: Pick[], need: MealNeed, minCalories = need.portion.energy.relaxedMin): MealRule | null {
  const items = picks.map(({ item }) => item);
  const totals = totalsOf(picks);
  const { maxSaltG, maxSaturatedFatG, proteinG, energy } = need.portion;
  // Unknown figures are left out of the sum; needsSaturatedFat refuses such a food altogether.
  const knownFat = totalOf(picks, (n) => n.saturatedFatG ?? 0, 2);

  if (items.some((item) => barredByAllergy(item, need.allergies))) return "allergen";
  if (!isAmount(maxSaltG) || isOver(totals.saltG, maxSaltG)) return "salt";
  if (!isAmount(maxSaturatedFatG) || isOver(knownFat, maxSaturatedFatG)
    || items.some((item) => missingFat(item, need))) return "saturated_fat";
  if (items.some((item) => tooMuchPotassium(item, need))) return "potassium";
  if (items.some((item) => forbiddenNatto(item, need))) return "natto";
  if (!items.every((item) => suitsMeal(item, need))) return "meal";
  if (items.length < MIN_FOODS || items.length > MAX_FOODS || new Set(items.map((item) => item.code)).size < items.length
    || picks.some(({ item, servings }) => !isServings(servings) || servings > item.maxServings)) return "count";
  if (!items.some(isStarch)) return "base";
  // The protein total is NaN when a food's protein figure is wrong.
  if (!items.some(isProtein) || !isFiniteNumber(proteinG) || Number.isNaN(totals.proteinG)) return "protein";
  if (need.meal !== "breakfast" && !items.some((item) => item.hasVegetables)) return "vegetable";
  if (isMismatch(picks)) return "mismatch";
  if (!([minCalories, energy.min, energy.relaxedMin, energy.max].every(isFiniteNumber)
    && totals.calories >= minCalories - EPSILON && !isOver(totals.calories, energy.max))) return "energy";
  return null;
}
