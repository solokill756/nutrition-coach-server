import { MEXT_FOODS, MEXT_SOURCE_PREFIX, type MextFood } from "../../meal-planning/mext-foods/mext-foods";
import { sodiumMgToSaltG } from "../../nutrition/japan-limits";
import { allergensOfTexts, namesPotassiumFood } from "./ingredients";
import type { ShopItem, SimpleItem } from "./types";

// toFixed first: 2.15 * 10 is 21.499999999999996.
export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(Number((value * factor).toFixed(6))) / factor;
}

function roundNutrients(nutrients: ShopItem["nutrients"]): ShopItem["nutrients"] {
  const { calories, proteinG, fatG, carbsG, saltG, saturatedFatG } = nutrients;
  return {
    calories: round(calories, 0),
    proteinG: round(proteinG, 1),
    fatG: round(fatG, 1),
    carbsG: round(carbsG, 1),
    saltG: round(saltG, 2),
    saturatedFatG: saturatedFatG === null ? null : round(saturatedFatG, 1),
  };
}

export function mextFood(itemCode: string, mext: string): MextFood {
  const food = MEXT_FOODS.find((candidate) => candidate.code === mext);
  if (!food) throw new Error(`${itemCode}: no MEXT food ${mext}`);
  return food;
}

/** Everything a plain food is called. The table may say more about it than the item's own names. */
export function namesOf(item: SimpleItem, food: MextFood): string[] {
  return [...Object.values(item.name), food.nameJa, food.original, ...food.also, food.nameVi];
}

export function fromMext(item: SimpleItem): ShopItem {
  const { mext, grams, addedOn, contains = [], mayHavePotassiumFood = false, ...described } = item;
  const food = mextFood(item.code, mext);
  const factor = grams / 100;
  const names = namesOf(item, food);
  return {
    ...described,
    portionGrams: round(grams, 0),
    nutrients: roundNutrients({
      calories: food.calories * factor,
      proteinG: food.protein * factor,
      fatG: food.fat * factor,
      carbsG: food.carbs * factor,
      saltG: sodiumMgToSaltG(food.sodium) * factor,
      saturatedFatG: food.saturatedFat === null ? null : food.saturatedFat * factor,
    }),
    // What was written by hand only adds to what the names tell.
    allergens: [...new Set([...allergensOfTexts(names), ...contains])].sort(),
    highPotassium: mayHavePotassiumFood || names.some(namesPotassiumFood),
    sources: [{ ref: `${MEXT_SOURCE_PREFIX}${mext}`, readOn: addedOn }],
  };
}
