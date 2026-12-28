import type { EntityManager } from "typeorm";

/** The foods this command hid, so that they and no others can be shown again. */
const TABLE = `CREATE TABLE IF NOT EXISTS "HiddenUsdaFood" (
  "FoodId" bigint PRIMARY KEY REFERENCES "Food"("Id") ON DELETE CASCADE,
  "HiddenAt" timestamptz NOT NULL DEFAULT now()
)`;

const SHOWN_USDA_FOODS = `FROM "Food" f WHERE f."FdcId" IS NOT NULL AND f."DelFlag" = false`;

/**
 * Takes the foods imported from USDA out of every search by setting their "DelFlag". Diary entries and saved meals
 * keep them. Without `apply` it only counts. Call it inside a transaction.
 */
export async function hideUsdaFoods(manager: EntityManager, apply: boolean) {
  const [counts] = await manager.query(`SELECT count(*)::int AS "foods",
    COALESCE(sum(CASE WHEN EXISTS (SELECT 1 FROM "LogFood" l WHERE l."FoodId" = f."Id") THEN 1 ELSE 0 END), 0)::int AS "inDiary",
    COALESCE(sum(CASE WHEN EXISTS (SELECT 1 FROM "MealFood" m WHERE m."FoodId" = f."Id") THEN 1 ELSE 0 END), 0)::int AS "inMeals"
    ${SHOWN_USDA_FOODS}`);
  if (apply) {
    await manager.query(TABLE);
    await manager.query(`INSERT INTO "HiddenUsdaFood" ("FoodId") SELECT f."Id" ${SHOWN_USDA_FOODS}
      ON CONFLICT ("FoodId") DO NOTHING`);
    await manager.query(`UPDATE "Food" SET "DelFlag" = true WHERE "Id" IN (SELECT "FoodId" FROM "HiddenUsdaFood")`);
  }
  return counts as { foods: number; inDiary: number; inMeals: number };
}

/** Shows the foods `hideUsdaFoods` hid again. Without `apply` it only counts. */
export async function showUsdaFoods(manager: EntityManager, apply: boolean): Promise<{ foods: number }> {
  // A dry run must not leave a table behind either.
  if (!apply && !(await manager.query(`SELECT to_regclass('"HiddenUsdaFood"') AS "table"`))[0].table) return { foods: 0 };
  if (apply) await manager.query(TABLE);
  const [{ foods }] = await manager.query(`SELECT count(*)::int AS "foods" FROM "HiddenUsdaFood"`);
  if (apply) {
    await manager.query(`UPDATE "Food" SET "DelFlag" = false WHERE "Id" IN (SELECT "FoodId" FROM "HiddenUsdaFood")`);
    await manager.query(`DELETE FROM "HiddenUsdaFood"`);
  }
  return { foods };
}
