import { round, sum } from "../advice/advice-amounts";
import { brokenRule, EPSILON, isMismatch, isOver, isStarch, mainOf, type MealNeed, toOption, usableItems } from "./meal-rules";
import type { ShopItemStyle, SuggestItem } from "./shop-items/types";
import type { Pick } from "./types";

/** The search runs on the one thread that serves everybody: with 25 foods it took 0.3 to 0.5 s, with 12 under 0.2 s. */
export const MAX_SCANNED = 12;
const MOST_FOODS = 4;
export const MOST_MEALS = 10;

// How close two meals must be to count as equal, so that the next measure decides.
const PROTEIN_STEP = 5;
const ENERGY_STEP = 50;
/** How much further from the protein target a meal may be and still be taken for being different. */
const MOST_EXTRA_GAP = 10;

export type RankInput = {
  recentStyles: ShopItemStyle[]; recentMains: ReadonlySet<string>; excludedKeys: ReadonlySet<string>;
};
export type Rank = { proteinStep: number; repeats: number; energyStep: number; saltG: number; key: string };

/** A meal, how far its protein is from the target in grams, and how much of it repeats the last meals. */
type Candidate = { picks: Pick[]; gapG: number; rank: { repeats: number } };
type RankedMeal = Candidate & { rank: Rank };
/** The best meals of each main dish with each protein beside it, best first. */
type BestMeals = Map<string, RankedMeal[]>;

/** By code units, so that the order is the same on every machine. */
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function compareRank(a: Rank, b: Rank): number {
  return a.proteinStep - b.proteinStep || a.repeats - b.repeats || a.energyStep - b.energyStep
    || a.saltG - b.saltG || compareText(a.key, b.key);
}

/** Whether foods with these sums are over a limit of the meal. Rounded like the totals of a meal. */
const isOverLimits = (calories: number, saltG: number, saturatedFatG: number, { portion }: MealNeed) =>
  isOver(round(calories, 1), portion.energy.max) || isOver(round(saltG, 2), portion.maxSaltG)
  || isOver(round(saturatedFatG, 2), portion.maxSaturatedFatG);

/** All listed foods and the first scanned ones, which are those used last. */
export function cutItems(items: SuggestItem[]): SuggestItem[] {
  const scanned = items.filter((item) => item.code.startsWith("SCAN:"));
  return [...items.filter((item) => !item.code.startsWith("SCAN:")), ...scanned.slice(0, MAX_SCANNED)];
}

/**
 * Visits every meal of the foods that keeps all rules, and returns how many sets of foods were tried.
 * A set that is over a limit, can no longer get enough energy, or has foods that do not go together is not added to:
 * no food can mend it.
 */
export function forEachMeal(
  items: readonly SuggestItem[], need: MealNeed, minCalories: number, visit: (picks: Pick[]) => void,
): number {
  // Starches first: a meal needs one, so only a starch can be the first food.
  const foods = [...items].sort((a, b) => Number(isStarch(b)) - Number(isStarch(a)) || compareText(a.code, b.code));
  /** The most energy that one more food can add, when it comes from this place in the list or later. */
  const mostFrom = [0];
  for (const { nutrients, maxServings } of [...foods].reverse()) {
    mostFrom.unshift(Math.max(mostFrom[0], nutrients.calories * maxServings));
  }
  const picks: Pick[] = [];
  let tried = 0;

  // The sums are added up like the totals of a meal, so a sum over a limit stays over it.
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
        if (isOverLimits(moreCalories, moreSalt, moreFat, need)) continue;
        // Too little even with the richest foods that may still follow. 1 kcal is more than rounding can change.
        const places = MOST_FOODS - picks.length - 1;
        if (moreCalories + places * mostFrom[index + 1] < minCalories - 1) continue;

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

const sidesOf = (picks: Pick[]) => picks.filter(({ item }) => !isStarch(item));

/** The main dish with the side food that gives the most protein: the best meals are kept for each such pair. */
function kindOf(picks: Pick[], main: SuggestItem): string {
  const proteinOf = ({ item, servings }: Pick) => item.nutrients.proteinG * servings;
  let protein: Pick | undefined;
  for (const pick of picks) {
    if (pick.item.role === "protein" && (!protein || proteinOf(pick) > proteinOf(protein))) protein = pick;
  }
  return `${main.code}|${protein?.item.code}`;
}

function rankedMeal(picks: Pick[], main: SuggestItem, need: MealNeed, input: RankInput): RankedMeal {
  const { key, totals } = toOption(picks);
  const { proteinG, energy } = need.portion;
  const sameStyle = main.style === "other" ? 0 : input.recentStyles.filter((style) => style === main.style).length;
  const gapG = Math.abs(totals.proteinG - proteinG);
  const rank = {
    proteinStep: Math.floor(gapG / PROTEIN_STEP),
    repeats: sameStyle + (input.recentMains.has(main.code) ? 1 : 0),
    energyStep: Math.floor(Math.abs(totals.calories - (energy.min + energy.max) / 2) / ENERGY_STEP),
    saltG: totals.saltG,
    key,
  };
  return { picks, gapG, rank };
}

/** Puts a meal in its place among the best of its kind, and drops the one that falls off the end. */
function keep(best: BestMeals, kind: string, meal: RankedMeal): void {
  const meals = best.get(kind) ?? [];
  const place = meals.findIndex((other) => compareRank(meal.rank, other.rank) < 0);
  meals.splice(place < 0 ? meals.length : place, 0, meal);
  if (meals.length > MOST_MEALS) meals.pop();
  best.set(kind, meals);
}

/** The best meals of the last days are kept apart, to be offered only when there is no other. */
function searchMeals(items: readonly SuggestItem[], need: MealNeed, minCalories: number, input: RankInput) {
  const fresh: BestMeals = new Map();
  const repeated: BestMeals = new Map();
  forEachMeal(items, need, minCalories, (picks) => {
    const main = mainOf(picks);
    const meal = rankedMeal(picks, main, need, input);
    keep(input.excludedKeys.has(meal.rank.key) ? repeated : fresh, kindOf(picks, main), meal);
  });
  return fresh.size ? fresh : repeated;
}

/**
 * Up to ten of the meals, which come best first. The best one leads. Each next one has the fewest side foods in common
 * with those before it, its repeats of the last meals counted with them, of a main dish not used yet while there is one.
 */
export function varyMeals(ranked: readonly Candidate[]): Pick[][] {
  const left = ranked.map(({ picks, gapG, rank: { repeats } }) =>
    ({ picks, gapG, repeats, main: mainOf(picks).code, sides: sidesOf(picks).map(({ item }) => item.code) }));
  const mains = new Set<string>();
  /** In how many of the chosen meals each side food is. */
  const uses = new Map<string, number>();
  const costOf = ({ sides, repeats }: (typeof left)[number]) => sum(sides, (code) => uses.get(code) ?? 0) + repeats;
  const chosen: Pick[][] = [];
  while (left.length && chosen.length < MOST_MEALS) {
    const unused = left.filter(({ main }) => !mains.has(main));
    const candidates = unused.length ? unused : left;
    const mostGapG = candidates[0].gapG + MOST_EXTRA_GAP + EPSILON;
    let next = candidates[0];
    let fewest = costOf(next);
    // The best meal leads whatever it repeats.
    for (const meal of chosen.length ? candidates : []) {
      if (meal.gapG > mostGapG) continue;
      const cost = costOf(meal);
      if (cost < fewest) [next, fewest] = [meal, cost];
    }
    left.splice(left.indexOf(next), 1);
    mains.add(next.main);
    for (const code of next.sides) uses.set(code, (uses.get(code) ?? 0) + 1);
    chosen.push(next.picks);
  }
  return chosen;
}

/** Up to ten meals: the best one first, then meals as different from each other as the limits of protein allow. */
export function buildMeals(items: readonly SuggestItem[], need: MealNeed, rank: RankInput): Pick[][] {
  // Filtered before cut, so that a food that no meal can have takes no place.
  const foods = cutItems(usableItems(items, need).filter(({ nutrients }) =>
    !isOverLimits(nutrients.calories, nutrients.saltG, nutrients.saturatedFatG ?? 0, need)));
  const { min, relaxedMin } = need.portion.energy;
  let best = searchMeals(foods, need, min, rank);
  if (!best.size && relaxedMin < min) best = searchMeals(foods, need, relaxedMin, rank);

  const ranked = [...best.values()].flat().sort((a, b) => compareRank(a.rank, b.rank));
  return varyMeals(ranked);
}
