import type { ShopItem } from "../types";

/** A made-up item: the table has no salmon rice ball, so its source is plain rice. */
export const good: ShopItem = {
  code: "SHOP:onigiri-salmon",
  name: { vi: "Cơm nắm cá hồi", ja: "鮭おにぎり", en: "Salmon rice ball" },
  portion: { vi: "1 cái", ja: "1個", en: "1 piece" },
  portionGrams: 110,
  nutrients: { calories: 190, proteinG: 5.5, fatG: 2.5, carbsG: 37, saltG: 1.3, saturatedFatG: null },
  allergens: ["fish", "soy"],
  role: "starch", style: "rice", meals: ["breakfast", "lunch"], hasVegetables: false, highPotassium: false, maxServings: 2,
  sources: [{ ref: "MEXT:01088", readOn: "2026-12-30" }],
};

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
