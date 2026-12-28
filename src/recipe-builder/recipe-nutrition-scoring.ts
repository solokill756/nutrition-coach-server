import { needsOwnLevels } from "../nutrition/safe-targets";
import type { RecipeGenerationContext } from "../nutrition/user-context.service";
import type { RecipeMealSlot } from "./dto/recipe.dto";

export type MealNutritionTarget = {
  calories: number;
  /** null: no protein goal, with kidney or thyroid disease. */
  protein: number | null;
  carbs: number;
  fat: number;
};

export const MEAL_SPLITS: Record<RecipeMealSlot, number> = {
  breakfast: 0.25,
  lunch: 0.35,
  snack: 0.1,
  dinner: 0.3,
};

/** This meal's share of the day from the user's split (may be 0), else the default. */
export function userMealShare(ctx: RecipeGenerationContext, mealSlot: RecipeMealSlot): number {
  const share = ctx.mealSplits?.[mealSlot];
  return typeof share === "number" && Number.isFinite(share) && share >= 0
    ? share
    : MEAL_SPLITS[mealSlot];
}

/** Share used for one meal's targets: the user's, or the default when they set it to 0%. */
export function mealShare(ctx: RecipeGenerationContext, mealSlot: RecipeMealSlot): number {
  const share = userMealShare(ctx, mealSlot);
  return share > 0 ? share : MEAL_SPLITS[mealSlot];
}

export const usesDefaultShare = (ctx: RecipeGenerationContext, mealSlot: RecipeMealSlot) =>
  userMealShare(ctx, mealSlot) === 0;

export function thresholdMidpoint(
  ctx: RecipeGenerationContext,
  nutrient: string,
): number | null {
  const row = ctx.thresholds.find((item) => item.nutrient.toLowerCase() === nutrient);
  if (!row) return null;
  const min = row.minAmount;
  const max = row.maxAmount;
  if (min != null && max != null) return (Number(min) + Number(max)) / 2;
  if (max != null) return Number(max);
  if (min != null) return Number(min);
  return null;
}

/** Protein for a meal with this share of the day. */
export function proteinTarget(ctx: RecipeGenerationContext, dailyCalories: number, share: number): number | null {
  if (needsOwnLevels(ctx.healthDetailed.map((h) => h.conditionName))) return null;
  return Math.round((thresholdMidpoint(ctx, "protein") ?? (dailyCalories * 0.25) / 4) * share);
}

export function slotTarget(
  ctx: RecipeGenerationContext,
  mealSlot: RecipeMealSlot,
): MealNutritionTarget {
  const dailyCalories =
    ctx.dailyTargetCalories ??
    thresholdMidpoint(ctx, "calories") ??
    Math.max(1600, Math.round((ctx.remaining.calories ?? 2000) + ctx.todayIntake.totalCalories));
  const split = mealShare(ctx, mealSlot);
  return {
    calories: Math.round(dailyCalories * split),
    protein: proteinTarget(ctx, dailyCalories, split),
    carbs: Math.round((thresholdMidpoint(ctx, "carbs") ?? (dailyCalories * 0.5) / 4) * split),
    fat: Math.round((thresholdMidpoint(ctx, "fat") ?? (dailyCalories * 0.25) / 9) * split),
  };
}

export function distanceScore(actual: number, target: number): number {
  if (target <= 0) return 1;
  const distance = Math.abs(actual - target) / target;
  return Math.max(0, Math.min(1, 1 - distance));
}

export function scoreNutrition(
  actual: { calories?: number; protein?: number; carbs?: number; fat?: number },
  target: MealNutritionTarget,
): number {
  const parts = [
    distanceScore(Number(actual.calories ?? 0), target.calories),
    ...(target.protein === null ? [] : [distanceScore(Number(actual.protein ?? 0), target.protein)]),
    distanceScore(Number(actual.carbs ?? 0), target.carbs),
    distanceScore(Number(actual.fat ?? 0), target.fat),
  ];
  return Math.round((parts.reduce((sum, item) => sum + item, 0) / parts.length) * 100) / 100;
}

export function scoreWarnings(
  actual: { calories?: number; protein?: number; carbs?: number; fat?: number },
  target: MealNutritionTarget,
): string[] {
  const warnings: string[] = [];
  const check = (
    label: string,
    value: number | undefined,
    targetValue: number | null,
    unit: string,
  ) => {
    if (targetValue == null || targetValue <= 0 || value == null) return;
    const diff = Math.abs(value - targetValue) / targetValue;
    if (diff > 0.15) {
      const direction = value > targetValue ? "above" : "below";
      warnings.push(
        `${label} is ${Math.round(diff * 100)}% ${direction} this meal's target ` +
          `(${Math.round(value)} ${unit} vs ${Math.round(targetValue)} ${unit}).`,
      );
    }
  };
  check("Calories", actual.calories, target.calories, "kcal");
  check("Protein", actual.protein, target.protein, "g");
  check("Carbs", actual.carbs, target.carbs, "g");
  check("Fat", actual.fat, target.fat, "g");
  return warnings;
}

/**
 * Most kcal one serving may have: this meal's share of the day, but never more
 * than what is left today. (Not "left today × share": that shrinks every later
 * meal even when the day is on plan.) Null when nothing is known about today.
 */
export function slotCaloriesCap(
  ctx: RecipeGenerationContext,
  mealSlot: RecipeMealSlot,
): number | null {
  const remaining = ctx.remaining.calories;
  if (remaining == null || !Number.isFinite(remaining)) return null;
  const share = slotTarget(ctx, mealSlot).calories;
  return Math.max(0, Math.round(Math.min(remaining, share)));
}
