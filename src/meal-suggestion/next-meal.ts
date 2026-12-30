import type { MainMeal } from "./shop-items/types";

export const MAIN_MEALS: readonly MainMeal[] = ["breakfast", "lunch", "dinner"];

/** The meal whose hours the user's clock is in: 4:00–9:59, 10:00–14:59, 15:00–21:59. Null at night. */
export function mealByClock(now: Date, tzOffsetMinutes: number): MainMeal | null {
  const hour = new Date(now.getTime() + tzOffsetMinutes * 60_000).getUTCHours();
  if (hour < 4 || hour >= 22) return null;
  if (hour < 10) return "breakfast";
  return hour < 15 ? "lunch" : "dinner";
}

/** The first meal not eaten yet, from the clock's meal on. Null when the day is done. */
export function nextMeal(byClock: MainMeal | null, eaten: ReadonlySet<MainMeal>): MainMeal | null {
  if (!byClock) return null;
  return MAIN_MEALS.slice(MAIN_MEALS.indexOf(byClock)).find((meal) => !eaten.has(meal)) ?? null;
}
