import { MEXT_SOURCE_PREFIX } from "../../meal-planning/mext-foods/mext-foods";
import { findItemProblems, findListProblems, findSimpleProblems } from "./check";
import { SHOP_ITEMS } from "./shop-items";
import { SIMPLE_ITEMS } from "./simple-items";
import type { ShopItem } from "./types";

const codesOf = (passes: (item: ShopItem) => boolean) => SHOP_ITEMS.filter(passes).map((item) => item.code).sort();
const shop = (names: string[]) => names.map((name) => `SHOP:${name}`).sort();

describe("the shop items", () => {
  it("has 56 foods without a problem", () => {
    expect(SIMPLE_ITEMS).toHaveLength(56);
    expect(SHOP_ITEMS).toHaveLength(56);
    expect(SIMPLE_ITEMS.flatMap(findSimpleProblems)).toEqual([]);
    expect(SHOP_ITEMS.flatMap(findItemProblems)).toEqual([]);
  });

  it("is enough for every meal, allergy and heart condition", () => expect(findListProblems(SHOP_ITEMS)).toEqual([]));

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
