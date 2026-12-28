import { UserSchemaRepairService } from "./user-schema-repair.service";

/** A database user who may or may not own the tables. As in Postgres, ALTER needs the owner even for a no-op. */
function build({ columns = [] as string[], owner = true, env = {} as Record<string, string> } = {}) {
  const existing = new Set(columns);
  const altered: string[] = [];
  const query = jest.fn(async (sql: string, parameters?: unknown[]) => {
    if (sql.includes("information_schema.columns")) return existing.has(parameters!.join(".")) ? [{ found: 1 }] : [];
    const [, table, column] = /^ALTER TABLE "(\w+)" ADD COLUMN IF NOT EXISTS "(\w+)"/.exec(sql)!;
    if (!owner) throw new Error(`must be owner of table ${table}`);
    existing.add(`${table}.${column}`);
    altered.push(`${table}.${column}`);
    return [];
  });
  const service = new UserSchemaRepairService({ query } as never, { get: (key: string) => env[key] } as never);
  return { start: () => service.onApplicationBootstrap(), query, altered };
}

const BOTH = ["AppUser.MealSplits", "UserGoal.CustomCalories"];

describe("UserSchemaRepairService", () => {
  it("adds both columns once", async () => {
    const { start, altered } = build();
    await start();
    await start();
    expect(altered).toEqual(BOTH);
  });

  it.each(BOTH)("stops start-up when %s is missing and cannot be added", async (missing) => {
    const { start } = build({ columns: BOTH.filter((name) => name !== missing), owner: false });
    await expect(start()).rejects.toThrow("must be owner");
  });

  it("starts for a database user who is not the owner when both columns exist", async () => {
    await expect(build({ columns: BOTH, owner: false }).start()).resolves.toBeUndefined();
  });

  it("does nothing when it is switched off", async () => {
    const { start, query } = build({ env: { USER_AUTO_SCHEMA: "false" } });
    await start();
    expect(query).not.toHaveBeenCalled();
  });
});
