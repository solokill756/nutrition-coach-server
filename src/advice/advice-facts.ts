import { createHash } from "crypto";
import type { SavedLabel } from "../food-labels/types";
import {
  generalSaltLimitG, HYPERTENSION_SALT_LIMIT_G, SATURATED_FAT_MAX_ENERGY_SHARE,
} from "../nutrition/japan-limits";
import type { MealSplitSlot } from "../nutrition/meal-splits";
import {
  daysBetween, knownGrams, NUTRIENTS, type Nutrient, round, roundDown, roundUp, shiftDayKey, sum,
} from "./advice-amounts";
import { buildFoods, safeNames } from "./advice-foods";
import { ageGroup } from "./age-group";
import type {
  AdviceData, AdviceFact, AdviceGate, AdviceProfile, AdviceTopic, FactKind, LimitSource,
} from "./types";

/** One diary entry. `label` is the food's label as it is now, which may be newer than the entry. */
export type LoggedItem = {
  dayKey: string; foodId: number | null; name: string; savedMeal: boolean; calories: number;
  sodiumMg: number; saturatedFatG: number; loggedCreatedAt: Date; label: SavedLabel | null; labelScannedAt: Date | null;
};

/** A diary entry with what suggesting the next meal also needs. */
export type DiaryEntry = LoggedItem & {
  id: number; meal: MealSplitSlot; proteinG: number; hasSaturatedFat: boolean; incompleteNutrients: string[];
};

type Limit = { grams: number; source: LimitSource };

export type DiaryInput = {
  items: LoggedItem[]; todayKey: string; profile: AdviceProfile; gate: AdviceGate; diaryKey: string;
  targetCalories: number | null; limits: Record<Nutrient, Limit | null>;
  weights: { dayKey: string; kg: number }[]; water: { dayKey: string; ml: number }[]; waterTargetMl: number;
  exercise: { dayKey: string; kcal: number }[];
};

/** What suggesting the next meal is based on. */
export type SuggestDiary = Omit<DiaryInput, "items"> & { items: DiaryEntry[] };

/** Averages use the days before today. */
export const AVERAGE_DAYS = 7;
/** Includes today. */
export const WEIGHT_DAYS = 28;

export const DEFAULT_TARGET_CALORIES = 2300;
export const KCAL_PER_FAT_G = 9;
const MIN_ITEMS_PER_FULL_DAY = 2;
const MIN_WEIGHT_GAP_DAYS = 7;
const MIN_WEIGHT_CHANGE_KG = 0.1;
const FAST_LOSS_SHARE = 0.05;

/** The figures that are not an amount eaten or drunk but what it is compared with. */
export const LIMIT_KINDS: ReadonlySet<FactKind> = new Set<FactKind>(["salt_limit", "sat_fat_limit", "energy_target", "water_target"]);

/** A hash that changes whenever the value does. */
export function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

const averageDayKeys = (todayKey: string) =>
  Array.from({ length: AVERAGE_DAYS }, (_, index) => shiftDayKey(todayKey, -1 - index));

function fullDayKeys({ items, todayKey }: DiaryInput, targetCalories: number): Set<string> {
  return new Set(averageDayKeys(todayKey).filter((day) => {
    const logged = items.filter((item) => item.dayKey === day);
    return logged.length >= MIN_ITEMS_PER_FULL_DAY
      && round(sum(logged, (item) => item.calories), 2) >= targetCalories / 2;
  }));
}

/** The share of energy that comes from foods with a figure. A saved meal may miss one inside, so it has none. */
function coverageOf(items: LoggedItem[], nutrient: Nutrient): number | null {
  const energy = sum(items, (item) => item.calories);
  if (energy <= 0) return null;
  const known = items.filter((item) => !item.savedMeal && knownGrams(item, nutrient) !== null);
  return sum(known, (item) => item.calories) / energy;
}

/** Fills in Japan's limits, rounded as they are shown. */
export function resolveLimits({ limits, profile }: DiaryInput, targetCalories: number): Record<Nutrient, Limit> {
  const saturatedFat = limits.saturatedFat
    ?? { grams: (targetCalories * SATURATED_FAT_MAX_ENERGY_SHARE) / KCAL_PER_FAT_G, source: "japan_2025" };
  let salt = limits.salt ?? { grams: generalSaltLimitG(profile.sex), source: "japan_2025" };
  // Any declared condition caps the general salt limit, even one with no sodium rule.
  if (salt.source !== "custom" && profile.conditions.some((condition) => condition.trim() !== "")) {
    const isGeneral = salt.source === "japan_2025";
    salt = { grams: isGeneral ? Math.min(salt.grams, HYPERTENSION_SALT_LIMIT_G) : salt.grams, source: "condition_rule" };
  }
  return {
    salt: { ...salt, grams: round(salt.grams, 1) },
    saturatedFat: { ...saturatedFat, grams: round(saturatedFat.grams, 1) },
  };
}

/** Oldest first. */
function recentWeights({ weights, todayKey }: DiaryInput): DiaryInput["weights"] {
  const from = shiftDayKey(todayKey, 1 - WEIGHT_DAYS);
  return weights
    .filter(({ dayKey }) => dayKey >= from && dayKey <= todayKey)
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}

/** Counts from the heaviest day, however few days ago that was. */
function weighInsOf(input: DiaryInput): AdviceData["weighIns"] {
  const recent = recentWeights(input);
  const last = recent[recent.length - 1];
  const heaviest = Math.max(...recent.map(({ kg }) => kg));
  return {
    fastLoss: last !== undefined && round((heaviest - last.kg) / heaviest, 6) >= FAST_LOSS_SHARE,
    today: last?.dayKey === input.todayKey,
  };
}

function weightChange(input: DiaryInput): { kg: number; days: number } | null {
  const recent = recentWeights(input);
  if (recent.length < 2) return null;
  const [first, last] = [recent[0], recent[recent.length - 1]];
  const days = daysBetween(first.dayKey, last.dayKey);
  if (days < MIN_WEIGHT_GAP_DAYS) return null;
  // Weights have two decimals; what subtracting adds beyond that is float noise.
  const change = round(last.kg - first.kg, 2);
  const size = Math.abs(change);
  return { kg: size < MIN_WEIGHT_CHANGE_KG ? 0 : Math.sign(change) * round(size, 1), days };
}

/**
 * Every value is the figure as it is shown, so that the text and `over` agree. Sums are minimums and
 * rounded down. Those that show as 0 are left out: "at least 0 g" says nothing.
 */
function buildFacts(
  input: DiaryInput, fullDays: Set<string>, limits: Record<Nutrient, Limit>, targetCalories: number | null,
): AdviceFact[] {
  const facts: AdviceFact[] = [];
  const add = (kind: FactKind, topic: AdviceTopic, value: number, extra: { days?: number; over?: boolean } = {}) =>
    facts.push({ id: `F${facts.length + 1}`, kind, topic, value, over: false, ...extra });

  const compares = input.gate.mode === "advice";
  const days = fullDays.size;
  const diary = input.items.filter((item) => fullDays.has(item.dayKey));
  const today = input.items.filter((item) => item.dayKey === input.todayKey);

  for (const nutrient of ["salt", "saturatedFat"] as const) {
    const { grams, topic, average, limit } = NUTRIENTS[nutrient];
    const perDay = days > 0 ? roundDown(sum(diary, grams) / days, 1) : 0;
    const over = compares && perDay > limits[nutrient].grams;
    if (perDay > 0) add(average, topic, perDay, { days, over });
    if (over) add(limit, topic, limits[nutrient].grams);
    const saltToday = nutrient === "salt" ? roundDown(sum(today, grams), 1) : 0;
    if (saltToday > 0) add("salt_today", topic, saltToday);
  }

  const target = compares && targetCalories !== null ? Math.round(targetCalories) : null;
  const energyPerDay = days > 0 ? roundDown(sum(diary, (item) => item.calories) / days, 0) : 0;
  // The dashboard counts exercise the same way. The figure itself stays what was eaten.
  const burnedPerDay = days > 0 ? sum(input.exercise.filter(({ dayKey }) => fullDays.has(dayKey)), ({ kcal }) => kcal) / days : 0;
  const loggedToday = sum(today, (item) => item.calories);
  const energyToday = roundDown(loggedToday, 0);
  if (energyPerDay > 0) add("energy_avg", "energy", energyPerDay, { days, over: target !== null && energyPerDay - burnedPerDay > target });
  if (target !== null) add("energy_target", "energy", target);
  if (energyToday > 0) {
    add("energy_today", "energy", energyToday);
    const left = target !== null ? roundUp(target - loggedToday) : 0;
    if (left > 0) add("energy_left", "energy", left);
  }

  const change = weightChange(input);
  if (change) add("weight_change", "weight", change.kg, { days: change.days });

  // Water has its own log, so these days need no full food diary.
  const waterDays = averageDayKeys(input.todayKey);
  const water = input.water.filter(({ dayKey, ml }) => waterDays.includes(dayKey) && ml > 0);
  if (water.length > 0) {
    add("water_avg", "water", roundDown(sum(water, ({ ml }) => ml) / water.length, 0), { days: water.length });
    if (compares && input.waterTargetMl > 0) add("water_target", "water", Math.round(input.waterTargetMl));
  }
  return facts;
}

/**
 * Changes when stored advice may no longer suit the person. The calorie target is not part of it: stored advice is always
 * shown with the current figures.
 * A hash, so that no health data is stored with it.
 */
function profileKeyOf({ profile, gate }: DiaryInput, limits: Record<Nutrient, Limit>): string {
  const normalize = (labels: string[]) =>
    [...new Set(labels.map((label) => label.trim().toLowerCase()).filter(Boolean))].sort();
  const { allergies, conditions, age, sex } = profile;
  // Only a custom limit is compared by amount: the others are a share of the target and move with it.
  const { saturatedFat } = limits;
  return fingerprint([
    normalize(allergies), normalize(conditions), ageGroup(age), sex, gate,
    limits.salt, saturatedFat.source, saturatedFat.source === "custom" ? saturatedFat.grams : null,
  ]);
}

/** Computes every figure and food that advice may mention. Amounts are minimums: unknown ones count as 0. */
export function buildAdviceData(input: DiaryInput): AdviceData {
  const { profile, items, diaryKey } = input;
  const target = input.targetCalories !== null && input.targetCalories > 0 ? input.targetCalories : null;
  const fullDays = fullDayKeys(input, target ?? DEFAULT_TARGET_CALORIES);
  const limits = resolveLimits(input, target ?? DEFAULT_TARGET_CALORIES);
  const diary = items.filter((item) => fullDays.has(item.dayKey));
  const facts = buildFacts(input, fullDays, limits, target);
  return {
    profile,
    ageGroup: ageGroup(profile.age),
    fullDays: fullDays.size,
    facts,
    foods: buildFoods(input, fullDays, facts),
    safeNames: safeNames(input),
    weighIns: weighInsOf(input),
    coverage: { salt: coverageOf(diary, "salt"), saturatedFat: coverageOf(diary, "saturatedFat") },
    limitSource: { salt: limits.salt.source, saturatedFat: limits.saturatedFat.source },
    diaryKey,
    profileKey: profileKeyOf(input, limits),
  };
}
