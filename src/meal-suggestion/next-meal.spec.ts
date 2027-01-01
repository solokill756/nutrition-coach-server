import { FIXTURE, pick } from "./__fixtures__/items";
import { MAIN_MEALS, mealByClock, nextMeal } from "./next-meal";

it("lists the main meals in the order of the day", () => {
  expect(MAIN_MEALS).toEqual(["breakfast", "lunch", "dinner"]);
});

it.each([["18:59", null], ["19:00", "breakfast"], ["00:59", "breakfast"], ["01:00", "lunch"], ["05:59", "lunch"],
  ["06:00", "dinner"], ["12:59", "dinner"], ["13:00", null]])("at %s UTC it is %s in Japan", (time, meal) =>
  expect(mealByClock(new Date(`2026-12-30T${time}:00Z`), 540)).toBe(meal));

it("moves on over eaten meals and never back", () => {
  expect(nextMeal("breakfast", new Set(["breakfast"]))).toBe("lunch");
  expect(nextMeal("lunch", new Set())).toBe("lunch"); // a breakfast nobody wrote down does not bring breakfast back
  expect(nextMeal("lunch", new Set(["lunch", "dinner"]))).toBeNull();
  expect(nextMeal(null, new Set())).toBeNull();
});

describe("sample foods", () => {
  it("has 15 foods with their own codes and food ids 101 to 115 in order", () => {
    expect(FIXTURE).toHaveLength(15);
    expect(new Set(FIXTURE.map((item) => item.code)).size).toBe(15);
    expect(FIXTURE.map((item) => item.foodId)).toEqual(Array.from({ length: 15 }, (_, i) => 101 + i));
  });

  it("writes a row out in full", () => {
    expect(pick("tuna-egg-salad")).toEqual({
      servings: 1,
      item: {
        code: "SHOP:tuna-egg-salad",
        foodId: 110,
        name: { vi: "tuna-egg-salad", ja: "ja tuna-egg-salad", en: "tuna-egg-salad" },
        portion: { vi: "1 phần", ja: "1人前", en: "1 portion" },
        portionGrams: null,
        nutrients: { calories: 80, proteinG: 5.5, fatG: 0, carbsG: 0, saltG: 0.5, saturatedFatG: null },
        allergens: ["fish", "egg", "soy"],
        role: "vegetable",
        style: "other",
        meals: ["breakfast", "lunch", "dinner"],
        hasVegetables: true,
        highPotassium: false,
        maxServings: 1,
      },
    });
  });

  it("keeps an empty allergen list and a second serving", () => {
    expect(pick("rice-150", 2)).toMatchObject({ servings: 2, item: { foodId: 102, allergens: [], maxServings: 1 } });
  });

  it("refuses a name it does not have", () => {
    expect(() => pick("ramen")).toThrow("ramen");
  });
});
