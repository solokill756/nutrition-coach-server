import { round } from "../advice/advice-amounts";
import type { AdviceData, AdviceFood, FactKind as AdviceFactKind } from "../advice/types";
import { FULL_DAYS_NEEDED } from "../advice/advice-view";
import { EPSILON, isProtein, isStarch, mainOf, type MealNeed, toOption } from "./meal-rules";
import type { ShopItemStyle } from "./shop-items/types";
import type { FactKind, MealOption, Pick, SuggestionFact } from "./types";

/** A meal this far under its share of a limit helps a person who has been over it. */
const LOW_SHARE = 0.8;
const TIMES_OF_A_REPEATED_STYLE = 2;

type BuiltMeal = MealOption & { picks: Pick[] };

const keysOf = (meals: BuiltMeal[]) => meals.map(({ key }) => key);

const isOverOnAverage = ({ fullDays, facts }: AdviceData, average: AdviceFactKind) =>
  fullDays >= FULL_DAYS_NEEDED && facts.some(({ kind, over }) => kind === average && over);

/** The food that added most, or null when it may not be named or has no name. */
function topFoodName({ foods }: AdviceData, topic: AdviceFood["topFor"][number]): AdviceFood["name"] | null {
  const name = foods.find(({ topFor }) => topFor.includes(topic))?.name;
  return name && Object.values(name).some((text) => text.trim()) ? name : null;
}

/** The one meal that alone has the best figure as it is shown, among two or more. */
function standingAlone(meals: BuiltMeal[], figure: (meal: BuiltMeal) => number, best: (...values: number[]) => number) {
  if (meals.length < 2) return [];
  const values = meals.map((meal) => round(figure(meal), 1));
  const top = best(...values);
  const holders = meals.filter((_, index) => values[index] === top);
  return holders.length === 1 ? keysOf(holders) : [];
}

const isBalanced = ({ picks }: BuiltMeal) =>
  picks.some(({ item }) => isStarch(item)) && picks.some(({ item }) => isProtein(item))
  && picks.some(({ item }) => item.hasVegetables);

/** What is true of these meals, for the reasons the app and the AI give. Meals are those that passed every rule. */
export function buildFacts(
  meals: Pick[][], need: MealNeed, advice: AdviceData, recent: ShopItemStyle[],
): SuggestionFact[] {
  const built = meals.map((picks) => ({ picks, ...toOption(picks) }));
  const { maxSaltG, maxSaturatedFatG } = need.portion;
  const facts: SuggestionFact[] = [];
  const add = (
    kind: FactKind, mealKeys: string[], foodName: SuggestionFact["foodName"] = null, style: ShopItemStyle | null = null,
  ) => facts.push({ id: `R${facts.length + 1}`, kind, mealKeys, foodName, style });
  const addIfAny = (kind: FactKind, mealKeys: string[], style: ShopItemStyle | null = null) => {
    if (mealKeys.length) add(kind, mealKeys, null, style);
  };

  // These two are told even with no meal low enough: every suggested meal is within the limit for a meal.
  if (isOverOnAverage(advice, "salt_avg")) {
    const low = built.filter(({ totals }) => totals.saltG <= LOW_SHARE * maxSaltG + EPSILON);
    add("salt_high", keysOf(low), topFoodName(advice, "salt"));
  }
  if (isOverOnAverage(advice, "sat_fat_avg")) {
    const low = built.filter(({ totals: { saturatedFatG } }) =>
      saturatedFatG !== null && saturatedFatG <= LOW_SHARE * maxSaturatedFatG + EPSILON);
    add("saturated_fat_high", keysOf(low), topFoodName(advice, "saturated_fat"));
  }

  const repeated = recent.find((style) =>
    style !== "other" && recent.filter((other) => other === style).length >= TIMES_OF_A_REPEATED_STYLE);
  if (repeated) {
    // "Something different" must be true: the main dish has a known other style, and nothing has the repeated one.
    const different = built.filter(({ picks }) =>
      mainOf(picks).style !== "other" && picks.every(({ item }) => item.style !== repeated));
    addIfAny("style_repeated", keysOf(different), repeated);
  }

  addIfAny("most_protein", standingAlone(built, ({ totals }) => totals.proteinG, Math.max));
  addIfAny("least_salt", standingAlone(built, ({ totals }) => totals.saltG, Math.min));
  addIfAny("balanced", keysOf(built.filter(isBalanced)));
  return facts;
}
