import type { AllergenKey } from "../../food-labels/types";
import { MEXT_FOODS, MEXT_SOURCE_PREFIX, type MextFood } from "../../meal-planning/mext-foods/mext-foods";
import { sodiumMgToSaltG } from "../../nutrition/japan-limits";
import { allergensOfNames, allergensOfTexts, namesPotassiumFood } from "./ingredients";
import type { PackagedItem, ProductReading, ShopItem, ShopItemRole, SimpleItem } from "./types";

// Allergens a page may leave out, by what it lists. They count as contained.
const NOT_IN_RECOMMENDED: AllergenKey[] = ["fish", "mollusc", "barley_rye", "other_nut"];
const NOT_COVERED: Record<ProductReading["allergensFrom"], AllergenKey[]> = {
  ingredients: [],
  recommended: NOT_IN_RECOMMENDED,
  mandatory: [...NOT_IN_RECOMMENDED, "cashew", "soy", "sesame"],
};

// Roles that may hold potatoes or the like without saying so in their name.
const MAY_HIDE_POTASSIUM: ShopItemRole[] = ["soup", "full_meal", "vegetable"];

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

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

const hasPotassiumName = (names: string[]) => names.some(namesPotassiumFood);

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
    highPotassium: mayHavePotassiumFood || hasPotassiumName(names),
    sources: [{ ref: `${MEXT_SOURCE_PREFIX}${mext}`, readOn: addedOn }],
  };
}

/** The numbers of one portion of the labelled product. */
function perPortion(code: string, reading: ProductReading) {
  if (reading.basis === "100g" && reading.grams === null) throw new Error(`${code}: a reading per 100 g needs the grams`);
  const factor = reading.basis === "100g" ? reading.grams! / 100 : 1;
  return {
    calories: reading.calories * factor,
    proteinG: reading.proteinG * factor,
    fatG: reading.fatG * factor,
    carbsG: reading.carbsG * factor,
    saltG: reading.saltG * factor,
    saturatedFatG: reading.saturatedFatG === null ? null : reading.saturatedFatG * factor,
  };
}

/** One generic item out of the labels of real products of the same kind. */
export function fromLabels(item: PackagedItem): ShopItem {
  const { readings, saturatedFatFrom, ...described } = item;
  const portions = readings.map((reading) => perPortion(item.code, reading));
  const weights = readings.flatMap((reading) => (reading.grams === null ? [] : [reading.grams]));
  if (weights.length === 0) throw new Error(`${item.code}: no reading has the grams`);
  const portionGrams = average(weights);
  const fatG = average(portions.map((portion) => portion.fatG));
  const sources = readings.map(({ ref, readOn }) => ({ ref, readOn }));

  const labelled = portions.flatMap((portion) => (portion.saturatedFatG === null ? [] : [portion.saturatedFatG]));
  let saturatedFatG: number | null = null;
  if (labelled.length === portions.length) {
    saturatedFatG = Math.max(...labelled);
  } else if (saturatedFatFrom) {
    const per100g = mextFood(item.code, saturatedFatFrom).saturatedFat;
    if (per100g !== null) {
      saturatedFatG = Math.min((per100g * portionGrams) / 100, fatG);
      sources.push({ ref: `${MEXT_SOURCE_PREFIX}${saturatedFatFrom}`, readOn: readings[0].readOn });
    }
  }

  return {
    ...described,
    portionGrams: round(portionGrams, 0),
    nutrients: roundNutrients({
      calories: average(portions.map((portion) => portion.calories)),
      proteinG: average(portions.map((portion) => portion.proteinG)),
      fatG,
      carbsG: average(portions.map((portion) => portion.carbsG)),
      saltG: Math.max(...portions.map((portion) => portion.saltG)),
      saturatedFatG,
    }),
    allergens: [...new Set([
      ...readings.flatMap((reading) => [...reading.allergens, ...NOT_COVERED[reading.allergensFrom]]),
      ...allergensOfNames(item.name),
    ])].sort(),
    highPotassium: hasPotassiumName(Object.values(item.name))
      || readings.some((reading) => reading.potassiumFood)
      || (MAY_HIDE_POTASSIUM.includes(item.role) && readings.some((reading) => reading.allergensFrom !== "ingredients")),
    sources,
  };
}
