import { getMetadataArgsStorage } from "typeorm";
import { LogFoodEntity } from "./entities/log-food.entity";
import { LogFoodIncompleteSchemaService } from "./log-food-incomplete-schema.service";

/** As in Postgres, changing a table needs its owner even when there is nothing left to change. */
function build({ present = false, owner = true } = {}) {
  const changes: string[] = [];
  const query = jest.fn(async (sql: string) => {
    if (sql.includes("information_schema.columns")) return present ? [{ found: 1 }] : [];
    if (sql.includes("pg_advisory_xact_lock")) return [];
    if (!owner) throw new Error("must be owner of table LogFood");
    changes.push(sql);
    present = true;
    return [];
  });
  const dataSource = { query, transaction: (work: (manager: unknown) => Promise<void>) => work({ query }) };
  return { start: () => new LogFoodIncompleteSchemaService(dataSource as never).onApplicationBootstrap(), changes };
}

describe("LogFoodIncompleteSchemaService", () => {
  it("adds the column to an older database, once", async () => {
    const { start, changes } = build();
    await start();
    await start();
    expect(changes).toEqual(['ALTER TABLE "LogFood" ADD COLUMN IF NOT EXISTS "IncompleteNutrients" text[]']);
  });

  it("starts for a database user who does not own the table when the column is there", async () => {
    await expect(build({ present: true, owner: false }).start()).resolves.toBeUndefined();
  });

  it("stops start-up when the column is missing and cannot be added", async () => {
    await expect(build({ owner: false }).start()).rejects.toThrow("must be owner");
  });

  it("makes what the entity says, so that synchronize has nothing to undo", () => {
    const column = getMetadataArgsStorage().columns.find(({ target, options }) => target === LogFoodEntity && options.name === "IncompleteNutrients");
    expect(column?.options).toEqual({ type: "text", array: true, name: "IncompleteNutrients", nullable: true });
  });
});
