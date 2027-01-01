import type { EntityManager } from "typeorm";
import { eraseAdvice } from "../advice/erase-advice";

/** Tables whose rows belong to one person and that no other table points at. */
const OWN_TABLES = [
  "LogFood", "LogFoodCopy", "ExerciseLog", "WaterLog", "Weight", "DailyDiaryStatus", "UserGoal", "UserHealthCondition",
  "UserNutritionalThreshold", "UserStapleFood", "UserNotification", "UserExternalAccount", "UserSession",
  "FoodLabelRead", "MealSuggestion",
];

/** Tables that no code reads or writes any more. An older database may lack them, which must not stop a deletion. */
const UNUSED_TABLES = ["DailyNutritionSummary", "FridgeManualPlanGeneration"];

/** Rows of the person that rows of other people can point at. */
const SHAREABLE_TABLES = ["Food", "Exercise", "Meal", "Recipe"];

/**
 * True for a food `f` that no row refers to. Asked once the person's own rows are gone, so what is left belongs
 * to others, rows marked as deleted included. Recipes keep food ids inside JSON text.
 */
const FOOD_IS_UNUSED = `
  NOT EXISTS (SELECT 1 FROM "LogFood" l WHERE l."FoodId" = f."Id")
  AND NOT EXISTS (SELECT 1 FROM "MealFood" m WHERE m."FoodId" = f."Id")
  AND NOT EXISTS (SELECT 1 FROM "UserStapleFood" s WHERE s."FoodId" = f."Id")
  AND NOT EXISTS (
    SELECT 1 FROM "RecipeIngredient" i
    WHERE substring(i."QuantityRaw", '"foodId" *: *"?([0-9]+)') = CAST(f."Id" AS text)
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Recipe" r
    WHERE ',' || replace(replace(substring(r."Source", '"selectedFoodIds" *: *[[]([0-9, "]*)'), ' ', ''), '"', '') || ','
      LIKE '%,' || CAST(f."Id" AS text) || ',%'
  )`;

/** Everything about the person goes; the row itself stays so that its id is never given to someone else. */
const EMPTY_ACCOUNT = `
  UPDATE "AppUser" SET
    "Email" = NULL, "PasswordHash" = NULL, "DisplayName" = 'Deleted user', "AvatarUrl" = NULL,
    "Status" = 0, "Role" = 'user', "IsProfileComplete" = false,
    "Age" = NULL, "Sex" = NULL, "Weight" = NULL, "StartWeight" = NULL, "GoalWeight" = NULL, "Height" = NULL,
    "DietType" = NULL, "Allergies" = NULL, "MealSplits" = NULL, "FitnessLevel" = 'beginner',
    "LoginAttemptCount" = 0, "LockoutUntil" = NULL, "LastLoginAt" = NULL, "PasswordChangedAt" = NULL,
    "PasswordResetToken" = NULL, "PasswordResetExpires" = NULL,
    "DelFlag" = true, "UpdatedAt" = CURRENT_TIMESTAMP
  WHERE "Id" = $1`;

export function requireUserId(userId: number): void {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error("A valid user id is required to delete an account.");
}

/**
 * Deletes everything stored about a person and empties their account row. Rows of other people stay as they are,
 * except that a link to a deleted meal or recipe becomes NULL. Run it in a transaction. Running it again is harmless.
 */
export async function eraseUserData(manager: EntityManager, userId: number): Promise<void> {
  requireUserId(userId);
  const run = (sql: string) => manager.query(sql, [userId]);

  // Nobody changes these rows meanwhile. Someone who saves a link to one in the same instant may keep a link to a
  // deleted row. That is harmless: diary rows hold copies of the name and the numbers.
  for (const table of SHAREABLE_TABLES) {
    await run(`SELECT "Id" FROM "${table}" WHERE "UserId" = $1 ORDER BY "Id" FOR UPDATE`);
  }

  await eraseAdvice(manager, userId);
  for (const table of OWN_TABLES) await run(`DELETE FROM "${table}" WHERE "UserId" = $1`);
  for (const table of UNUSED_TABLES) {
    const [{ found }] = await manager.query(`SELECT to_regclass('"${table}"') AS "found"`);
    if (found) await run(`DELETE FROM "${table}" WHERE "UserId" = $1`);
  }

  const meals = `(SELECT "Id" FROM "Meal" WHERE "UserId" = $1)`;
  await run(`UPDATE "LogFood" SET "MealId" = NULL WHERE "MealId" IN ${meals}`);
  await run(`DELETE FROM "MealFood" WHERE "MealId" IN ${meals}`);
  await run(`DELETE FROM "Meal" WHERE "UserId" = $1`);

  const recipes = `(SELECT "Id" FROM "Recipe" WHERE "UserId" = $1)`;
  await run(`UPDATE "LogFood" SET "RecipeId" = NULL WHERE "RecipeId" IN ${recipes}`);
  await run(`DELETE FROM "RecipeIngredient" WHERE "RecipeId" IN ${recipes}`);
  await run(`DELETE FROM "RecipeStep" WHERE "RecipeId" IN ${recipes}`);
  await run(`DELETE FROM "Recipe" WHERE "UserId" = $1`);

  // "FoodLabel" and the embedding go with the food. A kept scanned food keeps its label: that is what hides it from
  // the search of everyone but its owner, who no longer exists.
  await run(`DELETE FROM "Food" AS f WHERE f."UserId" = $1 AND ${FOOD_IS_UNUSED}`);
  await run(`UPDATE "Food" SET "UserId" = NULL WHERE "UserId" = $1`);
  await run(`
    DELETE FROM "Exercise" AS e WHERE e."UserId" = $1
      AND NOT EXISTS (SELECT 1 FROM "ExerciseLog" l WHERE l."ExerciseId" = e."Id")`);
  await run(`UPDATE "Exercise" SET "UserId" = NULL WHERE "UserId" = $1`);

  await run(EMPTY_ACCOUNT);
}
