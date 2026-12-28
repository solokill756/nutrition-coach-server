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

/** How the warning about a potassium minimum starts. */
export const LOW_POTASSIUM = "Potassium is low";

// Saved recipes keep the sentence they were made with. The second form of each was used until October 2026.
const GENERAL_LEVEL_WARNINGS = [
  /^Protein is \d+% (above|below) this meal's target /,
  /^Protein differs from the slot target /,
  new RegExp(`^${LOW_POTASSIUM}( for this \\w+)?: [\\d,]+ mg vs `),
  /^Caution: Recipe potassium \(.*\) is below your daily target /,
];

const isGeneralLevel = (warning: string) => GENERAL_LEVEL_WARNINGS.some((general) => general.test(warning));

/**
 * Both apps write the safety warnings of an AI recipe into its description, as a list under a heading. The web writes
 * "Safety warnings:" and "- ", the Flutter app "Safety Warnings", an empty line and "• ".
 */
const WARNINGS_HEADING = /^\s*Safety warnings:?\s*$/i;

function descriptionWithoutGeneralLevels(description: string): string {
  const parts: string[] = [];
  for (const part of description.split("\n\n")) {
    const lines = part.split("\n");
    const kept = lines.filter((line) => !(/^[-•] /.test(line) && isGeneralLevel(line.slice(2))));
    if (kept.length === lines.length) {
      parts.push(part);
      continue;
    }
    // A heading goes with the last warning under it, in this part or in the one before.
    if (WARNINGS_HEADING.test(kept[kept.length - 1] ?? "")) kept.pop();
    if (kept.some((line) => line.trim())) parts.push(kept.join("\n"));
    else if (WARNINGS_HEADING.test(parts[parts.length - 1] ?? "")) parts.pop();
  }
  return parts.join("\n\n");
}

type SavedRecipe = { description?: string | null; score: number | null; warnings: string[]; safetyWarnings: string[] };
export type LoadedRecipe<T extends SavedRecipe = SavedRecipe> = { recipe: T; scoreCountsProtein: boolean };

/**
 * A saved recipe as this reader may see it. With kidney or thyroid disease it says nothing about a protein target or a
 * potassium minimum, whoever made it and whenever that was.
 */
export function recipeForReader<T extends SavedRecipe>(
  { recipe, scoreCountsProtein }: LoadedRecipe<T>, conditions: readonly string[],
): T {
  if (!needsOwnLevels(conditions)) return recipe;
  const allowed = (warnings: string[]) => warnings.filter((warning) => !isGeneralLevel(warning));
  return {
    ...recipe,
    ...(recipe.description && { description: descriptionWithoutGeneralLevels(recipe.description) }),
    score: scoreCountsProtein ? null : recipe.score,
    warnings: allowed(recipe.warnings),
    safetyWarnings: allowed(recipe.safetyWarnings),
  };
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
