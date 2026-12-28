import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import {
  generalSaltLimitG,
  HYPERTENSION_SALT_LIMIT_G,
  saltGToSodiumMg,
  SATURATED_FAT_MAX_ENERGY_SHARE,
} from "./japan-limits";

const CHANGE_NAME = "japan-limits-2025";

// The defaults being replaced. Any other value was set by an admin or calculated, so it stays.
const OLD_GENERAL_SODIUM_MG = 2300;
const OLD_HYPERTENSION_SODIUM_MG = 1500;

const HYPERTENSION_SODIUM_MG = saltGToSodiumMg(HYPERTENSION_SALT_LIMIT_G);
const MALE_SODIUM_MG = saltGToSodiumMg(generalSaltLimitG("male"));
const OTHER_SODIUM_MG = saltGToSodiumMg(generalSaltLimitG(null));

/** The one-time data changes, in the order they must run: step 3 reads the rule changed by step 1. */
export const JAPAN_LIMITS_UPDATES: readonly string[] = [
  `UPDATE "ConditionNutrientRule"
    SET "MaxAmount" = ${HYPERTENSION_SODIUM_MG}, "UpdatedAt" = now()
    WHERE LOWER(TRIM("ConditionKey")) = 'hypertension' AND LOWER(TRIM("Nutrient")) = 'sodium'
      AND "Unit" = 'mg' AND "MaxAmount" = ${OLD_HYPERTENSION_SODIUM_MG}`,
  // Anyone with a declared condition keeps 2300: the general limit for men is above the condition limits.
  `UPDATE "UserNutritionalThreshold" t
    SET "MaxAmount" = CASE WHEN LOWER(TRIM(u."Sex")) = 'male' THEN ${MALE_SODIUM_MG} ELSE ${OTHER_SODIUM_MG} END,
      "UpdatedAt" = now()
    FROM "AppUser" u
    WHERE u."Id" = t."UserId" AND t."Origin" = 'system' AND t."IsCustomized" = false
      AND t."Nutrient" = 'sodium' AND t."Unit" = 'mg' AND t."MaxAmount" = ${OLD_GENERAL_SODIUM_MG}
      AND NOT EXISTS (SELECT 1 FROM "UserHealthCondition" c WHERE c."UserId" = t."UserId" AND c."IsActive")`,
  // Users with no active sodium rule for their conditions are left as they are.
  `UPDATE "UserNutritionalThreshold" t
    SET "MaxAmount" = s."MaxAmount", "UpdatedAt" = now()
    FROM (
      SELECT c."UserId",
        MIN(CASE LOWER(TRIM(r."Unit")) WHEN 'mg' THEN r."MaxAmount" WHEN 'g' THEN r."MaxAmount" * 1000 END) AS "MaxAmount"
      FROM "UserHealthCondition" c
      JOIN "ConditionNutrientRule" r ON LOWER(TRIM(r."ConditionKey")) = LOWER(TRIM(c."ConditionName"))
      WHERE c."IsActive" AND r."IsActive" AND LOWER(TRIM(r."Nutrient")) = 'sodium'
      GROUP BY c."UserId"
    ) s
    WHERE s."UserId" = t."UserId" AND s."MaxAmount" IS NOT NULL
      AND t."Origin" = 'admin_rule' AND t."IsCustomized" = false
      AND t."Nutrient" = 'sodium' AND t."Unit" = 'mg' AND t."MaxAmount" = ${OLD_HYPERTENSION_SODIUM_MG}`,
  // The goal in use is the newest active one that has a calorie target.
  `UPDATE "UserNutritionalThreshold" t
    SET "MaxAmount" = ROUND((g."TargetCalories" * ${SATURATED_FAT_MAX_ENERGY_SHARE} / 9)::numeric, 1),
      "UpdatedAt" = now()
    FROM (
      SELECT DISTINCT ON ("UserId") "UserId", "TargetCalories"
      FROM "UserGoal"
      WHERE "IsActive" AND "TargetCalories" > 0
      ORDER BY "UserId", "StartDate" DESC, "Id" DESC
    ) g
    WHERE g."UserId" = t."UserId" AND t."Origin" = 'system' AND t."IsCustomized" = false
      AND t."Nutrient" = 'saturatedFat' AND t."Unit" = 'g'`,
];

/**
 * Moves stored limits to Japan's values once (production has no migrations).
 * Errors are not caught: start-up fails and the transaction rolls back, so the next start retries.
 */
@Injectable()
export class JapanLimitsUpdateService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // Two processes creating the same table at once can fail, so take turns.
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext('DataChange'))`);
      await manager.query(
        `CREATE TABLE IF NOT EXISTS "DataChange" ("Name" text PRIMARY KEY, "AppliedAt" timestamptz NOT NULL DEFAULT now())`,
      );
      const inserted: unknown[] = await manager.query(
        `INSERT INTO "DataChange" ("Name") VALUES ($1) ON CONFLICT DO NOTHING RETURNING "Name"`,
        [CHANGE_NAME],
      );
      if (inserted.length === 0) return;
      for (const statement of JAPAN_LIMITS_UPDATES) {
        await manager.query(statement);
      }
    });
  }
}
