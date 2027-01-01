// Builds meals from the real list for every kind of person the app serves, and checks every meal.
// A case without enough meals means the list lacks a food: add one, never loosen a rule or a limit.
import type { DiaryEntry, SuggestDiary } from "../advice/advice-facts";
import { adviceGate } from "../advice/advice-gate";
import type { AdviceProfile } from "../advice/types";
import type { AllergenKey } from "../food-labels/types";
import { findAllergens } from "../nutrition/allergen-match";
import { saltGToSodiumMg } from "../nutrition/japan-limits";
import { DEFAULT_MEAL_SPLITS, resolveMealSplits } from "../nutrition/meal-splits";
import { summarizeDay } from "./day-diary";
import { brokenRule, mainOf, type MealNeed } from "./meal-rules";
import { MAIN_MEALS } from "./next-meal";
import { eatenMeals, mealPortion } from "./portion";
import { ALLERGY_LABELS, namesPotassiumFood } from "./shop-items/ingredients";
import { SHOP_ITEMS } from "./shop-items/shop-items";
import type { MainMeal, SuggestItem } from "./shop-items/types";
import { dayLimits, suggestMeals } from "./suggest-meals";
import type { Pick } from "./types";

jest.setTimeout(60_000);

const TODAY = "2026-12-30";
const SPLITS = resolveMealSplits(DEFAULT_MEAL_SPLITS);
const ITEMS: SuggestItem[] = SHOP_ITEMS.map((item, index) => ({ ...item, foodId: index + 1 }));
const FOODS = new Map<string, SuggestItem>(ITEMS.map((item) => [item.code, item]));
const FOOD_IDS = new Set(ITEMS.map(({ foodId }) => foodId));
const EPSILON = 1e-6;

// Written out again on purpose: a check that asks the filtering code cannot catch its mistakes.
const HOLDS: Record<string, AllergenKey[]> = {
  "Peanuts": ["peanut"],
  "Tree nuts": ["walnut", "cashew", "other_nut"],
  "Milk or lactose": ["milk"],
  "Eggs": ["egg"],
  "Fish": ["fish"],
  "Shellfish": ["shrimp", "crab", "mollusc"],
  "Soy": ["soy"],
  "Wheat or gluten": ["wheat", "barley_rye"],
  "Sesame": ["sesame"],
  "Buckwheat (soba)": ["buckwheat"],
};
const NATTO = /納豆|なっとう|ナットウ|natt[oō]/i;

const CONDITIONS = ["hypertension", "heart_disease", "high_cholesterol"];
const HEART_OR_PRESSURE = ["hypertension", "heart_disease"];
const LOW_FAT = ["heart_disease", "high_cholesterol"];

/** The three daily salt limits there are: a man's, a woman's, and that of anyone with a condition. */
const SALT_LEVELS: Person[] = [
  { sex: "male", salt: 7.5 },
  { sex: "female", salt: 6.5 },
  // Heart disease is the condition that leaves the fewest foods.
  { sex: "female", salt: 6, conditions: ["heart_disease"] },
];
const NO_CONDITION = SALT_LEVELS.slice(0, 2);

type Person = {
  sex: "male" | "female"; salt: number; conditions?: string[]; allergies?: string[]; underweight?: true;
};
type Logged = { meal: MainMeal; calories: number; proteinG: number; saltG: number; saturatedFatG: number };

const levels = (from: number, to: number, step: number) =>
  Array.from({ length: (to - from) / step + 1 }, (_, index) => from + index * step);

const entry = ({ meal, calories, proteinG, saltG, saturatedFatG }: Logged, index: number): DiaryEntry => ({
  id: index + 1, meal, dayKey: TODAY, foodId: null, name: "logged", savedMeal: false, calories, proteinG,
  sodiumMg: saltGToSodiumMg(saltG), saturatedFatG, hasSaturatedFat: true, incompleteNutrients: [],
  loggedCreatedAt: new Date("2026-12-29T23:00:00Z"), label: null, labelScannedAt: null,
});

function diaryOf(person: Person, calories: number, logged: Logged[] = []): SuggestDiary {
  const { sex, conditions = [], allergies = [], underweight } = person;
  const profile: AdviceProfile = { age: 30, sex, heightCm: 170, weightKg: underweight ? 50 : 65, conditions, allergies };
  return {
    items: logged.map(entry), todayKey: TODAY, profile, gate: adviceGate(profile), diaryKey: "diary",
    targetCalories: calories, limits: { salt: null, saturatedFat: null }, weights: [], water: [], waterTargetMl: 2000,
    exercise: [],
  };
}

const proteinOf = (calories: number) => (calories * 0.2) / 4;

/** What a meal for this person must keep to, worked out apart from `suggestMeals`. */
function needOf(person: Person, diary: SuggestDiary, meal: MainMeal): MealNeed {
  const { conditions = [], allergies = [] } = person;
  const limits = dayLimits(diary, proteinOf(diary.targetCalories!));
  const day = summarizeDay(diary.items, TODAY, FOOD_IDS);
  const eaten = eatenMeals(day, limits.calories, SPLITS, new Set());
  const has = (keys: string[]) => conditions.some((condition) => keys.includes(condition));

  // The cases are only worth something with the limits the service really uses.
  expect(limits.saltG).toBe(person.salt);
  if (has(LOW_FAT)) expect(limits.saturatedFatG).toBeCloseTo((diary.targetCalories! * 0.06) / 9, 1);

  return {
    meal,
    portion: mealPortion({
      limits, splits: SPLITS, diary: day, meal, eaten, raiseEnergy: person.underweight ?? false,
    }),
    allergies,
    avoidPotassium: has(HEART_OR_PRESSURE),
    avoidNatto: has(["heart_disease"]),
    needsSaturatedFat: has(LOW_FAT),
  };
}

/** Every way one meal of this person is wrong, read from the foods themselves. */
function faultsOf(picks: Pick[], need: MealNeed): string[] {
  const faults: string[] = [];
  const rule = brokenRule(picks, need);
  if (rule) faults.push(`broken rule ${rule}`);

  const banned = need.allergies.flatMap((label) => HOLDS[label]);
  for (const { item } of picks) {
    const names = Object.values(item.name);
    if (item.allergens.some((allergen) => banned.includes(allergen))
      || names.some((name) => findAllergens(name, need.allergies).length > 0)) faults.push(`allergen in ${item.code}`);
    if (need.avoidPotassium && (item.highPotassium || names.some(namesPotassiumFood))) {
      faults.push(`potassium in ${item.code}`);
    }
    if (need.avoidNatto && names.some((name) => NATTO.test(name.normalize("NFKC")))) faults.push(`natto in ${item.code}`);
    if (need.needsSaturatedFat && item.nutrients.saturatedFatG === null) {
      faults.push(`unknown saturated fat in ${item.code}`);
    }
  }

  const saltG = picks.reduce((total, { item, servings }) => total + item.nutrients.saltG * servings, 0);
  if (!(saltG <= need.portion.maxSaltG + EPSILON)) faults.push(`${saltG} g of salt over ${need.portion.maxSaltG} g`);
  return faults;
}

type Case = { person: Person; calories: number; meal: MainMeal; logged?: Logged[] };

const nameOf = ({ person, calories, meal }: Case) => [
  `${meal} of ${calories} kcal`, person.sex, `salt ${person.salt}`, ...(person.conditions ?? []),
  ...(person.allergies ?? []),
].join(", ");

/** The meals the service would offer for a case, after checking each of them. */
function mealsFor(one: Case) {
  const { person, calories, meal, logged } = one;
  const diary = diaryOf(person, calories, logged);
  const need = needOf(person, diary, meal);
  const { options } = suggestMeals({
    diary, items: ITEMS, meal, splits: SPLITS, proteinG: proteinOf(calories), measuredFoodIds: FOOD_IDS,
  });
  const meals = options.map(({ items }): Pick[] => items.map(({ code, servings }) => ({ item: FOODS.get(code)!, servings })));

  const faults = meals.flatMap((picks, index) =>
    faultsOf(picks, need).map((fault) => `${nameOf(one)}: ${options[index].key}: ${fault}`));
  expect(faults).toEqual([]);
  return { options, meals };
}

/** The cases with fewer meals than wanted, so that a failure names them all. */
const shortOf = (cases: Case[], least: number) => cases.flatMap((one) => {
  const { length } = mealsFor(one).meals;
  return length >= least ? [] : [`${nameOf(one)}: ${length} meals`];
});

const mealsOfDay = (person: Person, calories: number) => MAIN_MEALS.map((meal): Case => ({ person, calories, meal }));

it("offers ten meals to everyone without an allergy", () => {
  for (const calories of levels(1200, 2800, 100)) {
    for (const one of NO_CONDITION.flatMap((person) => mealsOfDay(person, calories))) {
      const { meals } = mealsFor(one);

      expect([nameOf(one), meals.length]).toEqual([nameOf(one), 10]);
      expect([nameOf(one), new Set(meals.slice(0, 3).map((picks) => mainOf(picks).code)).size]).toEqual([nameOf(one), 3]);
    }
  }
});

it("does not give one side food to all of the first three meals, and keeps the order on the next read", () => {
  for (const one of SALT_LEVELS.flatMap((person) => levels(1200, 2800, 100).flatMap((calories) =>
    mealsOfDay(person, calories)))) {
    const { options, meals } = mealsFor(one);
    const [a, b, c] = meals.slice(0, 3).map((picks) =>
      picks.filter(({ item }) => item.role !== "starch" && item.role !== "full_meal").map(({ item }) => item.code));
    const inAll = a.filter((code) => b.includes(code) && c.includes(code));

    expect([nameOf(one), inAll]).toEqual([nameOf(one), []]);

    const stored = { options, selectedKey: options[2].key, sameProfile: true };
    const again = suggestMeals({
      diary: diaryOf(one.person, one.calories), items: ITEMS, meal: one.meal, splits: SPLITS,
      proteinG: proteinOf(one.calories), measuredFoodIds: FOOD_IDS, stored,
    });
    expect(again.options).toEqual(options);
  }
});

it("never offers an allergen", () => {
  expect(Object.keys(HOLDS)).toEqual(ALLERGY_LABELS);

  const cases = ALLERGY_LABELS.flatMap((label) => [1200, 1600, 2000, 2400, 2800].flatMap((calories) =>
    mealsOfDay({ sex: "female", salt: 6.5, allergies: [label] }, calories)));

  expect(shortOf(cases, 1)).toEqual([]);
});

it("has a 2,800 kcal lunch without fish", () => {
  const cases = NO_CONDITION.map((person): Case =>
    ({ person: { ...person, allergies: ["Fish"] }, calories: 2800, meal: "lunch" }));

  expect(shortOf(cases, 1)).toEqual([]);
});

it("keeps the rules for each condition", () => {
  const cases = CONDITIONS.flatMap((condition) => levels(1200, 2800, 400).flatMap((calories) =>
    mealsOfDay({ sex: "male", salt: 6, conditions: [condition] }, calories)));

  expect(shortOf(cases, 3)).toEqual([]);
});

// Today's list has a meal for each of these. A change of the list that empties a case is to be looked at, not loosened.
it("keeps the rules when both are declared", () => {
  const cases = ALLERGY_LABELS.flatMap((label) => CONDITIONS.flatMap((condition) => [1200, 2000].flatMap((calories) =>
    mealsOfDay({ sex: "female", salt: 6, conditions: [condition], allergies: [label] }, calories))));

  expect(shortOf(cases, 1)).toEqual([]);
});

it("has a mild lunch after cup noodles", () => {
  // Saturated fat is logged too, here and below: it only leaves less for the meal.
  const cupNoodles: Logged = { meal: "breakfast", calories: 347, proteinG: 10.5, saltG: 5, saturatedFatG: 6 };
  const cases = SALT_LEVELS.flatMap((person) => levels(1200, 2800, 400).map((calories): Case =>
    ({ person, calories, meal: "lunch", logged: [cupNoodles] })));

  // That each meal's salt is within `mealPortion`'s share is checked for every meal.
  expect(shortOf(cases, 1)).toEqual([]);
});

it("has a light dinner after too much", () => {
  for (const person of SALT_LEVELS) {
    for (const calories of levels(1200, 2800, 200)) {
      const day = dayLimits(diaryOf(person, calories), proteinOf(calories));
      const tooMuch = (meal: MainMeal): Logged =>
        ({ meal, calories: 0.6 * calories, proteinG: 0, saltG: 5, saturatedFatG: 0.6 * day.saturatedFatG });
      const one: Case = { person, calories, meal: "dinner", logged: [tooMuch("breakfast"), tooMuch("lunch")] };
      const { options } = mealsFor(one);
      const usual = calories * SPLITS.dinner;

      expect([nameOf(one), options.length > 0]).toEqual([nameOf(one), true]);
      for (const { totals } of options) {
        expect(totals.calories).toBeGreaterThanOrEqual(0.6 * usual - EPSILON);
        expect(totals.calories).toBeLessThanOrEqual(0.66 * usual + EPSILON);
      }
    }
  }
});

it("never gives an underweight person less", () => {
  const person: Person = { sex: "female", salt: 6.5, underweight: true };
  expect(adviceGate(diaryOf(person, 2000).profile).blockEatLess).toBe(true);

  for (const calories of levels(1600, 2800, 400)) {
    for (const one of mealsOfDay(person, calories)) {
      const { options } = mealsFor(one);

      for (const { totals } of options) {
        expect(totals.calories).toBeGreaterThanOrEqual(calories * SPLITS[one.meal] - EPSILON);
      }
      // At 2,800 kcal this records today's list too: an empty case there is to be looked at, not loosened.
      expect([nameOf(one), options.length > 0]).toEqual([nameOf(one), true]);
    }
  }
});

it("is short enough to combine", () => {
  expect(SHOP_ITEMS.length).toBeLessThanOrEqual(66);
});
