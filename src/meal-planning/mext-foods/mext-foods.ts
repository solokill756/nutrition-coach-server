import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FoodNutritionEntity } from "../entities/food-nutrition.entity";
import { INGREDIENT_CODES } from "./ingredient-codes";

type Measured = "calories" | "protein" | "fat" | "carbs" | "sodium";
/** null: not measured. `salt` is the 食塩相当量 of the table in grams, kept to check the sodium. */
type MaybeMeasured =
  | "fiber" | "cholesterol" | "potassium" | "calcium" | "magnesium" | "phosphorus" | "iron" | "zinc" | "vitaminA"
  | "vitaminD" | "vitaminE" | "vitaminK" | "vitaminB6" | "vitaminB12" | "folateDfe" | "vitaminC" | "salt" | "saturatedFat"
  | "sugars";

/** One food of the Standard Tables of Food Composition in Japan, per 100 g of the part that is eaten. */
export type MextFood = {
  code: string;
  group: string;
  nameVi: string;
  nameJa: string;
  /** The name as the table gives it. */
  original: string;
  also: string[];
} & Record<Measured, number> & Record<MaybeMeasured, number | null>;

/** Made by scripts/mext-foods/convert.py; everyday foods come first. The build copies the file next to this one. */
function readFoods(): MextFood[] {
  const { columns, foods } = JSON.parse(readFileSync(join(__dirname, "data.json"), "utf8")) as {
    columns: string[];
    foods: unknown[][];
  };
  return foods.map((values) => Object.fromEntries(columns.map((column, i) => [column, values[i]])) as MextFood);
}

export const MEXT_FOODS = readFoods();

export const MEXT_SOURCE_PREFIX = "MEXT:";

/** Without the headings of the table in brackets, which say the group of a food and not what it is. */
const withoutHeadings = (original: string) => original.replace(/＜[^＞]*＞|（[^）]*）|［[^］]*］/g, " ").replace(/\s+/g, " ").trim();

export type MextFoodRow = Omit<FoodNutritionEntity, "id" | "delFlag" | "createdAt" | "updatedAt">;

export function toFoodRow(food: MextFood): MextFoodRow {
  const { code, group, original, also, salt, fiber, nameVi, nameJa, ...nutrients } = food;
  const names = new Set([nameVi, nameJa, ...also, withoutHeadings(original)].filter(Boolean));
  return {
    ...nutrients,
    foodName: `${nameVi} (${nameJa.replace(/（/g, " ").replace(/）/g, "")})`,
    nameVi,
    nameJa,
    searchNames: `|${[...names].join("|")}|`,
    sourceCode: MEXT_SOURCE_PREFIX + code,
    isIngredient: INGREDIENT_CODES.has(code),
    // The column cannot say "not measured".
    fiber: fiber ?? 0,
    // The app shows the category as a brand.
    category: null,
    fdcId: null,
    userId: null,
    servingSize: 100,
    servingUnit: "g",
    servingsPerContainer: 1,
    isVerified: true,
  };
}
