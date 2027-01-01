import { round } from "../advice/advice-amounts";
import { brokenRule, EPSILON, isMismatch, isOver, isStarch, mainOf, type MealNeed, toOption, usableItems } from "./meal-rules";
import type { ShopItemStyle, SuggestItem } from "./shop-items/types";
import type { Pick } from "./types";

export const MAX_SCANNED = 25;
const MOST_FOODS = 4;
export const MOST_MEALS = 10;

// How close two meals must be to count as equal, so that the next measure decides.
const PROTEIN_STEP = 5;
const ENERGY_STEP = 50;

export type RankInput = {
  recentStyles: ShopItemStyle[]; recentMains: ReadonlySet<string>; excludedKeys: ReadonlySet<string>;
};
export type Rank = { proteinStep: number; repeats: number; energyStep: number; saltG: number; key: string };

type RankedMeal = { picks: Pick[]; rank: Rank };
/** The best meals of each main dish, by its code, best first. */
type BestMeals = Map<string, RankedMeal[]>;

/** By code units, so that the order is the same on every machine. */
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function compareRank(a: Rank, b: Rank): number {
  return a.proteinStep - b.proteinStep || a.repeats - b.repeats || a.energyStep - b.energyStep
    || a.saltG - b.saltG || compareText(a.key, b.key);
}

/** All listed foods and the first scanned ones, which are those used last. */
export function cutItems(items: SuggestItem[]): SuggestItem[] {
  const scanned = items.filter((item) => item.code.startsWith("SCAN:"));
  return [...items.filter((item) => !item.code.startsWith("SCAN:")), ...scanned.slice(0, MAX_SCANNED)];
}

/**
 * Visits every meal of the foods that keeps all rules, and returns how many sets of foods were tried.
 * A set that is over a limit, or has foods that do not go together, is not added to: no food can mend it.
 */
export function forEachMeal(
  items: readonly SuggestItem[], need: MealNeed, minCalories: number, visit: (picks: Pick[]) => void,
): number {
  const { energy, maxSaltG, maxSaturatedFatG } = need.portion;
  // Starches first: a meal needs one, so only a starch can be the first food.
  const foods = [...items].sort((a, b) => Number(isStarch(b)) - Number(isStarch(a)) || compareText(a.code, b.code));
  const picks: Pick[] = [];
  let tried = 0;

  // The sums are added up and rounded like the totals of a meal, so a sum over a limit stays over it.
  const addFood = (from: number, calories: number, saltG: number, saturatedFatG: number) => {
    const end = picks.length ? foods.length : foods.filter(isStarch).length;
    for (let index = from; index < end; index += 1) {
      const item = foods[index];
      const { nutrients } = item;
      for (let servings = 1 as 1 | 2; servings <= item.maxServings; servings += 1) {
        tried += 1;
        const moreCalories = calories + nutrients.calories * servings;
        const moreSalt = saltG + nutrients.saltG * servings;
        const moreFat = saturatedFatG + (nutrients.saturatedFatG ?? 0) * servings;
        if (isOver(round(moreCalories, 1), energy.max) || isOver(round(moreSalt, 2), maxSaltG)
          || isOver(round(moreFat, 2), maxSaturatedFatG)) continue;

        picks.push({ item, servings });
        if (!isMismatch(picks)) {
          // Too little energy is checked first only because it is quick; brokenRule has the last word.
          if (!(round(moreCalories, 1) < minCalories - EPSILON) && brokenRule(picks, need, minCalories) === null) {
            visit([...picks]);
          }
          if (picks.length < MOST_FOODS) addFood(index + 1, moreCalories, moreSalt, moreFat);
        }
        picks.pop();
      }
    }
  };
  addFood(0, 0, 0, 0);
  return tried;
}

/** Keeps the order, but puts the first meal of each main dish before all others. */
export function spreadMains(meals: Pick[][]): Pick[][] {
  const mains = new Set<string>();
  const first: Pick[][] = [];
  const others: Pick[][] = [];
  for (const picks of meals) {
    const { code } = mainOf(picks);
    (mains.has(code) ? others : first).push(picks);
    mains.add(code);
  }
  return [...first, ...others];
}

function rankOf(picks: Pick[], main: SuggestItem, need: MealNeed, input: RankInput): Rank {
  const { key, totals } = toOption(picks);
  const { proteinG, energy } = need.portion;
  const sameStyle = main.style === "other" ? 0 : input.recentStyles.filter((style) => style === main.style).length;
  return {
    proteinStep: Math.floor(Math.abs(totals.proteinG - proteinG) / PROTEIN_STEP),
    repeats: sameStyle + (input.recentMains.has(main.code) ? 1 : 0),
    energyStep: Math.floor(Math.abs(totals.calories - (energy.min + energy.max) / 2) / ENERGY_STEP),
    saltG: totals.saltG,
    key,
  };
}

/** Puts a meal in its place among the best of its main dish, and drops the one that falls off the end. */
function keep(best: BestMeals, main: string, meal: RankedMeal): void {
  const meals = best.get(main) ?? [];
  const place = meals.findIndex((other) => compareRank(meal.rank, other.rank) < 0);
  meals.splice(place < 0 ? meals.length : place, 0, meal);
  if (meals.length > MOST_MEALS) meals.pop();
  best.set(main, meals);
}

/** The best meals of the last days are kept apart, to be offered only when there is no other. */
function searchMeals(items: readonly SuggestItem[], need: MealNeed, minCalories: number, input: RankInput) {
  const fresh: BestMeals = new Map();
  const repeated: BestMeals = new Map();
  forEachMeal(items, need, minCalories, (picks) => {
    const main = mainOf(picks);
    const rank = rankOf(picks, main, need, input);
    keep(input.excludedKeys.has(rank.key) ? repeated : fresh, main.code, { picks, rank });
  });
  return fresh.size ? fresh : repeated;
}

/** Up to ten meals, best first, with as many different main dishes in front as there are. */
export function buildMeals(items: readonly SuggestItem[], need: MealNeed, rank: RankInput): Pick[][] {
  // Filtered before cut, so that a food that cannot be used takes no place.
  const foods = cutItems(usableItems(items, need));
  const { min, relaxedMin } = need.portion.energy;
  let best = searchMeals(foods, need, min, rank);
  if (!best.size && relaxedMin < min) best = searchMeals(foods, need, relaxedMin, rank);

  const ranked = [...best.values()].flat().sort((a, b) => compareRank(a.rank, b.rank));
  return spreadMains(ranked.map(({ picks }) => picks)).slice(0, MOST_MEALS);
}
