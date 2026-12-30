import type { AllergenKey } from "../../food-labels/types";
import { MEXT_SOURCE_PREFIX } from "../../meal-planning/mext-foods/mext-foods";
import { findItemProblems, findListProblems, findSimpleProblems } from "./check";
import { SHOP_ITEMS } from "./shop-items";
import { SIMPLE_ITEMS } from "./simple-items";
import type { ShopItem } from "./types";

const codesOf = (passes: (item: ShopItem) => boolean) => SHOP_ITEMS.filter(passes).map((item) => item.code).sort();
const shop = (names: string[]) => names.map((name) => `SHOP:${name}`).sort();

describe("the shop items", () => {
  it("has 55 foods without a problem", () => {
    expect(SIMPLE_ITEMS).toHaveLength(55);
    expect(SHOP_ITEMS).toHaveLength(55);
    expect(SIMPLE_ITEMS.flatMap(findSimpleProblems)).toEqual([]);
    expect(SHOP_ITEMS.flatMap(findItemProblems)).toEqual([]);
  });

  it("is enough for every meal, allergy and heart condition", () => expect(findListProblems(SHOP_ITEMS)).toEqual([]));

  // Shops salt it more than the table does, so it comes in through scanned labels.
  it("leaves the salted rice ball out", () =>
    expect(SHOP_ITEMS.map((item) => item.code)).not.toContain("SHOP:onigiri-salt"));

  // The whole result, so that an allergen dropped by hand or by the name matching shows.
  it.each<[string, AllergenKey[]]>([
    ["onigiri-grilled", ["barley_rye", "egg", "fish", "mollusc", "sesame", "soy", "wheat"]],
    ["bean-sprout-namul", ["barley_rye", "fish", "milk", "sesame", "soy", "wheat"]],
    ["rolled-omelette", ["barley_rye", "egg", "fish", "mollusc", "soy", "wheat"]],
    ["hamburg", ["barley_rye", "egg", "milk", "mollusc", "sesame", "soy", "wheat"]],
    ["chicken-stew", ["barley_rye", "egg", "fish", "milk", "mollusc", "sesame", "soy", "wheat"]],
    ["fried-rice", ["barley_rye", "crab", "egg", "fish", "milk", "mollusc", "sesame", "shrimp", "soy", "wheat"]],
    ["gyoza", ["barley_rye", "crab", "egg", "fish", "milk", "mollusc", "sesame", "shrimp", "soy", "wheat"]],
    ["mapo-tofu", ["barley_rye", "crab", "egg", "fish", "milk", "mollusc", "sesame", "shrimp", "soy", "wheat"]],
    ["karaage", ["barley_rye", "egg", "fish", "milk", "sesame", "soy", "wheat"]],
    ["chicken-nuggets", ["barley_rye", "egg", "fish", "milk", "sesame", "soy", "wheat"]],
    ["hijiki", ["barley_rye", "egg", "fish", "sesame", "soy", "wheat"]],
    ["boiled-egg", ["egg"]],
    ["milk-low-fat", ["milk"]],
    ["oyakodon-topping", ["barley_rye", "egg", "fish", "soy", "wheat"]],
    ["yakitori-can", ["barley_rye", "sesame", "soy", "wheat"]],
    ["soy-milk", ["milk", "soy"]],
    ["rice-small", []],
    ["rice-large", []],
  ])("tells the allergens of %s", (name, allergens) =>
    expect(SHOP_ITEMS.find((item) => item.code === `SHOP:${name}`)?.allergens).toEqual(allergens));

  it("marks these as rich in potassium", () =>
    expect(codesOf((item) => item.highPotassium)).toEqual(shop(["banana", "chicken-stew", "pork-soup", "pumpkin-soup"])));

  it("knows which foods have no saturated fat in the table", () =>
    expect(codesOf((item) => item.nutrients.saturatedFatG === null)).toEqual(shop([
      "fried-rice", "hamburg", "oyakodon-topping", "mapo-tofu", "chicken-stew", "kinpira", "hijiki", "dried-daikon",
      "green-beans-sesame", "bean-sprout-namul", "happosai", "pork-soup", "pumpkin-soup",
    ])));

  it("takes every figure from the table", () => {
    for (const item of SHOP_ITEMS) {
      expect(item.sources).toHaveLength(1);
      expect(item.sources[0].ref.startsWith(MEXT_SOURCE_PREFIX)).toBe(true);
    }
  });
});
