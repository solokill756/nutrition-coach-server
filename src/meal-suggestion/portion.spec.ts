import { DEFAULT_MEAL_SPLITS, type MealSplitSlot, resolveMealSplits } from "../nutrition/meal-splits";
import type { DayDiary, SlotAmounts } from "./day-diary";
import { MAIN_MEALS } from "./next-meal";
import { type DayLimits, eatenMeals, type MealPortion, mealPortion } from "./portion";
import type { MainMeal } from "./shop-items/types";

const LIMITS: DayLimits = { calories: 1738, proteinG: 126, saltG: 7.5, saturatedFatG: 13.5 };
const SPLITS = resolveMealSplits(DEFAULT_MEAL_SPLITS);

/** Energy, salt and saturated fat written down at one meal. */
type Logged = [number, number, number];
type Day = Partial<Record<MealSplitSlot, Logged>>;

const BREAKFAST: Logged = [388, 1.5, 3];
const NOTHING: SlotAmounts = { entries: 0, calories: 0, proteinG: 0, saltG: 0, saturatedFatG: 0 };

type Unknown = Partial<Pick<DayDiary, "saltUnknown" | "saturatedFatUnknown">>;
const BOTH_UNKNOWN: Unknown = { saltUnknown: true, saturatedFatUnknown: true };

function diaryOf(day: Day, unknown: Unknown = {}): DayDiary {
  const slot = (logged?: Logged): SlotAmounts =>
    logged ? { entries: 1, calories: logged[0], proteinG: 0, saltG: logged[1], saturatedFatG: logged[2] } : { ...NOTHING };
  return {
    slots: { breakfast: slot(day.breakfast), lunch: slot(day.lunch), dinner: slot(day.dinner), snack: slot(day.snack) },
    saltUnknown: false,
    saturatedFatUnknown: false,
    ...unknown,
  };
}

function portionOf(day: Day, meal: MainMeal, extra: { unknown?: Unknown; raiseEnergy?: boolean } = {}) {
  const diary = diaryOf(day, extra.unknown);
  const eaten = eatenMeals(diary, LIMITS.calories, SPLITS, new Set());
  return mealPortion({ limits: LIMITS, splits: SPLITS, diary, meal, eaten, raiseEnergy: extra.raiseEnergy ?? false });
}

type Expected = [min: number, relaxedMin: number, max: number, salt: number, fat: number];
type Row = [string, Day, MainMeal, Expected, { unknown?: Unknown; raiseEnergy?: boolean }?];

const OVER: Day = { breakfast: [900, 4, 9], lunch: [1100, 5, 9] };
const SOME_LUNCH: Day = { breakfast: BREAKFAST, lunch: [100, 0.4, 0.5] };

it.each<Row>([
  ["Nam in the spec", { breakfast: BREAKFAST }, "lunch", [472.5, 378, 693, 2.8, 4.9]],
  ["cup noodles for breakfast", { breakfast: [525, 6, 6] }, "lunch", [424.55, 364.98, 622.67, 1.575, 3.5]],
  ["breakfast not logged", {}, "lunch", [456.225, 364.98, 669.13, 2.625, 4.725]],
  ["breakfast and lunch not logged", {}, "dinner", [391.05, 312.84, 573.54, 2.25, 4.05]],
  ["more than the day already", OVER, "dinner", [312.84, 312.84, 344.12, 1.35, 2.43]],
  ["the same, some dinner logged", { ...OVER, dinner: [100, 0.3, 1] }, "dinner", [212.84, 212.84, 234.12, 1.05, 1.43]],
  ["unknown salt and fat", { breakfast: [388, 0, 0] }, "lunch", [472.5, 378, 693, 2.625, 4.725], { unknown: BOTH_UNKNOWN }],
  ["only salt unknown", { breakfast: [388, 0, 0] }, "lunch", [472.5, 378, 693, 2.625, 5.67], { unknown: { saltUnknown: true } }],
  ["only saturated fat unknown", { breakfast: [388, 0, 0] }, "lunch", [472.5, 378, 693, 3.15, 4.725],
    { unknown: { saturatedFatUnknown: true } }],
  ["the same, but measured as 0", { breakfast: [388, 0, 0] }, "lunch", [472.5, 378, 693, 3.15, 5.67]],
  ["a snack before lunch", { breakfast: BREAKFAST, snack: [200, 0.5, 1] }, "lunch", [402.5, 364.98, 590.33, 2.57, 4.43]],
  ["some lunch logged, taken off once", SOME_LUNCH, "lunch", [397.5, 318, 583, 2.4, 4.4]],
  ["dinner already eaten", { breakfast: BREAKFAST, dinner: [500, 2, 4] }, "lunch", [547.47, 437.98, 802.96, 3.15, 5.67]],
  ["underweight", { breakfast: BREAKFAST }, "lunch", [608.3, 608.3, 729.96, 2.8, 4.9], { raiseEnergy: true }],
  ["underweight, some lunch logged", SOME_LUNCH, "lunch", [508.3, 508.3, 629.96, 2.4, 4.4], { raiseEnergy: true }],
])("gives the portion: %s", (_, day, meal, [min, relaxedMin, max, salt, fat], extra = {}) => {
  const portion = portionOf(day, meal, extra);

  expect(portion.energy.min).toBeCloseTo(min, 2);
  expect(portion.energy.relaxedMin).toBeCloseTo(relaxedMin, 2);
  expect(portion.energy.max).toBeCloseTo(max, 2);
  expect(portion.maxSaltG).toBeCloseTo(salt, 2);
  expect(portion.maxSaturatedFatG).toBeCloseTo(fat, 2);
});

it("gives the protein of the meal", () => {
  const diary = diaryOf({ breakfast: BREAKFAST });
  const day = { limits: LIMITS, splits: SPLITS, diary, meal: "lunch" as const, eaten: new Set<MainMeal>(), raiseEnergy: false };
  expect(mealPortion(day).proteinG).toBeCloseTo(44.1, 2);

  diary.slots.lunch.proteinG = 10;
  expect(mealPortion(day).proteinG).toBeCloseTo(34.1, 2);

  diary.slots.lunch.proteinG = 50;
  expect(mealPortion(day).proteinG).toBe(0);
});

it("counts a meal as eaten from half of its usual energy, by the button, or when it has no share", () => {
  const eaten = (day: Day, byButton: MainMeal[] = [], splits = SPLITS) =>
    eatenMeals(diaryOf(day), LIMITS.calories, splits, new Set(byButton));

  expect(eaten({ lunch: [304, 0, 0] })).toEqual(new Set());
  expect(eaten({ lunch: [304.15, 0, 0] })).toEqual(new Set(["lunch"]));
  expect(eaten({ lunch: [100, 0, 0] }, ["lunch"])).toEqual(new Set(["lunch"]));
  const noBreakfast = resolveMealSplits({ breakfast: 0, lunch: 50, dinner: 40, snack: 10 });
  expect(eaten({}, [], noBreakfast)).toEqual(new Set(["breakfast"]));
});

const figuresOf = ({ energy, ...rest }: MealPortion) => Object.values({ ...energy, ...rest });

it("gives nothing, not NaN, to a meal when neither it nor anything after it has a share", () => {
  const splits = resolveMealSplits({ breakfast: 50, lunch: 50, dinner: 0, snack: 0 });
  const diary = diaryOf({ breakfast: BREAKFAST });
  const portion = mealPortion({ limits: LIMITS, splits, diary, meal: "dinner", eaten: new Set(), raiseEnergy: false });

  expect(figuresOf(portion).every(Number.isFinite)).toBe(true);
  expect(portion).toMatchObject({ energy: { min: 0, relaxedMin: 0, max: 0 }, maxSaltG: 0, maxSaturatedFatG: 0 });
});

const NO_LIMITS: DayLimits = { calories: 0, proteinG: 0, saltG: 0, saturatedFatG: 0 };
const FULL_DAY: Day = { breakfast: [900, 4, 9], lunch: [1100, 5, 9], dinner: [800, 3, 6], snack: [300, 1, 2] };

it.each<[string, DayLimits, Day]>([
  ["daily limits of 0 and an empty diary", NO_LIMITS, {}],
  ["daily limits of 0 and a full day eaten", NO_LIMITS, FULL_DAY],
  ["a full day eaten", LIMITS, FULL_DAY],
])("gives finite figures with %s, whatever the split", (_, limits, day) => {
  const splitsList = [
    DEFAULT_MEAL_SPLITS,
    { breakfast: 100, lunch: 0, dinner: 0, snack: 0 },
    { breakfast: 0, lunch: 0, dinner: 0, snack: 100 },
  ].map(resolveMealSplits);
  const diary = diaryOf(day, BOTH_UNKNOWN);

  for (const splits of splitsList) {
    for (const meal of MAIN_MEALS) {
      for (const raiseEnergy of [false, true]) {
        const eaten = eatenMeals(diary, limits.calories, splits, new Set());
        const portion = mealPortion({ limits, splits, diary, meal, eaten, raiseEnergy });

        expect(figuresOf(portion).every(Number.isFinite)).toBe(true);
        expect(portion.maxSaltG).toBeGreaterThanOrEqual(0);
        expect(portion.maxSaturatedFatG).toBeGreaterThanOrEqual(0);
      }
    }
  }
});
