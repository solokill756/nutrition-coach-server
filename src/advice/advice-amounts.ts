import { sodiumMgToSaltG } from "../nutrition/japan-limits";
import type { LoggedItem } from "./advice-facts";

export type Nutrient = "salt" | "saturatedFat";

export const NUTRIENTS = {
  salt: {
    grams: (item: LoggedItem) => sodiumMgToSaltG(item.sodiumMg), onLabel: "saltG",
    topic: "salt", average: "salt_avg", limit: "salt_limit",
  },
  saturatedFat: {
    grams: (item: LoggedItem) => item.saturatedFatG, onLabel: "saturatedFatG",
    topic: "saturated_fat", average: "sat_fat_avg", limit: "sat_fat_limit",
  },
} as const;

const DAY_MS = 86_400_000;

export function shiftDayKey(dayKey: string, days: number): string {
  return new Date(Date.parse(dayKey) + days * DAY_MS).toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export const sum = <T>(list: T[], value: (entry: T) => number) =>
  list.reduce((total, entry) => total + value(entry), 0);

export const round = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;

// The diary rounds what it stores: 2 g of salt comes back as 1.999996 g and must still read as 2 g.
const STORAGE_ERROR = 0.001;

/** For "at least": never more than was logged. */
export const roundDown = (value: number, decimals: number) =>
  Math.floor(Number(((value + STORAGE_ERROR) * 10 ** decimals).toFixed(6))) / 10 ** decimals;

/** For "at most". */
export const roundUp = (value: number) => Math.ceil(value - STORAGE_ERROR);

/**
 * The diary stores null or, for salt and in older entries, 0 for "not known", so 0 only counts when the label printed 0 before the food was logged.
 * An entry with 0 of something its label does state is not known either.
 */
export function knownGrams(item: LoggedItem, nutrient: Nutrient): number | null {
  const { grams, onLabel } = NUTRIENTS[nutrient];
  const logged = grams(item);
  if (logged > 0) return logged;
  const { label, labelScannedAt, loggedCreatedAt } = item;
  const printedZero = label?.nutrients[onLabel] === 0 && labelScannedAt !== null && labelScannedAt <= loggedCreatedAt;
  return printedZero ? 0 : null;
}
