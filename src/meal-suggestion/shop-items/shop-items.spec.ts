import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AllergenKey } from "../../food-labels/types";
import { MEXT_SOURCE_PREFIX } from "../../meal-planning/mext-foods/mext-foods";
import { findItemProblems, findListProblems, findSimpleProblems } from "./check";
import { reviewTable } from "./review-table";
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

  // Made with: npx ts-node scripts/shop-items-table.ts
  it("keeps the table for the owner up to date", () =>
    expect(readFileSync(join(__dirname, "../../../docs/shop-items/danh-sach.md"), "utf8")).toBe(reviewTable()));

  it("writes the table for the owner in Vietnamese, with a comma and no guessed figure", () => {
    const rows = reviewTable().split("\n");
    expect(rows).toContain(
      "| Cơm chiên | チャーハン | 1 cốc | 170 | 350 | 8,5 | 8,8 | 56,6 | 2,2 | chưa rõ "
        + "| tôm, cua, lúa mì, trứng, sữa, đậu nành, mè (vừng), cá, nhuyễn thể (mực, ốc, sò), lúa mạch | trưa, tối | — |");
    expect(rows.filter((row) => row.startsWith("## ") || row.startsWith("### "))).toEqual([
      "## Bảng 1: Món", "### Tinh bột", "### Món trọn bữa", "### Đạm", "### Rau", "### Canh, súp", "### Trái cây, sữa",
      "## Bảng 2: Nguồn số liệu", "### Tinh bột", "### Món trọn bữa", "### Đạm", "### Rau", "### Canh, súp",
      "### Trái cây, sữa",
    ]);
  });
});
