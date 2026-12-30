import { saltToSodiumMg } from "../../food-labels/units";
import type { MextFoodRow } from "../../meal-planning/mext-foods/mext-foods";
import type { ShopItem } from "./types";

export const SHOP_SOURCE_PREFIX = "SHOP:";

export type ShopFoodRow = MextFoodRow & { delFlag: boolean };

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
    // The list has no fibre, and the column cannot say "not measured".
    fiber: 0,
    servingSize: 1,
    servingUnit: "serving",
    servingsPerContainer: 1,
    isIngredient: false,
    isVerified: true,
    delFlag: false,
    userId: null,
    category: null,
    fdcId: null,
    cholesterol: null,
    sugars: null,
    potassium: null,
    calcium: null,
    iron: null,
    magnesium: null,
    phosphorus: null,
    zinc: null,
    vitaminA: null,
    vitaminC: null,
    vitaminD: null,
    vitaminE: null,
    vitaminK: null,
    vitaminB6: null,
    vitaminB12: null,
    folateDfe: null,
  };
}
