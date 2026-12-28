import type { DataSource } from "typeorm";
import { JapanLimitsUpdateService } from "./japan-limits-update.service";

/** A fake database that remembers which change names are already recorded. */
function fakeDatabase() {
  const applied = new Set<string>();
  const query = jest.fn(async (sql: string, params?: string[]) => {
    if (!sql.includes('INSERT INTO "DataChange"')) return [];
    const name = params![0];
    if (applied.has(name)) return [];
    applied.add(name);
    return [{ Name: name }];
  });
  const transaction = jest.fn(async (work: (manager: { query: typeof query }) => Promise<void>) => work({ query }));
  const service = new JapanLimitsUpdateService({ transaction } as unknown as DataSource);
  const statements = () => query.mock.calls.map(([sql]) => sql.replace(/\s+/g, " ").trim());
  const updates = () => statements().filter((sql) => sql.startsWith("UPDATE"));
  return { service, query, transaction, statements, updates };
}

describe("JapanLimitsUpdateService", () => {
  it("locks, creates the table and records the change before any update, in one transaction", async () => {
    const db = fakeDatabase();
    await db.service.onApplicationBootstrap();

    const statements = db.statements();
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(statements).toHaveLength(7);
    expect(statements[0]).toContain("pg_advisory_xact_lock");
    expect(statements[1]).toContain('CREATE TABLE IF NOT EXISTS "DataChange"');
    expect(statements[2]).toContain("ON CONFLICT DO NOTHING RETURNING");
    expect(db.query.mock.calls[2][1]).toEqual(["japan-limits-2025"]);
    expect(statements.slice(3).every((sql) => sql.startsWith("UPDATE"))).toBe(true);
  });

  it("changes only values that are still the old defaults", async () => {
    const db = fakeDatabase();
    await db.service.onApplicationBootstrap();
    const [rule, system, adminRule, saturatedFat] = db.updates();

    expect(rule).toContain('UPDATE "ConditionNutrientRule"');
    expect(rule).toContain('"MaxAmount" = 2362');
    expect(rule).toContain(`LOWER(TRIM("ConditionKey")) = 'hypertension'`);
    expect(rule).toContain('"MaxAmount" = 1500');

    expect(system).toContain(`LOWER(TRIM(u."Sex")) = 'male' THEN 2953 ELSE 2559`);
    expect(system).toContain(`t."Origin" = 'system'`);
    expect(system).toContain('t."MaxAmount" = 2300');

    expect(adminRule).toContain(`t."Origin" = 'admin_rule'`);
    expect(adminRule).toContain('t."MaxAmount" = 1500');
    expect(adminRule).toContain("MIN(");
    expect(adminRule).toContain('c."IsActive"');
    expect(adminRule).toContain('r."IsActive"');

    expect(saturatedFat).toContain(`t."Nutrient" = 'saturatedFat'`);
    expect(saturatedFat).toContain(`t."Origin" = 'system'`);
    expect(saturatedFat).toContain('"TargetCalories" * 0.07 / 9');
    expect(saturatedFat).toContain('ORDER BY "UserId", "StartDate" DESC, "Id" DESC');
  });

  it("leaves the general sodium limit of anyone with a declared condition", async () => {
    const db = fakeDatabase();
    await db.service.onApplicationBootstrap();
    const [, system, , saturatedFat] = db.updates();

    expect(system).toContain(
      'NOT EXISTS (SELECT 1 FROM "UserHealthCondition" c WHERE c."UserId" = t."UserId" AND c."IsActive")',
    );
    expect(saturatedFat).not.toContain("UserHealthCondition");
  });

  it("never touches customised thresholds", async () => {
    const db = fakeDatabase();
    await db.service.onApplicationBootstrap();
    const thresholdUpdates = db.updates().filter((sql) => sql.startsWith('UPDATE "UserNutritionalThreshold"'));

    expect(thresholdUpdates).toHaveLength(3);
    for (const sql of thresholdUpdates) {
      expect(sql).toContain('t."IsCustomized" = false');
      expect(sql).not.toContain("user_custom");
    }
  });

  it("runs no update the second time", async () => {
    const db = fakeDatabase();
    await db.service.onApplicationBootstrap();
    db.query.mockClear();
    await db.service.onApplicationBootstrap();

    expect(db.statements()).toHaveLength(3);
    expect(db.updates()).toEqual([]);
  });

  it("fails start-up when an update fails", async () => {
    const db = fakeDatabase();
    const answer = db.query.getMockImplementation()!;
    db.query.mockImplementation(async (sql, params) => {
      if (sql.startsWith("UPDATE")) throw new Error("permission denied");
      return answer(sql, params);
    });

    await expect(db.service.onApplicationBootstrap()).rejects.toThrow("permission denied");
  });
});
