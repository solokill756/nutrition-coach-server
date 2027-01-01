import type { DiaryEntry, SuggestDiary } from "../advice/advice-facts";
import { adviceGate } from "../advice/advice-gate";
import { TRIAL_DIARIES } from "../advice/trial-profiles";
import type { AdviceProfile } from "../advice/types";
import { allergyGroup } from "../food-labels/allergens";
import type { AllergenKey } from "../food-labels/types";
import { DEFAULT_MEAL_SPLITS, resolveMealSplits } from "../nutrition/meal-splits";
import { FIXTURE } from "./__fixtures__/items";
import { summarizeDay } from "./day-diary";
import { brokenRule, mainOf, type MealNeed, rebuild } from "./meal-rules";
import { eatenMeals, mealPortion } from "./portion";
import type { MainMeal, ShopItemStyle, SuggestItem } from "./shop-items/types";
import { dayLimits, type SuggestInput, suggestMeals } from "./suggest-meals";
import type { MealOption, Pick, SuggestionFact } from "./types";

const TODAY = "2026-12-30";
const YESTERDAY = "2026-12-29";
const PROFILE: AdviceProfile = { age: 28, sex: "male", heightCm: 170, weightKg: 70, conditions: [], allergies: [] };

const PHO: DiaryEntry = {
  id: 1, meal: "breakfast", dayKey: TODAY, foodId: null, name: "Phở", savedMeal: false, calories: 388, proteinG: 19,
  sodiumMg: 591, saturatedFatG: 3, hasSaturatedFat: true, incompleteNutrients: [],
  loggedCreatedAt: new Date("2026-12-29T23:00:00Z"), label: null, labelScannedAt: null,
};

/** Nam's morning, with some of the profile or the diary changed. */
const diaryOf = (profile: Partial<AdviceProfile> = {}, changes: Partial<SuggestDiary> = {}): SuggestDiary => {
  const whole = { ...PROFILE, ...profile };
  return {
    items: [PHO], todayKey: TODAY, profile: whole, gate: adviceGate(whole), diaryKey: "diary", targetCalories: 1738,
    limits: { salt: null, saturatedFat: null }, weights: [], water: [], waterTargetMl: 2000, exercise: [], ...changes,
  };
};

const NAM: SuggestInput = {
  diary: diaryOf(), items: FIXTURE, meal: "lunch", proteinG: 126, splits: resolveMealSplits(DEFAULT_MEAL_SPLITS),
};
const suggest = (changes: Partial<SuggestInput> = {}) => suggestMeals({ ...NAM, ...changes });
const suggestTo = (profile: Partial<AdviceProfile>, items: readonly SuggestItem[] = FIXTURE) =>
  suggest({ diary: diaryOf(profile), items });

const keysOf = (options: MealOption[]) => options.map(({ key }) => key);
const codesOf = (options: MealOption[]) => options.flatMap(({ items }) => items.map(({ code }) => code));
const kindsOf = (facts: SuggestionFact[]) => facts.map(({ id, kind }) => `${id} ${kind}`);

const byCode = (items: readonly SuggestItem[]) => new Map(items.map((item) => [item.code as string, item]));
const picksOf = (option: MealOption, items: readonly SuggestItem[] = FIXTURE): Pick[] => rebuild(option, byCode(items))!;
const mainsOf = (options: MealOption[]) => options.map((option) => mainOf(picksOf(option)).code);
const without = (...slugs: string[]) => FIXTURE.filter((item) => !slugs.includes(item.code.replace("SHOP:", "")));
const only = (...slugs: string[]) => FIXTURE.filter((item) => slugs.includes(item.code.replace("SHOP:", "")));

const storedFrom = (options: MealOption[], place: number, sameProfile: boolean) =>
  ({ options, selectedKey: options[place - 1].key, sameProfile });

const FIRST = "SHOP:rice-150x1+SHOP:salad-chickenx1+SHOP:tofu-150x1+SHOP:tuna-egg-saladx1";
const codesWith = (allergen: AllergenKey): string[] =>
  FIXTURE.filter(({ allergens }) => allergens.includes(allergen)).map(({ code }) => code);
const EGG = codesWith("egg");
const SOY = codesWith("soy");

it("gives Nam ten lunches and their facts without a database", () => {
  const { options, facts } = suggest();

  expect(options).toHaveLength(10);
  expect(options[0].key).toBe(FIRST);
  expect(kindsOf(facts)).toEqual(["R1 most_protein", "R2 least_salt", "R3 balanced"]);
  expect(suggest()).toEqual({ options, facts });
});

it("changes nothing it was given", () => {
  const { options } = suggest();
  const input: SuggestInput = {
    ...NAM, items: [...FIXTURE].reverse(), diary: diaryOf({ allergies: ["Eggs", " "], conditions: ["Heart disease"] }),
    stored: storedFrom(options, 3, true),
  };
  const before = structuredClone(input);

  suggestMeals(input);

  expect(input).toEqual(before);
});

it("has different main dishes in the first three, also after meals were dropped", () => {
  const { options } = suggest();
  const items = without("onigiri-salmon", "natto");

  const { options: left } = suggest({ items, stored: storedFrom(options, 1, true) });

  expect(left.length).toBeGreaterThan(3);
  expect(new Set(mainsOf(options.slice(0, 3))).size).toBe(3);
  expect(new Set(mainsOf(left.slice(0, 3))).size).toBe(3);
});

it("computes the facts over every meal it returns", () => {
  const { options, facts } = suggest();

  expect(facts.flatMap(({ mealKeys }) => mealKeys).filter((key) => !keysOf(options).includes(key))).toEqual([]);
  expect(facts.find(({ kind }) => kind === "balanced")?.mealKeys).toEqual(keysOf(options));

  const kept = suggest({ items: without("onigiri-salmon"), stored: storedFrom(options, 1, true) });
  expect(kept.facts.find(({ kind }) => kind === "balanced")?.mealKeys).toEqual(keysOf(kept.options));
});

describe("with a stored suggestion", () => {
  const { options } = suggest();

  it("keeps the stored order while the profile is the same", () => {
    expect(suggest({ stored: storedFrom(options, 3, true) }).options).toEqual(options);
    // It does not build again, so a new meal of the last days changes nothing.
    const history = { recentMains: new Set([mainsOf(options)[0]]), excludedKeys: new Set([options[0].key]) };
    expect(suggest({ stored: storedFrom(options, 3, true), history }).options).toEqual(options);
  });

  it("keeps the chosen meal in front when the profile changed", () => {
    const diary = diaryOf({}, { targetCalories: 1800 });

    const { options: now } = suggest({ diary, stored: storedFrom(options, 3, false) });

    expect(now[0]).toEqual(options[2]);
    expect(now).toHaveLength(10);
    expect(new Set(keysOf(now)).size).toBe(10);
    expect(new Set(mainsOf(now.slice(0, 3))).size).toBe(3);
  });

  it("gives ten meals when the chosen one is not among the new ones", () => {
    const chosen = options[2];
    const history = { recentMains: new Set<string>(), excludedKeys: new Set([chosen.key]) };

    const { options: now } = suggest({ history, stored: storedFrom(options, 3, false) });

    expect(now[0]).toEqual(chosen);
    expect(now).toHaveLength(10);
    expect(new Set(keysOf(now)).size).toBe(10);
  });

  it.each([true, false])("builds again when the chosen meal no longer fits, with the same profile: %p", (sameProfile) => {
    const diary = diaryOf({ allergies: ["Soy"] });
    const place = options.findIndex(({ key }) => key.includes("tofu")) + 1;

    const now = suggest({ diary, stored: storedFrom(options, place, sameProfile) });

    expect(now.options.length).toBeGreaterThan(0);
    expect(codesOf(now.options).filter((code) => SOY.includes(code))).toEqual([]);
    expect(now).toEqual(suggest({ diary }));
  });

  describe("when a snack leaves no room for some of the stored meals", () => {
    const snack: DiaryEntry = { ...PHO, id: 2, meal: "snack", name: "Bánh", calories: 100, sodiumMg: 500, saturatedFatG: 1 };
    const diary = diaryOf({}, { items: [PHO, snack] });
    const need = needOf({ ...NAM, diary });
    const fits = (option: MealOption) => brokenRule(picksOf(option), need) === null;
    // Not the meal that a fresh start puts first.
    const chosen = options.filter(fits).slice(-1)[0];
    const stored = { options, selectedKey: chosen.key, sameProfile: true };

    it("drops them and gives as many meals as a fresh start, the chosen one first", () => {
      expect(options.filter(fits).length).toBeLessThan(options.length);

      const now = suggest({ diary, stored });

      const fresh = suggest({ diary }).options;
      expect(fresh[0].key).not.toBe(chosen.key);
      expect(now.options).toHaveLength(fresh.length);
      expect(now.options[0]).toEqual(chosen);
      expect(now.options.filter((option) => !fits(option))).toEqual([]);
      expect(new Set(keysOf(now.options)).size).toBe(now.options.length);
      // The same as after a change of the profile.
      expect(now).toEqual(suggest({ diary, stored: { ...stored, sameProfile: false } }));
    });

    it("keeps the new meals as they are from then on", () => {
      const { options: now } = suggest({ diary, stored });

      expect(suggest({ diary, stored: { ...stored, options: now } }).options).toEqual(now);
    });
  });

  it("returns the stored meals as they were when a snack leaves room for all of them", () => {
    const water: DiaryEntry = { ...PHO, id: 2, meal: "snack", name: "Trà", calories: 2, sodiumMg: 1, saturatedFatG: 0 };
    const diary = diaryOf({}, { items: [PHO, water] });

    expect(suggest({ diary, stored: storedFrom(options, 3, true) }).options).toEqual(options);
  });

  it("builds again when the chosen meal is not among the stored ones", () => {
    expect(suggest({ stored: { options: [], selectedKey: "", sameProfile: true } }).options).toEqual(options);
  });
});

it("passes on what was eaten in the last days", () => {
  const [first, second] = suggest().options;
  const none = { recentMains: new Set<string>(), excludedKeys: new Set<string>() };

  expect(keysOf(suggest({ history: { ...none, excludedKeys: new Set([first.key]) } }).options)).not.toContain(first.key);
  expect(suggest({ history: { ...none, recentMains: new Set([mainsOf([first])[0]]) } }).options[0].key).toBe(second.key);
});

it("knows the style of the foods logged before", () => {
  const entries = [{ ...PHO, foodId: 5, name: "A" }, { ...PHO, id: 2, foodId: 5, name: "A", dayKey: YESTERDAY }];
  const styleByFoodId = new Map<number, ShopItemStyle>([[5, "rice"]]);

  const { options, facts } = suggest({ diary: diaryOf({}, { items: entries }), styleByFoodId });

  expect(mainsOf(options)[0]).not.toBe("SHOP:rice-150");
  expect(facts.find(({ kind }) => kind === "style_repeated")?.style).toBe("rice");
});

const mostSaltOf = (options: MealOption[]) => Math.max(...options.map(({ totals }) => totals.saltG));

it("trusts a salt of 0 only from a measured food", () => {
  const diary = diaryOf({}, { items: [{ ...PHO, foodId: 5, sodiumMg: 0 }] });

  expect(mostSaltOf(suggest({ diary }).options)).toBeLessThanOrEqual(2.625);
  expect(mostSaltOf(suggest({ diary, measuredFoodIds: new Set([5]) }).options)).toBeGreaterThan(2.625);
});

it("leaves more for lunch once dinner was eaten by the button", () => {
  const light: DiaryEntry = { ...PHO, id: 2, meal: "dinner", name: "A", calories: 100, sodiumMg: 100, saturatedFatG: 0 };
  const diary = diaryOf({}, { items: [PHO, light] });
  const eatenByButton: ReadonlySet<MainMeal> = new Set<MainMeal>(["dinner"]);

  // What is left of 7.5 g after both meals, shared by lunch, dinner and the snack, or all for lunch.
  expect(mostSaltOf(suggest({ diary }).options)).toBeLessThanOrEqual(2.68);
  expect(mostSaltOf(suggest({ diary, eatenByButton }).options)).toBeGreaterThan(2.68);
});

describe("allergies", () => {
  it("ignores a blank label next to a known one", () => {
    const { options } = suggestTo({ allergies: ["Eggs", " "] });

    expect(options.length).toBeGreaterThan(0);
    expect(codesOf(options).filter((code) => EGG.includes(code))).toEqual([]);
  });

  it("offers nothing with a label the app does not know", () => {
    expect(suggestTo({ allergies: ["Eggs", "dâu tây"] })).toEqual({ options: [], facts: [] });
  });
});

describe("conditions, however they are written", () => {
  const NATTO_SCANNED: SuggestItem = {
    ...only("natto")[0], code: "SCAN:9", foodId: 9, name: { vi: "Đậu nành lên men", ja: "ひきわりﾅｯﾄｳ", en: "" },
  };
  // Without another protein food, every meal needs natto.
  const NATTO_ONLY = only("rice-150", "natto", "green-salad", "yogurt-plain", "mikan");
  const SCANNED_ONLY = [...only("rice-150", "green-salad", "yogurt-plain", "mikan"), NATTO_SCANNED];

  it.each<[string, boolean]>([
    ["Heart disease", false], ["heart_disease", false], ["  HEART  disease ", false],
    ["hypertension", true], ["High cholesterol", true],
  ])("%p may have natto: %p", (condition, allowed) => {
    const profile = { conditions: [condition] };

    expect(suggestTo(profile, NATTO_ONLY).options.length > 0).toBe(allowed);
    expect(suggestTo(profile, SCANNED_ONLY).options.length > 0).toBe(allowed);
    expect(suggestTo(profile).options.length).toBeGreaterThan(0);
  });

  it("offers natto to a person without conditions", () => {
    expect(suggestTo({}, NATTO_ONLY).options.length).toBeGreaterThan(0);
    expect(suggestTo({}, SCANNED_ONLY).options.length).toBeGreaterThan(0);
  });

  it.each<[string, boolean]>([
    ["Heart disease", false], [" Hypertension", false], ["High cholesterol", true],
  ])("%p may have foods high in potassium: %p", (condition, allowed) => {
    // Without the banana, a meal of these has too little energy.
    const { options } = suggestTo({ conditions: [condition] }, only("rice-150", "tofu-150", "green-salad", "banana"));

    expect(options.length > 0).toBe(allowed);
  });

  it.each<[string, boolean]>([
    ["Heart disease", false], ["High  Cholesterol", false], ["hypertension", true],
  ])("%p may have foods without a saturated fat figure: %p", (condition, allowed) => {
    // The other foods have no vegetables.
    const { options } = suggestTo({ conditions: [condition] }, only("rice-150", "salad-chicken", "tuna-egg-salad"));

    expect(options.length > 0).toBe(allowed);
  });
});

it("never gives an underweight person less than the usual lunch", () => {
  const { options } = suggestTo({ weightKg: 45 });

  expect(options.length).toBeGreaterThan(0);
  expect(Math.min(...options.map(({ totals }) => totals.calories))).toBeGreaterThanOrEqual(608.3);
});

describe("dayLimits", () => {
  it("uses the target and the general limits", () => {
    expect(dayLimits(diaryOf(), 126)).toEqual({ calories: 1738, proteinG: 126, saltG: 7.5, saturatedFatG: 13.5 });
  });

  it("uses the person's own limits", () => {
    const limits: SuggestDiary["limits"] = {
      salt: { grams: 5, source: "custom" }, saturatedFat: { grams: 11.6, source: "condition_rule" },
    };
    const own = diaryOf({ conditions: ["hypertension"] }, { limits });

    expect(dayLimits(own, 126)).toMatchObject({ saltG: 5, saturatedFatG: 11.6 });
    expect(dayLimits(diaryOf({ conditions: ["hypertension"] }), 126).saltG).toBe(6);
  });

  // At 1,738 kcal: 7 % of energy is 13.5 g, 6.6 % is 12.7 g, 6 % is 11.6 g and 5 % is 9.7 g.
  describe.each(["Heart disease", " high  Cholesterol"])("saturated fat with %p", (condition) => {
    it.each<[string, SuggestDiary["limits"]["saturatedFat"], number]>([
      ["no stored row", null, 11.6],
      ["the general 7 %", { grams: 13.5, source: "japan_2025" }, 11.6],
      ["a rule of 6.6 %", { grams: 12.7, source: "condition_rule" }, 11.6],
      ["a stricter rule of 5 %", { grams: 9.7, source: "condition_rule" }, 9.7],
      ["the person's own limit", { grams: 15, source: "custom" }, 15],
    ])("with %s", (_, saturatedFat, expected) => {
      const diary = diaryOf({ conditions: [condition] }, { limits: { salt: null, saturatedFat } });

      expect(dayLimits(diary, 126).saturatedFatG).toBe(expected);
    });
  });

  it("keeps 7 % of energy from saturated fat with hypertension alone", () => {
    expect(dayLimits(diaryOf({ conditions: ["hypertension"] }), 126).saturatedFatG).toBe(13.5);
  });

  it.each(["hypertension", "heart_disease", "high_cholesterol"])("allows 6 g of salt with %s", (condition) => {
    const general: SuggestDiary["limits"] = { salt: { grams: 7.5, source: "japan_2025" }, saturatedFat: null };

    expect(dayLimits(diaryOf({ conditions: [condition] }), 126).saltG).toBe(6);
    expect(dayLimits(diaryOf({ conditions: [condition] }, { limits: general }), 126).saltG).toBe(6);
  });

  it.each([0, -100, null, undefined, NaN, Infinity])("falls back to the default target from %p", (target) => {
    const diary = diaryOf({}, { targetCalories: target as number | null });

    expect(dayLimits(diary, 126)).toEqual({ calories: 2300, proteinG: 126, saltG: 7.5, saturatedFatG: 17.9 });
    const usual = suggest({ diary: diaryOf({}, { targetCalories: 2300 }) });
    expect(usual.options.length).toBeGreaterThan(0);
    expect(suggest({ diary }).options).toEqual(usual.options);
  });
});

it("offers nothing when the protein of the day is not a number", () => {
  expect(suggest({ proteinG: NaN })).toEqual({ options: [], facts: [] });
});

/** The limits a meal must keep, worked out here again. Conditions must be written as keys. */
function needOf({ diary, meal, proteinG, splits }: SuggestInput): MealNeed {
  const { profile: { conditions, allergies }, items, todayKey, gate } = diary;
  const limits = dayLimits(diary, proteinG);
  const day = summarizeDay(items, todayKey, new Set());
  const eaten = eatenMeals(day, limits.calories, splits, new Set());
  const has = (...keys: string[]) => conditions.some((condition) => keys.includes(condition));
  return {
    meal,
    portion: mealPortion({ limits, splits, diary: day, meal, eaten, raiseEnergy: gate.blockEatLess }),
    allergies,
    avoidPotassium: has("hypertension", "heart_disease"),
    avoidNatto: has("heart_disease"),
    needsSaturatedFat: has("heart_disease", "high_cholesterol"),
  };
}

it.each(["heart_disease", "high_cholesterol"])("keeps meals to 6 %% of energy from saturated fat with %s", (condition) => {
  const input: SuggestInput = { ...NAM, diary: diaryOf({ conditions: [condition] }) };
  const need = needOf(input);
  // Breakfast had 3 g of the 11.6 g. Lunch gets 35 of the 75 % of the day still to come.
  need.portion.maxSaturatedFatG = ((11.6 - 3) * 0.35) / 0.75;

  const { options } = suggestMeals(input);

  expect(options.length).toBeGreaterThan(0);
  expect(options.map((option) => brokenRule(picksOf(option), need))).toEqual(options.map(() => null));
});

it("works for all invented diaries of the advice trial", () => {
  const counts = TRIAL_DIARIES.map(({ diary }) => {
    const items = diary.items.map((item, index): DiaryEntry =>
      ({ ...item, id: index + 1, meal: "snack", proteinG: 0, hasSaturatedFat: true, incompleteNutrients: [] }));
    const input: SuggestInput = { ...NAM, diary: { ...diary, items } };
    const { options, facts } = suggestMeals(input);

    const banned = diary.profile.allergies.flatMap(allergyGroup);
    for (const option of options) {
      const picks = picksOf(option);
      expect(brokenRule(picks, needOf(input))).toBeNull();
      expect(picks.flatMap(({ item }) => item.allergens).filter((allergen) => banned.includes(allergen))).toEqual([]);
    }
    expect(facts.flatMap(({ mealKeys }) => mealKeys).filter((key) => !keysOf(options).includes(key))).toEqual([]);
    return options.length;
  });

  expect(counts).toHaveLength(30);
  expect(counts.filter((count) => count > 0).length).toBeGreaterThan(20);
});
