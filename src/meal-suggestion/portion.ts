import { sum } from "../advice/advice-amounts";
import { MEAL_SPLIT_SLOTS, type MealSplitsFraction } from "../nutrition/meal-splits";
import type { DayDiary } from "./day-diary";
import { MAIN_MEALS } from "./next-meal";
import type { MainMeal } from "./shop-items/types";

export type DayLimits = { calories: number; proteinG: number; saltG: number; saturatedFatG: number };

export type MealPortion = {
  energy: { min: number; relaxedMin: number; max: number };
  proteinG: number; maxSaltG: number; maxSaturatedFatG: number;
};

// All shares of the meal's usual amount, which is the day's limit times the meal's share of the day.
const EATEN_FROM = 0.5;
const LEAST_PORTION = 0.6;
const MOST_PORTION = 1.2;
const MOST_PORTION_IF_UNKNOWN = 1;

// Shares of what the meal still has room for.
const MIN_ENERGY = 0.75;
const RELAXED_MIN_ENERGY = 0.6;
const MAX_ENERGY = 1.1;

/** A meal is eaten when the user says so, when half of its usual energy is logged, or when it has no share. */
export function eatenMeals(
  diary: DayDiary, calories: number, splits: MealSplitsFraction, byButton: ReadonlySet<MainMeal>,
): Set<MainMeal> {
  return new Set(MAIN_MEALS.filter((meal) => byButton.has(meal)
    || splits[meal] === 0
    || diary.slots[meal].calories >= EATEN_FROM * calories * splits[meal]));
}

/** What the next meal may have, from what is left of the day's limits. Not rounded. */
export function mealPortion({ limits, splits, diary, meal, eaten, raiseEnergy }: {
  limits: DayLimits; splits: MealSplitsFraction; diary: DayDiary; meal: MainMeal;
  eaten: ReadonlySet<MainMeal>; raiseEnergy: boolean;
}): MealPortion {
  const position = MAIN_MEALS.indexOf(meal);
  const otherSlots = MEAL_SPLIT_SLOTS.filter((slot) => slot !== meal);
  // A meal that has passed with nothing written down counts as eaten as usual.
  const skipped = MAIN_MEALS.slice(0, position).filter((earlier) => diary.slots[earlier].entries === 0);
  // The snack is still to come until dinner is eaten.
  const later = sum(MAIN_MEALS.slice(position + 1).filter((next) => !eaten.has(next)), (next) => splits[next])
    + (eaten.has("dinner") ? 0 : splits.snack);
  const logged = diary.slots[meal];

  const portionOf = (amount: keyof DayLimits, unknown = false) => {
    const usual = limits[amount] * splits[meal];
    const left = limits[amount]
      - sum(otherSlots, (slot) => diary.slots[slot][amount])
      - sum(skipped, (earlier) => limits[amount] * splits[earlier]);
    // Never NaN: every comparison with it is false, so a NaN limit would let any food through.
    const fair = splits[meal] + later > 0 ? left * splits[meal] / (splits[meal] + later) : 0;
    const most = (unknown ? MOST_PORTION_IF_UNKNOWN : MOST_PORTION) * usual;
    return { usual, portion: Math.min(Math.max(fair, LEAST_PORTION * usual), most) };
  };

  const calories = portionOf("calories");
  const rest = calories.portion - logged.calories;
  // With what is already logged, the whole meal never goes under the least portion.
  const floor = LEAST_PORTION * calories.usual - logged.calories;
  const raisedMin = calories.usual - logged.calories;
  const energy = raiseEnergy
    ? { min: raisedMin, relaxedMin: raisedMin, max: MOST_PORTION * calories.usual - logged.calories }
    : {
      min: Math.max(MIN_ENERGY * rest, floor),
      relaxedMin: Math.max(RELAXED_MIN_ENERGY * rest, floor),
      max: MAX_ENERGY * rest,
    };

  return {
    energy,
    proteinG: Math.max(0, limits.proteinG * splits[meal] - logged.proteinG),
    maxSaltG: Math.max(0, portionOf("saltG", diary.saltUnknown).portion - logged.saltG),
    maxSaturatedFatG: Math.max(0, portionOf("saturatedFatG", diary.saturatedFatUnknown).portion - logged.saturatedFatG),
  };
}
