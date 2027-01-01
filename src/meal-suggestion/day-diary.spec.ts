import type { DiaryEntry } from "../advice/advice-facts";
import { summarizeDay } from "./day-diary";

const TODAY = "2026-12-30";
const SHOP_FOOD = 110;
const MEXT_FOOD = 205;
const MEASURED = new Set([SHOP_FOOD, MEXT_FOOD]);

/** A quick entry at lunch with no salt and no saturated fat written down. */
const entry = (fields: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 1, meal: "lunch", dayKey: TODAY, foodId: null, name: "food", savedMeal: false, calories: 300,
  proteinG: 10, sodiumMg: 0, saturatedFatG: 0, hasSaturatedFat: false, incompleteNutrients: [],
  loggedCreatedAt: new Date("2026-12-30T03:00:00Z"), label: null, labelScannedAt: null, ...fields,
});

const ZERO_LABEL: Partial<DiaryEntry> = {
  foodId: 7,
  label: {
    nameJa: "", nameVi: "", nameEn: "", brand: "",
    basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
    nutrients: {
      calories: 300, proteinG: null, fatG: null, carbsG: null, saltG: 0, sugarsG: null, fiberG: null, saturatedFatG: null,
    },
    estimated: false, ingredientsJa: "", ingredientsVi: "", ingredientsEn: "",
    allergens: [], ingredientsComplete: false, ingredientsConfirmed: false,
  },
  labelScannedAt: new Date("2026-12-29T00:00:00Z"),
};

it.each<[string, Partial<DiaryEntry>, boolean]>([
  ["a quick entry", {}, false],
  ["a saved meal with salt", { savedMeal: true, sodiumMg: 500 }, false],
  ["a partial figure", { foodId: 7, sodiumMg: 500, incompleteNutrients: ["sodiumMg"] }, false],
  ["a label that prints 0", ZERO_LABEL, true],
  ["a food of the shop list", { foodId: SHOP_FOOD }, true],
  ["a food of the MEXT table", { foodId: MEXT_FOOD }, true],
  ["water without energy", { calories: 0 }, true],
])("reads salt 0 of %s", (_, fields, known) => {
  expect(summarizeDay([entry(fields)], TODAY, MEASURED).saltUnknown).toBe(!known);
});

it.each<[string, Partial<DiaryEntry>, boolean]>([
  ["a quick entry", {}, false],
  ["a saved meal with saturated fat", { savedMeal: true, saturatedFatG: 2 }, false],
  ["a partial figure", { foodId: 7, saturatedFatG: 2, incompleteNutrients: ["saturatedFatG"] }, false],
  ["a logged figure", { saturatedFatG: 2 }, true],
  ["a shop food that states 0", { foodId: SHOP_FOOD, hasSaturatedFat: true }, true],
  ["water without energy", { calories: 0 }, true],
])("reads the saturated fat of %s", (_, fields, known) => {
  expect(summarizeDay([entry(fields)], TODAY, MEASURED).saturatedFatUnknown).toBe(!known);
});

it("does not take a missing saturated fat of a shop food for 0", () => {
  const diary = summarizeDay([entry({ foodId: SHOP_FOOD, hasSaturatedFat: false })], TODAY, MEASURED);
  expect(diary).toMatchObject({ saltUnknown: false, saturatedFatUnknown: true });
});

it("adds up today only, by meal", () => {
  const empty = { entries: 0, calories: 0, proteinG: 0, saltG: 0, saturatedFatG: 0 };
  const diary = summarizeDay([
    entry({ meal: "breakfast", calories: 200, proteinG: 8, sodiumMg: 591, saturatedFatG: 1.5 }),
    entry({ meal: "breakfast", calories: 100, proteinG: 2, saturatedFatG: 0.5 }),
    entry({ meal: "breakfast", calories: 0, proteinG: 0 }),
    entry({ meal: "snack", calories: 150, proteinG: 3, sodiumMg: 100, saturatedFatG: 1 }),
    entry({ meal: "dinner", dayKey: "2026-12-29", sodiumMg: 900 }),
  ], TODAY, MEASURED);

  expect(diary.slots.breakfast).toMatchObject({ entries: 2, calories: 300, proteinG: 10, saturatedFatG: 2 });
  expect(diary.slots.breakfast.saltG).toBeCloseTo(1.501, 3);
  expect(diary.slots.snack).toMatchObject({ entries: 1, calories: 150, proteinG: 3, saturatedFatG: 1 });
  expect(diary.slots.lunch).toEqual(empty);
  expect(diary.slots.dinner).toEqual(empty);
});

it("adds the salt of a line without energy, but does not count it as an entry", () => {
  const diary = summarizeDay([entry({ calories: 0, sodiumMg: 591 })], TODAY, MEASURED);

  expect(diary.slots.lunch.entries).toBe(0);
  expect(diary.slots.lunch.saltG).toBeCloseTo(1.501, 3);
});
