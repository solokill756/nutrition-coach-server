import { applyDecorators, BadRequestException } from "@nestjs/common";
import { IsNumber, Max, Min } from "class-validator";
import { conditionKey } from "./condition-key";
import { normalizeGoalType } from "./goal-type";

/*
 * The safety rules for weights, goals and daily targets. Every way to set or calculate them goes through here:
 * onboarding, the profile, the goal, the weight log and every recalculation.
 */

export const ADULT_AGE = 18;
const UNDERWEIGHT_BMI = 18.5;
const LOSS_FLOOR_KCAL = { male: 1500, other: 1200 };

/** For a weight or goal weight in a request. Stored values are not checked. */
export const IsBodyWeightKg = () => applyDecorators(IsNumber(), Min(20), Max(400));

/** Refuses a height outside 50 to 250 cm. The one an account already has may be sent again, or it would block the rest. */
export function refuseHeight(heightCm: number, stored: number | null | undefined): void {
  if ((heightCm >= 50 && heightCm <= 250) || heightCm === stored) return;
  throw new BadRequestException({ errorKey: "validation.failed", message: "Please check your input" });
}

export type Body = { age: number | null; heightCm: number | null; currentWeightKg: number | null };

export const isMinor = (age: number | null | undefined): boolean => age != null && age < ADULT_AGE;

/** Why this person must not be helped to lose weight, or null. */
export function noLossReason({ age, heightCm, currentWeightKg }: Body): "Under18" | "Underweight" | null {
  if (isMinor(age)) return "Under18";
  if (!heightCm || !currentWeightKg) return null;
  return currentWeightKg / (heightCm / 100) ** 2 < UNDERWEIGHT_BMI ? "Underweight" : null;
}

/** The goal to calculate with. The stored goal stays as it is, so it counts again once it is safe. */
export const goalToCalculate = (goalType: string, body: Body): string =>
  normalizeGoalType(goalType) === "weight_loss" && noLossReason(body) ? "maintenance" : goalType;

/** The cut for losing weight stops at the floor, and never asks for more than the maintain level. */
export function weightLossCalories(maintainKcal: number, deficitKcal: number, gender: string | null): number {
  const floor = gender?.trim().toLowerCase() === "male" ? LOSS_FLOOR_KCAL.male : LOSS_FLOOR_KCAL.other;
  return Math.min(maintainKcal, Math.max(floor, maintainKcal - deficitKcal));
}

// The web shows these sentences as they are.
const REFUSALS = {
  weightLossUnder18: "Losing weight cannot be the goal under 18. Choose another goal, or ask a doctor.",
  weightLossUnderweight:
    "Your weight is below the recommended range, so losing weight cannot be the goal. Choose another goal, or ask a doctor.",
  goalWeightUnder18: "Under 18, the goal weight cannot be below the current weight.",
  goalWeightUnderweight:
    "Your weight is below the recommended range, so the goal weight cannot be below your current weight.",
  customCaloriesUnder18: "Under 18, daily calories are calculated for you and cannot be set by hand.",
};

const refuse = (key: keyof typeof REFUSALS) =>
  new BadRequestException({ errorKey: `users.errors.${key}`, message: REFUSALS[key] });

type Goal = { goalType?: string | null; goalWeightKg?: number | null };

// The web sends the stored goal weight again with every save, converted to pounds and back.
const SAME_WEIGHT_KG = 0.1;

/** A goal weight below the current one, for someone who must not lose weight. */
export const isUnsafeGoalWeight = (goalWeightKg: number | null | undefined, body: Body): boolean =>
  goalWeightKg != null && noLossReason(body) != null && body.currentWeightKg != null
    && goalWeightKg < body.currentWeightKg - SAME_WEIGHT_KG;

/**
 * Refuses a goal that is not safe for this person, and gives the goal weight to save. `body` is the person after the
 * change. What a completed account already has (`stored`) may be sent again, or it would block every other change; the
 * stored goal weight is then kept as it is, so that repeated requests cannot move it down. Goal types are normalized.
 */
export function refuseUnsafeGoal(
  body: Body, asked: Goal & { targetCalories?: number }, stored: Goal = {},
): number | null | undefined {
  if (asked.targetCalories != null && isMinor(body.age)) throw refuse("customCaloriesUnder18");
  const { goalWeightKg } = asked;
  const reason = noLossReason(body);
  if (!reason) return goalWeightKg;
  if (asked.goalType === "weight_loss" && stored.goalType !== "weight_loss") throw refuse(`weightLoss${reason}`);
  if (goalWeightKg == null || !isUnsafeGoalWeight(goalWeightKg, body)) return goalWeightKg;
  const isStored = stored.goalWeightKg != null && Math.abs(goalWeightKg - stored.goalWeightKg) < SAME_WEIGHT_KG;
  if (!isStored) throw refuse(`goalWeight${reason}`);
  return stored.goalWeightKg;
}

/** The app has no levels for kidney and thyroid disease, and general ones may be wrong for them. */
export const needsOwnLevels = (conditions: readonly string[]) =>
  conditions.some((condition) => /kidney|thyroid/.test(conditionKey(condition)));

const GENERAL_MINIMUMS = ["protein", "potassium", "phosphorus"];

/**
 * The limits as they may be shown or used. With kidney or thyroid disease the general minimums for protein, potassium
 * and phosphorus are left out. Maximums, and what the person or a condition rule has set, stay.
 */
export function withoutGeneralMinimums<T extends {
  nutrient: string; minAmount: number | null; maxAmount: number | null; origin?: string;
}>(limits: T[], conditions: readonly string[]): T[] {
  if (!needsOwnLevels(conditions)) return limits;
  return limits.flatMap((limit) => {
    const isGeneral = limit.origin === "system" || limit.origin === "rebalance";
    if (!isGeneral || !GENERAL_MINIMUMS.includes(limit.nutrient.trim().toLowerCase())) return [limit];
    return limit.maxAmount == null ? [] : [{ ...limit, minAmount: null }];
  });
}

type Protein = "proteinG" | "proteinPercent";

/** The targets as they may be shown: no protein goal with kidney or thyroid disease. */
export function withoutProteinGoal<T extends Record<Protein, number>>(
  targets: T, conditions: readonly string[],
): Omit<T, Protein> & Record<Protein, number | null> {
  return needsOwnLevels(conditions) ? { ...targets, proteinG: null, proteinPercent: null } : targets;
}

export const hasDeclaredCondition = (conditions: readonly string[]): boolean =>
  conditions.some((condition) => condition.trim() !== "");
