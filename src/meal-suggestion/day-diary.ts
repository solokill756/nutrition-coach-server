import type { DiaryEntry } from "../advice/advice-facts";
import { knownGrams, type Nutrient, sum } from "../advice/advice-amounts";
import { sodiumMgToSaltG } from "../nutrition/japan-limits";
import { MEAL_SPLIT_SLOTS, type MealSplitSlot } from "../nutrition/meal-splits";

/** What was written down at one meal. Amounts that are not known add nothing, so they are minimums. */
export type SlotAmounts = { entries: number; calories: number; proteinG: number; saltG: number; saturatedFatG: number };
export type DayDiary = { slots: Record<MealSplitSlot, SlotAmounts>; saltUnknown: boolean; saturatedFatUnknown: boolean };

const FIGURE_KEYS: Record<Nutrient, string> = { salt: "sodiumMg", saturatedFat: "saturatedFatG" };

/** A measured food comes from a table that always states salt, but not always saturated fat. */
function isUnknown(entry: DiaryEntry, nutrient: Nutrient, measuredFoodIds: ReadonlySet<number>): boolean {
  if (entry.foodId !== null && measuredFoodIds.has(entry.foodId)) {
    return nutrient === "saturatedFat" && !entry.hasSaturatedFat;
  }
  return entry.savedMeal
    || entry.incompleteNutrients.includes(FIGURE_KEYS[nutrient])
    || knownGrams(entry, nutrient) === null;
}

/**
 * Sums up today's diary by meal. A line without energy, such as water, is not an entry and leaves nothing unknown,
 * but what it does have is added.
 */
export function summarizeDay(entries: DiaryEntry[], todayKey: string, measuredFoodIds: ReadonlySet<number>): DayDiary {
  const today = entries.filter((entry) => entry.dayKey === todayKey);
  const withEnergy = today.filter((entry) => entry.calories > 0);
  const slots = {} as Record<MealSplitSlot, SlotAmounts>;
  for (const slot of MEAL_SPLIT_SLOTS) {
    const logged = today.filter((entry) => entry.meal === slot);
    slots[slot] = {
      entries: logged.filter((entry) => entry.calories > 0).length,
      calories: sum(logged, (entry) => entry.calories),
      proteinG: sum(logged, (entry) => entry.proteinG),
      saltG: sum(logged, (entry) => sodiumMgToSaltG(entry.sodiumMg)),
      saturatedFatG: sum(logged, (entry) => entry.saturatedFatG),
    };
  }
  return {
    slots,
    saltUnknown: withEnergy.some((entry) => isUnknown(entry, "salt", measuredFoodIds)),
    saturatedFatUnknown: withEnergy.some((entry) => isUnknown(entry, "saturatedFat", measuredFoodIds)),
  };
}
