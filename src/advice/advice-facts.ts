import { createHash } from "crypto";
import { assessAllergies } from "../food-labels/allergens";
import type { SavedLabel } from "../food-labels/types";
import {
  generalSaltLimitG, HYPERTENSION_SALT_LIMIT_G, SATURATED_FAT_MAX_ENERGY_SHARE, sodiumMgToSaltG,
} from "../nutrition/japan-limits";
import { mentionsAllergen } from "./allergy-words";
import type {
  AdviceData, AdviceFact, AdviceFood, AdviceGate, AdviceLanguage, AdviceProfile, AdviceTopic, FactKind, LimitSource,
} from "./types";

/** One diary entry. `label` is the food's label as it is now, which may be newer than the entry. */
export type LoggedItem = {
  dayKey: string; foodId: number | null; name: string; savedMeal: boolean; calories: number;
  sodiumMg: number; saturatedFatG: number; loggedCreatedAt: Date; label: SavedLabel | null; labelScannedAt: Date | null;
};

type Nutrient = "salt" | "saturatedFat";
type Limit = { grams: number; source: LimitSource };

export type DiaryInput = {
  items: LoggedItem[]; todayKey: string; profile: AdviceProfile; gate: AdviceGate; diaryKey: string;
  targetCalories: number | null; limits: Record<Nutrient, Limit | null>;
  weights: { dayKey: string; kg: number }[]; water: { dayKey: string; ml: number }[]; waterTargetMl: number;
};

/** Averages use the days before today. */
export const AVERAGE_DAYS = 7;
/** These two include today. */
export const FOOD_DAYS = 14;
export const WEIGHT_DAYS = 28;

const DEFAULT_TARGET_CALORIES = 2300;
const KCAL_PER_FAT_G = 9;
const MIN_ITEMS_PER_FULL_DAY = 2;
const MIN_WEIGHT_GAP_DAYS = 7;
const TOP_NUTRIENT_FOODS = 3;
const TOP_LOGGED_FOODS = 5;
const MAX_NAME_LENGTH = 60;
const DAY_MS = 86_400_000;

const NUTRIENTS = {
  salt: {
    grams: (item: LoggedItem) => sodiumMgToSaltG(item.sodiumMg), onLabel: "saltG",
    topic: "salt", average: "salt_avg", limit: "salt_limit",
  },
  saturatedFat: {
    grams: (item: LoggedItem) => item.saturatedFatG, onLabel: "saturatedFatG",
    topic: "saturated_fat", average: "sat_fat_avg", limit: "sat_fat_limit",
  },
} as const;

const sum = <T>(list: T[], value: (entry: T) => number) => list.reduce((total, entry) => total + value(entry), 0);
const round = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;
// Amounts keep two decimals, which removes float noise. phraseFact rounds them down, because they are minimums.
const amount = (value: number) => round(value, 2);
const shownGrams = (grams: number) => Math.floor(round(grams * 10, 1)) / 10;

export function shiftDayKey(dayKey: string, days: number): string {
  return new Date(Date.parse(dayKey) + days * DAY_MS).toISOString().slice(0, 10);
}

/** A hash that changes whenever the value does. */
export function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** The diary stores 0 for "not known", so 0 only counts when the label said so before the food was logged. */
function knownGrams(item: LoggedItem, nutrient: Nutrient): number | null {
  const { grams, onLabel } = NUTRIENTS[nutrient];
  const logged = grams(item);
  if (logged > 0) return logged;
  const { label, labelScannedAt, loggedCreatedAt } = item;
  const stated = label && labelScannedAt && labelScannedAt <= loggedCreatedAt && label.nutrients[onLabel] != null;
  return stated ? 0 : null;
}

const averageDayKeys = (todayKey: string) =>
  Array.from({ length: AVERAGE_DAYS }, (_, index) => shiftDayKey(todayKey, -1 - index));

function fullDayKeys({ items, todayKey }: DiaryInput, targetCalories: number): Set<string> {
  return new Set(averageDayKeys(todayKey).filter((day) => {
    const logged = items.filter((item) => item.dayKey === day);
    return logged.length >= MIN_ITEMS_PER_FULL_DAY
      && amount(sum(logged, (item) => item.calories)) >= targetCalories / 2;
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
function resolveLimits({ limits, profile }: DiaryInput, targetCalories: number): Record<Nutrient, Limit> {
  const saturatedFat = limits.saturatedFat
    ?? { grams: (targetCalories * SATURATED_FAT_MAX_ENERGY_SHARE) / KCAL_PER_FAT_G, source: "japan_2025" };
  let salt = limits.salt;
  if (salt?.source !== "custom") {
    // Any declared condition caps the default salt limit, even one with no sodium rule.
    const hasCondition = profile.conditions.some((condition) => condition.trim() !== "");
    salt = hasCondition
      ? { grams: salt?.grams ?? HYPERTENSION_SALT_LIMIT_G, source: "condition_rule" }
      : salt ?? { grams: generalSaltLimitG(profile.sex), source: "japan_2025" };
  }
  return {
    salt: { ...salt, grams: round(salt.grams, 1) },
    saturatedFat: { ...saturatedFat, grams: round(saturatedFat.grams, 1) },
  };
}

function weightChange({ weights, todayKey }: DiaryInput): { kg: number; days: number } | null {
  const from = shiftDayKey(todayKey, 1 - WEIGHT_DAYS);
  const recent = weights
    .filter(({ dayKey }) => dayKey >= from && dayKey <= todayKey)
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  if (recent.length < 2) return null;
  const [first, last] = [recent[0], recent[recent.length - 1]];
  const days = Math.round((Date.parse(last.dayKey) - Date.parse(first.dayKey)) / DAY_MS);
  // Two decimals only remove float noise; whether the change is worth mentioning is for the wording to decide.
  return days >= MIN_WEIGHT_GAP_DAYS ? { kg: round(last.kg - first.kg, 2), days } : null;
}

/**
 * Compares figures as they are shown, so that advice never calls "7.5 g" more than a limit of 7.5 g.
 * Those that show as 0 are left out: "at least 0 g" says nothing.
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
    const perDay = days > 0 ? amount(sum(diary, grams) / days) : 0;
    const over = compares && shownGrams(perDay) > limits[nutrient].grams;
    if (shownGrams(perDay) > 0) add(average, topic, perDay, { days, over });
    if (over) add(limit, topic, limits[nutrient].grams);
    const saltToday = nutrient === "salt" ? amount(sum(today, grams)) : 0;
    if (shownGrams(saltToday) > 0) add("salt_today", topic, saltToday);
  }

  const target = compares && targetCalories !== null ? Math.round(targetCalories) : null;
  const energyPerDay = days > 0 ? amount(sum(diary, (item) => item.calories) / days) : 0;
  const energyToday = amount(sum(today, (item) => item.calories));
  if (energyPerDay >= 1) {
    add("energy_avg", "energy", energyPerDay, { days, over: target !== null && Math.floor(energyPerDay) > target });
  }
  if (target !== null) add("energy_target", "energy", target);
  if (energyToday >= 1) {
    add("energy_today", "energy", energyToday);
    if (target !== null && target > energyToday) add("energy_left", "energy", amount(target - energyToday));
  }

  const change = weightChange(input);
  if (change) add("weight_change", "weight", change.kg, { days: change.days });

  // Water has its own log, so these days need no full food diary.
  const waterDays = averageDayKeys(input.todayKey);
  const water = input.water.filter(({ dayKey, ml }) => waterDays.includes(dayKey) && ml > 0);
  if (water.length > 0) {
    add("water_avg", "water", Math.round(sum(water, ({ ml }) => ml) / water.length), { days: water.length });
    if (compares && input.waterTargetMl > 0) add("water_target", "water", Math.round(input.waterTargetMl));
  }
  return facts;
}

// Line breaks and tabs become spaces; other control and invisible formatting characters are dropped.
const cleanName = (name: string) =>
  name.replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/ +/g, " ").trim();
// By code point, so that no character is cut in half.
const shortName = (name: string) => [...name].slice(0, MAX_NAME_LENGTH).join("").trim();

/**
 * Whether advice may name a food. No word list knows every food, so a person with an allergy only gets foods
 * whose label was read in full and shows none of it. Checks whole names, before they are cut.
 */
function mayName({ name, label }: LoggedItem, allergies: string[]): boolean {
  if (allergies.length === 0) return true;
  if (!label) return false;
  const names = [name, label.nameVi, label.nameJa, label.nameEn].map(cleanName).filter(Boolean);
  return assessAllergies(allergies, label).every(({ status }) => status === "not_seen")
    && !names.some((text) => mentionsAllergen(text, allergies));
}

function namesOf({ name, label }: LoggedItem): Record<AdviceLanguage, string> {
  const pick = (onLabel: string | undefined) => shortName(cleanName(onLabel ?? "") || cleanName(name));
  return { vi: pick(label?.nameVi), ja: pick(label?.nameJa), en: pick(label?.nameEn) };
}

/** The amount in one entry, averaged over the entries where it is known. */
function gramsPerEntry(entries: LoggedItem[], nutrient: Nutrient): number | null {
  const known = entries.map((item) => knownGrams(item, nutrient)).filter((grams) => grams !== null);
  return known.length > 0 ? round(sum(known, (grams) => grams) / known.length, 1) : null;
}

const TOP_FOR: { topic: AdviceFood["topFor"][number]; average: FactKind; amountOf: (item: LoggedItem) => number }[] = [
  { topic: "salt", average: "salt_avg", amountOf: NUTRIENTS.salt.grams },
  { topic: "saturated_fat", average: "sat_fat_avg", amountOf: NUTRIENTS.saturatedFat.grams },
  { topic: "energy", average: "energy_avg", amountOf: (item) => item.calories },
];

/**
 * Foods the advice may name: first those that added most salt to the averaged days, then most saturated fat,
 * then the most logged ones. Expects the newest entries first; a food is named as in its newest entry.
 */
function buildFoods({ items, todayKey, profile }: DiaryInput, fullDays: Set<string>, facts: AdviceFact[]): AdviceFood[] {
  const from = shiftDayKey(todayKey, 1 - FOOD_DAYS);
  const byFood = new Map<string, LoggedItem[]>();
  for (const item of items) {
    if (item.dayKey < from || item.dayKey > todayKey) continue;
    const key = item.foodId !== null ? `id:${item.foodId}` : `name:${cleanName(item.name).toLowerCase()}`;
    byFood.set(key, [...(byFood.get(key) ?? []), item]);
  }
  const allFoods = [...byFood.values()];
  const added = (amountOf: (item: LoggedItem) => number) => (entries: LoggedItem[]) =>
    round(sum(entries.filter((item) => fullDays.has(item.dayKey)), amountOf), 6);
  // Sorting keeps the order of equals, so a tie goes to the food logged last.
  const top = (foods: LoggedItem[][], count: number, score: (entries: LoggedItem[]) => number) =>
    foods.filter((entries) => score(entries) > 0).sort((a, b) => score(b) - score(a)).slice(0, count);

  // Found among all foods: when the real top one may not be named, no other may take its place.
  const leaders = TOP_FOR
    .filter(({ average }) => facts.some(({ kind }) => kind === average))
    .map(({ topic, amountOf }) => ({ topic, entries: top(allFoods, 1, added(amountOf))[0] }));

  const allergies = profile.allergies.filter((allergy) => allergy.trim() !== "");
  const safe = allFoods.filter((entries) =>
    cleanName(entries[0].name) !== "" && entries.every((item) => mayName(item, allergies)));
  const chosen = new Set([
    ...top(safe, TOP_NUTRIENT_FOODS, added(NUTRIENTS.salt.grams)),
    ...top(safe, TOP_NUTRIENT_FOODS, added(NUTRIENTS.saturatedFat.grams)),
    ...top(safe, TOP_LOGGED_FOODS, (entries) => entries.length),
  ]);

  return [...chosen].map((entries, index) => ({
    id: `M${index + 1}`,
    name: namesOf(entries[0]),
    calories: Math.round(sum(entries, (item) => item.calories) / entries.length),
    saltG: gramsPerEntry(entries, "salt"),
    saturatedFatG: gramsPerEntry(entries, "saturatedFat"),
    times: entries.length,
    topFor: leaders.filter((leader) => leader.entries === entries).map(({ topic }) => topic),
  }));
}

function ageGroupOf(age: number | null): AdviceData["ageGroup"] {
  if (age === null || !(age >= 18)) return null;
  if (age < 30) return "18-29";
  if (age < 50) return "30-49";
  if (age < 65) return "50-64";
  return age < 75 ? "65-74" : "75+";
}

/** Changes when stored advice may no longer suit the person. A hash, so that no health data is stored with it. */
function profileKeyOf({ allergies, conditions, age, sex }: AdviceProfile, gate: AdviceGate): string {
  const normalize = (labels: string[]) =>
    [...new Set(labels.map((label) => label.trim().toLowerCase()).filter(Boolean))].sort();
  return fingerprint([normalize(allergies), normalize(conditions), ageGroupOf(age), sex, gate]);
}

/** Computes every figure and food that advice may mention. Amounts are minimums: unknown ones count as 0. */
export function buildAdviceData(input: DiaryInput): AdviceData {
  const { profile, gate, items, diaryKey } = input;
  const target = input.targetCalories !== null && input.targetCalories > 0 ? input.targetCalories : null;
  const fullDays = fullDayKeys(input, target ?? DEFAULT_TARGET_CALORIES);
  const limits = resolveLimits(input, target ?? DEFAULT_TARGET_CALORIES);
  const diary = items.filter((item) => fullDays.has(item.dayKey));
  const facts = buildFacts(input, fullDays, limits, target);
  return {
    profile,
    ageGroup: ageGroupOf(profile.age),
    fullDays: fullDays.size,
    facts,
    foods: buildFoods(input, fullDays, facts),
    coverage: { salt: coverageOf(diary, "salt"), saturatedFat: coverageOf(diary, "saturatedFat") },
    limitSource: { salt: limits.salt.source, saturatedFat: limits.saturatedFat.source },
    diaryKey,
    profileKey: profileKeyOf(profile, gate),
  };
}
