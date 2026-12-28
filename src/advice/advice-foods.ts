import { assessAllergies } from "../food-labels/allergens";
import { knownGrams, NUTRIENTS, type Nutrient, round, roundDown, shiftDayKey, sum } from "./advice-amounts";
import type { DiaryInput, LoggedItem } from "./advice-facts";
import { mentionsAllergen } from "./allergy-words";
import type { AdviceFact, AdviceFood, AdviceLanguage, FactKind } from "./types";

/** Includes today. */
export const FOOD_DAYS = 14;

const TOP_NUTRIENT_FOODS = 3;
const TOP_LOGGED_FOODS = 5;
const MAX_NAME_LENGTH = 60;

// Line breaks and tabs become spaces; other control and invisible formatting characters are dropped.
export const cleanName = (name: string) =>
  name.replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/ +/g, " ").trim();
// By code point, so that no character is cut in half.
const shortName = (name: string) => [...name].slice(0, MAX_NAME_LENGTH).join("").trim();

/**
 * Whether advice may name a food. No word list knows every food, so a person with an allergy only gets foods
 * whose label was read in full and shows none of it. Checks whole names, before they are cut.
 */
export function mayName({ name, label }: LoggedItem, allergies: string[]): boolean {
  if (!cleanName(name)) return false;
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

/** The least amount in one entry, averaged over the entries where it is known. */
function gramsPerEntry(entries: LoggedItem[], nutrient: Nutrient): number | null {
  const known = entries.map((item) => knownGrams(item, nutrient)).filter((grams) => grams !== null);
  return known.length > 0 ? roundDown(sum(known, (grams) => grams) / known.length, 1) : null;
}

/** Entries that share a food id or a name are one dish: the same dish often exists under several ids. */
function groupByFood(items: LoggedItem[]): LoggedItem[][] {
  let groups: { keys: Set<string>; entries: LoggedItem[] }[] = [];
  for (const item of items) {
    const name = cleanName(item.name).normalize("NFKC").toLowerCase();
    const keys = item.foodId === null ? [`name:${name}`] : [`id:${item.foodId}`, ...(name ? [`name:${name}`] : [])];
    const [group, ...others] = groups.filter((candidate) => keys.some((key) => candidate.keys.has(key)));
    if (!group) {
      groups.push({ keys: new Set(keys), entries: [item] });
      continue;
    }
    // This entry links groups that looked different so far.
    for (const other of others) {
      other.keys.forEach((key) => group.keys.add(key));
      group.entries.push(...other.entries);
    }
    groups = groups.filter((candidate) => !others.includes(candidate));
    keys.forEach((key) => group.keys.add(key));
    group.entries.push(item);
  }
  return groups.map(({ entries }) => entries);
}

const inFoodDays = ({ items, todayKey }: DiaryInput) => {
  const from = shiftDayKey(todayKey, 1 - FOOD_DAYS);
  return items.filter(({ dayKey }) => dayKey >= from && dayKey <= todayKey);
};

/** The logged foods that advice may name to this person. */
function safeFoods(foods: LoggedItem[][], { profile }: DiaryInput): LoggedItem[][] {
  const allergies = profile.allergies.filter((allergy) => allergy.trim() !== "");
  return foods.filter((entries) => entries.every((item) => mayName(item, allergies)));
}

/** Every name an entry of these foods would be shown with. */
export function safeNames(input: DiaryInput): Record<AdviceLanguage, string[]> {
  const names = safeFoods(groupByFood(inFoodDays(input)), input).flat().map(namesOf);
  const inLanguage = (language: AdviceLanguage) => [...new Set(names.map((name) => name[language]).filter(Boolean))];
  return { vi: inLanguage("vi"), ja: inLanguage("ja"), en: inLanguage("en") };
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
export function buildFoods(input: DiaryInput, fullDays: Set<string>, facts: AdviceFact[]): AdviceFood[] {
  const allFoods = groupByFood(inFoodDays(input));
  const added = (amountOf: (item: LoggedItem) => number) => (entries: LoggedItem[]) =>
    round(sum(entries.filter((item) => fullDays.has(item.dayKey)), amountOf), 6);
  // Sorting keeps the order of equals, so a tie goes to the food logged last.
  const top = (foods: LoggedItem[][], count: number, score: (entries: LoggedItem[]) => number) =>
    foods.filter((entries) => score(entries) > 0).sort((a, b) => score(b) - score(a)).slice(0, count);

  // Found among all foods: when the real top one may not be named, no other may take its place.
  const leaders = TOP_FOR
    .filter(({ average }) => facts.some(({ kind }) => kind === average))
    .map(({ topic, amountOf }) => ({ topic, entries: top(allFoods, 1, added(amountOf))[0] }));

  const safe = safeFoods(allFoods, input);
  const chosen = new Set([
    ...top(safe, TOP_NUTRIENT_FOODS, added(NUTRIENTS.salt.grams)),
    ...top(safe, TOP_NUTRIENT_FOODS, added(NUTRIENTS.saturatedFat.grams)),
    ...top(safe, TOP_LOGGED_FOODS, (entries) => entries.length),
  ]);

  return [...chosen].map((entries, index) => ({
    id: `M${index + 1}`,
    name: namesOf(entries[0]),
    calories: roundDown(sum(entries, (item) => item.calories) / entries.length, 0),
    saltG: gramsPerEntry(entries, "salt"),
    saturatedFatG: gramsPerEntry(entries, "saturatedFat"),
    times: entries.length,
    topFor: leaders.filter((leader) => leader.entries === entries).map(({ topic }) => topic),
  }));
}
