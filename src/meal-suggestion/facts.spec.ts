import { type DiaryInput, buildAdviceData, type LoggedItem } from "../advice/advice-facts";
import { adviceGate } from "../advice/advice-gate";
import { saltGToSodiumMg } from "../nutrition/japan-limits";
import { advice, CUP_NOODLES, fattyDays, saltyDays } from "./__fixtures__/advice";
import { pick } from "./__fixtures__/items";
import { NAM, TEN } from "./__fixtures__/meals";
import { buildFacts } from "./facts";
import { toOption } from "./meal-rules";
import type { ShopItemStyle } from "./shop-items/types";
import type { FactKind, Pick } from "./types";

const keyOf = (picks: Pick[]) => toOption(picks).key;
/** Meals of TEN by their place, the first being 1. */
const ten = (...places: number[]) => places.map((place) => keyOf(TEN[place - 1]));

const facts = (meals = TEN, data = advice(), recent: ShopItemStyle[] = []) => buildFacts(meals, NAM, data, recent);
const factOf = (kind: FactKind, ...args: Parameters<typeof facts>) => facts(...args).find((fact) => fact.kind === kind);

/** The same meal with another salt total, taken up by its first food. */
const withSalt = (picks: Pick[], saltG: number): Pick[] => {
  const [first, ...others] = picks;
  const rest = toOption(others).totals.saltG;
  const nutrients = { ...first.item.nutrients, saltG: (saltG - rest) / first.servings };
  return [{ item: { ...first.item, nutrients }, servings: first.servings }, ...others];
};

it("has ten meals with the figures the tests below rely on", () => {
  expect(TEN.map((picks) => toOption(picks).totals.saltG))
    .toEqual([1.7, 2.7, 2.5, 2.7, 2.8, 2.5, 2.2, 2.5, 2.6, 2.5]);
  expect(toOption(TEN[1]).totals.proteinG).toBe(44.9);
});

it("compares all the meals, not only the first three", () => {
  expect(factOf("most_protein")?.mealKeys).toEqual(ten(2));
  const tied = TEN.map((picks, index) => (index === 7 ? withSalt(picks, 1.7) : picks));
  expect(factOf("least_salt", tied)).toBeUndefined();
  expect(factOf("least_salt", tied.slice(0, 7))?.mealKeys).toEqual(ten(1));

  const changed = [...TEN.slice(0, 8), withSalt(TEN[8], 1.0), TEN[9]];
  expect(factOf("least_salt", changed)?.mealKeys).toEqual([keyOf(changed[8])]);

  expect(facts([TEN[0]]).map((fact) => fact.kind)).toEqual(["balanced"]);
});

it("counts figures that round to the same as equal", () => {
  const meals = [withSalt(TEN[0], 1.04), withSalt(TEN[1], 1.0)];

  expect(factOf("least_salt", meals)).toBeUndefined();
});

it("points the salty days at the meals low in salt, from three full days", () => {
  expect(facts(TEN, saltyDays())[0]).toEqual({
    id: "R1", kind: "salt_high", mealKeys: ten(1, 7), foodName: CUP_NOODLES, style: null,
  });
  expect(factOf("salt_high", TEN, saltyDays(CUP_NOODLES, 2))).toBeUndefined();
  // Over 2.24 g, four fifths of the salt for this meal: the fact stays, with no meal.
  expect(factOf("salt_high", [TEN[1], TEN[4]], saltyDays())?.mealKeys).toEqual([]);
});

it("says nothing about salt when the average is not over", () => {
  const data = saltyDays();
  data.facts[0].over = false;

  expect(factOf("salt_high", TEN, data)).toBeUndefined();
});

it("never takes an unknown saturated fat for a low one", () => {
  const known = [pick("rice-150"), pick("salad-chicken")];
  const unknown = [pick("rice-150"), pick("tuna-egg-salad")];
  const high = [pick("cup-noodle"), pick("salad-chicken")];

  expect(factOf("saturated_fat_high", [known, unknown, high], fattyDays())).toEqual({
    id: "R1", kind: "saturated_fat_high", mealKeys: [keyOf(known)], foodName: CUP_NOODLES, style: null,
  });
  expect(factOf("saturated_fat_high", [unknown], fattyDays())?.mealKeys).toEqual([]);
});

it("numbers the facts that are there, in their order", () => {
  const data = advice({
    facts: [...saltyDays().facts, ...fattyDays().facts],
  });

  expect(facts(TEN.slice(0, 7), data, ["rice", "rice"]).map(({ id, kind }) => `${id} ${kind}`)).toEqual([
    "R1 salt_high", "R2 saturated_fat_high", "R3 style_repeated", "R4 most_protein", "R5 least_salt", "R6 balanced",
  ]);
});

const TODAY = "2026-12-27";

const logged = (dayKey: string, name: string, saltG: number): LoggedItem => ({
  dayKey, foodId: null, name, savedMeal: false, calories: 600, sodiumMg: saltGToSodiumMg(saltG), saturatedFatG: 0,
  loggedCreatedAt: new Date("2026-12-20T03:00:00Z"), label: null, labelScannedAt: null,
});

/** Advice data from three full days of one salty food and some rice. */
function typedDays(name: string, allergies: string[] = []) {
  const profile = { age: 30, sex: "male", heightCm: 170, weightKg: 65, conditions: [], allergies };
  const input: DiaryInput = {
    items: ["2026-12-24", "2026-12-25", "2026-12-26"].flatMap((day) => [logged(day, name, 12), logged(day, "Cơm", 0)]),
    todayKey: TODAY, profile, gate: adviceGate(profile), diaryKey: "diary", targetCalories: 2000,
    limits: { salt: null, saturatedFat: null }, weights: [], water: [], waterTargetMl: 2200, exercise: [],
  };
  return buildAdviceData(input);
}

it("names the food in all three languages, and once for a food with one name", () => {
  expect(factOf("salt_high", TEN, saltyDays())?.foodName).toEqual(CUP_NOODLES);
  expect(factOf("salt_high", TEN, typedDays("Mì ly"))?.foodName).toEqual({ vi: "Mì ly", ja: "Mì ly", en: "Mì ly" });
});

it("has no name for the food when it is blank or may not be named", () => {
  expect(factOf("salt_high", TEN, saltyDays({ vi: " ", ja: "", en: "" }))?.foodName).toBeNull();
  expect(factOf("salt_high", TEN, typedDays("Trứng chiên", ["egg"]))).toMatchObject({ foodName: null });
});

it("speaks of a repeated style from two meals, and only for another style", () => {
  const sandwich = keyOf(TEN[1]);
  const fact = factOf("style_repeated", TEN, advice(), ["bread", "rice", "bread"]);

  expect(fact).toMatchObject({ style: "bread", foodName: null });
  expect(fact?.mealKeys).toEqual(TEN.map(keyOf).filter((key) => !key.includes("sandwich")));
  expect(fact?.mealKeys).not.toContain(sandwich);
  expect(factOf("style_repeated", TEN, advice(), ["bread"])).toBeUndefined();
  expect(factOf("style_repeated", [TEN[1]], advice(), ["bread", "bread"])).toBeUndefined();
});

it("calls balanced only a meal with a starch, protein and vegetables", () => {
  const full = [pick("rice-150"), pick("salad-chicken"), pick("green-salad")];
  const noVegetables = [pick("onigiri-salmon"), pick("tofu-150")];
  const noProtein = [pick("rice-150"), pick("green-salad")];

  expect(factOf("balanced", [full, noVegetables, noProtein])?.mealKeys).toEqual([keyOf(full)]);
  expect(factOf("balanced", [noVegetables])).toBeUndefined();
});

it("lists a meal as another style only when that is surely true", () => {
  const unknownStyle: Pick = { item: { ...pick("bento-chicken").item, code: "SCAN:1", style: "other" }, servings: 1 };
  const riceBeside = [unknownStyle, pick("rice-150")];
  const unknownAlone = [unknownStyle, pick("salad-chicken")];
  const bread = [pick("sandwich-chicken-egg"), pick("green-salad")];

  expect(factOf("style_repeated", [riceBeside, unknownAlone, bread], advice(), ["rice", "rice"])?.mealKeys)
    .toEqual([keyOf(bread)]);
});
