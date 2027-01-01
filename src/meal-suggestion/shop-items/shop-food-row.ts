import { saltToSodiumMg } from "../../food-labels/units";
import { MEXT_SOURCE_PREFIX, type MextFoodRow, toFoodRow } from "../../meal-planning/mext-foods/mext-foods";
import { mextFood, round } from "./combine";
import type { ShopItem } from "./types";

export const SHOP_SOURCE_PREFIX = "SHOP:";

export type ShopFoodRow = MextFoodRow & { delFlag: boolean };

/** What the list does not say of a food. */
const OTHER_NUTRIENTS = [
  "fiber", "cholesterol", "sugars", "potassium", "calcium", "iron", "magnesium", "phosphorus", "zinc", "vitaminA",
  "vitaminC", "vitaminD", "vitaminE", "vitaminK", "vitaminB6", "vitaminB12", "folateDfe",
] as const;
type OtherNutrients = Pick<ShopFoodRow, (typeof OTHER_NUTRIENTS)[number]>;

/**
 * One portion of the item's food in the MEXT table. As in the rows of that table, a trace is 0 and what was not measured
 * is null, but 0 for fibre: its column cannot say "not measured".
 */
function otherNutrients({ code, sources, portionGrams }: ShopItem): OtherNutrients {
  const ref = sources.find((source) => source.ref.startsWith(MEXT_SOURCE_PREFIX))?.ref ?? "";
  const per100g = toFoodRow(mextFood(code, ref.slice(MEXT_SOURCE_PREFIX.length)));
  return Object.fromEntries(OTHER_NUTRIENTS.map((nutrient) => {
    const amount = per100g[nutrient];
    // Four decimals keep the smallest figure and drop what is only noise of the multiplication.
    return [nutrient, amount === null ? null : round((amount * portionGrams) / 100, 4)];
  })) as OtherNutrients;
}

/** The "Food" row of a shop food: one serving is one portion of the item. */
export function toShopFoodRow(item: ShopItem): ShopFoodRow {
  const { name, portion, nutrients } = item;
  return {
    foodName: `${name.vi}, ${portion.vi} (${name.ja})`,
    sourceCode: item.code,
    nameVi: name.vi,
    nameJa: name.ja,
    searchNames: `|${name.vi}|${name.ja}|${name.en}|`,
    calories: nutrients.calories,
    protein: nutrients.proteinG,
    fat: nutrients.fatG,
    carbs: nutrients.carbsG,
    sodium: saltToSodiumMg(nutrients.saltG),
    saturatedFat: nutrients.saturatedFatG,
    ...otherNutrients(item),
    servingSize: 1,
    servingUnit: "serving",
    servingsPerContainer: 1,
    isIngredient: false,
    isVerified: true,
    delFlag: false,
    userId: null,
    category: null,
    fdcId: null,
  };
}
