import { fromLabels } from "../combine";
import type { ProductReading, ShopItem } from "../types";

const readingA: ProductReading = {
  product: "A", ref: "https://example.com/a", readOn: "2026-12-29", basis: "portion", grams: 110,
  calories: 180, proteinG: 5, fatG: 2, carbsG: 36, saltG: 1.0, saturatedFatG: null,
  allergensFrom: "ingredients", allergens: ["fish"], potassiumFood: false,
};

/** The salmon rice ball of combine.spec.ts. */
export const good: ShopItem = fromLabels({
  code: "SHOP:onigiri-salmon",
  name: { vi: "Cơm nắm cá hồi", ja: "鮭おにぎり", en: "Salmon rice ball" },
  portion: { vi: "1 cái", ja: "1個", en: "1 piece" },
  role: "starch", style: "rice", meals: ["breakfast", "lunch"], hasVegetables: false, maxServings: 2,
  readings: [readingA, {
    ...readingA, product: "B", ref: "PHOTO:b", readOn: "2026-12-30", grams: null,
    calories: 200, proteinG: 6, fatG: 3, carbsG: 38, saltG: 1.3, saturatedFatG: 0.5, allergens: ["soy"],
  }],
});

/** A second, small item. */
export const toast: ShopItem = {
  code: "SHOP:toast",
  name: { vi: "Bánh mì gối", ja: "食パン", en: "Sliced bread" },
  portion: { vi: "2 lát", ja: "2枚", en: "2 slices" },
  portionGrams: 120,
  nutrients: { calories: 298, proteinG: 10.7, fatG: 4.9, carbsG: 55.7, saltG: 1.42, saturatedFatG: 1.8 },
  allergens: ["wheat"],
  role: "starch", style: "bread", meals: ["breakfast"], hasVegetables: false, highPotassium: false, maxServings: 1,
  sources: [{ ref: "MEXT:01026", readOn: "2026-12-30" }],
};
