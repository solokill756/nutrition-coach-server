import type { AllergenKey } from "../../food-labels/types";
import type { MainMeal, ShopItem, ShopItemRole, ShopItemStyle, SuggestItem } from "../shop-items/types";
import type { Pick } from "../types";

const ALL: MainMeal[] = ["breakfast", "lunch", "dinner"];
const LATER: MainMeal[] = ["lunch", "dinner"];

type Flags = { max2?: true; highPotassium?: true; vegetables?: true };
type Row = [
  slug: string, role: ShopItemRole, style: ShopItemStyle, meals: MainMeal[],
  calories: number, proteinG: number, saltG: number, saturatedFatG: number | null,
  flags: Flags, allergens: AllergenKey[],
];

// Invented numbers for tests. Later tests depend on every value and on the order.
const ROWS: Row[] = [
  ["onigiri-salmon", "starch", "rice", ALL, 178, 4.5, 1.0, 0.3, { max2: true }, ["fish", "soy", "wheat"]],
  ["rice-150", "starch", "rice", ALL, 234, 3.8, 0, 0.1, {}, []],
  ["sandwich-chicken-egg", "full_meal", "bread", ALL, 267, 19, 1.4, 2.5, {}, ["egg", "milk", "soy", "wheat"]],
  ["cup-noodle", "full_meal", "noodle", ALL, 347, 10.5, 5.0, 6, {}, ["egg", "milk", "soy", "wheat", "shrimp", "sesame"]],
  ["soba-cold", "full_meal", "noodle", LATER, 330, 13, 2.6, 0.4, {}, ["buckwheat", "wheat", "soy", "fish"]],
  ["salad-chicken", "protein", "other", ALL, 110, 24, 1.2, 0.4, {}, []],
  ["tofu-150", "protein", "other", ALL, 84, 7.5, 0, 0.8, {}, ["soy"]],
  ["natto", "protein", "other", ALL, 85, 7.5, 0.5, 0.7, {}, ["soy", "wheat"]],
  ["green-salad", "vegetable", "other", ALL, 22, 1, 0.1, 0, { vegetables: true }, []],
  ["tuna-egg-salad", "vegetable", "other", ALL, 80, 5.5, 0.5, null, { vegetables: true }, ["fish", "egg", "soy"]],
  ["yogurt-plain", "fruit_dairy", "other", ALL, 56, 3.6, 0.1, 1.9, {}, ["milk"]],
  ["banana", "fruit_dairy", "other", ALL, 82, 0.9, 0, 0, { highPotassium: true }, []],
  ["mikan", "fruit_dairy", "other", ALL, 45, 0.6, 0, 0, {}, []],
  ["tonjiru", "soup", "other", ALL, 128, 10, 2.6, 1.5, { vegetables: true }, ["soy", "wheat", "fish"]],
  ["bento-chicken", "full_meal", "rice", LATER, 520, 27, 2.5, 3.5, { vegetables: true }, ["egg", "soy", "wheat"]],
];

export const FIXTURE: readonly SuggestItem[] = ROWS.map(
  ([slug, role, style, meals, calories, proteinG, saltG, saturatedFatG, flags, allergens], index) => ({
    code: `SHOP:${slug}`,
    foodId: 101 + index,
    name: { vi: slug, ja: `ja ${slug}`, en: slug },
    portion: { vi: "1 phần", ja: "1人前", en: "1 portion" },
    portionGrams: null,
    nutrients: { calories, proteinG, fatG: 0, carbsG: 0, saltG, saturatedFatG },
    allergens,
    role,
    style,
    meals,
    hasVegetables: flags.vegetables ?? false,
    highPotassium: flags.highPotassium ?? false,
    maxServings: flags.max2 ? 2 : 1,
  }),
);

/** The same foods as they stand in the list, before they have a food id. */
export const LISTED: readonly ShopItem[] = FIXTURE.map(({ foodId: _foodId, ...item }) => ({
  ...item, code: item.code as ShopItem["code"], portionGrams: 100, sources: [{ ref: "MEXT:00000", readOn: "2026-12-30" }],
}));

/** A sample food by its name, as it would stand in a meal. */
export const pick = (slug: string, servings: 1 | 2 = 1): Pick => {
  const item = FIXTURE.find((food) => food.code === `SHOP:${slug}`);
  if (!item) throw new Error(`No sample food named ${slug}`);
  return { item, servings };
};
