import type { LogFoodEntity } from "./entities/log-food.entity";

export type DayIntakeTotals = {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalSodium: number;
  totalSugar: number;
  totalSaturatedFat: number;
  totalCholesterol: number;
  totalPotassium: number;
  totalFiber: number;
  totalPhosphorus: number;
  /** The totals that miss the figure of at least one entry. Left out when there are none. */
  incomplete?: string[];
};

const LOGGED = {
  totalCalories: "calories",
  totalProtein: "proteinG",
  totalCarbs: "totalCarbohydratesG",
  totalFat: "totalFatG",
  totalSodium: "sodiumMg",
  totalSugar: "sugarsG",
  totalSaturatedFat: "saturatedFatG",
  totalCholesterol: "cholesterolMg",
  totalPotassium: "potassiumMg",
  totalFiber: "dietaryFibersG",
  totalPhosphorus: "phosphorusMg",
} as const;
type Total = keyof typeof LOGGED;

/** Whether the entry has no figure, or only the known part of it. */
export const missesFigure = <K extends keyof LogFoodEntity>(
  entry: Pick<LogFoodEntity, K> & Partial<Pick<LogFoodEntity, "incompleteNutrients">>, figure: K,
): boolean => entry[figure] == null || (entry.incompleteNutrients ?? []).includes(figure);

/** Sums LogFood snapshot rows (numeric columns are strings); null or empty counts as 0. */
export function sumDayIntake(rows: Pick<LogFoodEntity, (typeof LOGGED)[Total] | "incompleteNutrients">[]): DayIntakeTotals {
  const totals = {} as Record<Total, number>;
  const incomplete: string[] = [];
  for (const [total, column] of Object.entries(LOGGED) as [Total, (typeof LOGGED)[Total]][]) {
    totals[total] = rows.reduce((sum, row) => sum + (Number(row[column]) || 0), 0);
    if (rows.some((row) => missesFigure(row, column))) incomplete.push(total);
  }
  return incomplete.length ? { ...totals, incomplete } : totals;
}
