import { type DataSource, getMetadataArgsStorage } from "typeorm";
import { FoodLabelEntity } from "./entities/food-label.entity";
import { FoodLabelSchemaService } from "./food-label-schema.service";

/** Runs the work as one transaction and leaves out the statement that makes servers take turns. */
const dataSource = (query: jest.Mock) => ({
  query,
  transaction: (work: (manager: unknown) => unknown) =>
    work({ query: async (sql: string) => (sql.includes("pg_advisory_xact_lock") ? [] : query(sql)) }),
}) as unknown as DataSource;
const service = (query: jest.Mock) => new FoodLabelSchemaService(dataSource(query));

const ADD_KIND = 'ALTER TABLE "FoodLabel" ADD COLUMN IF NOT EXISTS "Kind" jsonb';

/** A database with or without the column. As in Postgres, changing a table needs its owner. */
function database({ hasKind = false, owner = true } = {}) {
  const changes: string[] = [];
  const query = jest.fn(async (sql: string) => {
    if (sql.includes("information_schema.columns")) return hasKind ? [{ found: 1 }] : [];
    if (sql.startsWith("ALTER")) {
      if (!owner) throw new Error("must be owner of table FoodLabel");
      hasKind = true;
    }
    changes.push(sql);
    return [];
  });
  return { start: () => service(query).onApplicationBootstrap(), changes, query };
}

describe("FoodLabelSchemaService", () => {
  it("creates both tables and the barcode index with statements that can run again", async () => {
    const { start, changes: statements } = database({ hasKind: true });
    await start();

    expect(statements).toHaveLength(3);
    expect(statements.every((sql) => sql.includes("IF NOT EXISTS"))).toBe(true);
    expect(statements[0]).toContain('REFERENCES "Food"("Id") ON DELETE CASCADE');
    expect(statements[1]).toContain('ON "FoodLabel" ("Barcode")');
    expect(statements[2]).toContain('CREATE TABLE IF NOT EXISTS "FoodLabelRead"');
  });

  it("fails start-up when a table cannot be created", async () => {
    const query = jest.fn().mockRejectedValue(new Error("permission denied"));
    await expect(service(query).onApplicationBootstrap()).rejects.toThrow("permission denied");
  });

  it("adds the kind to an older table once", async () => {
    const { start, changes } = database();
    await start();
    expect(changes).toHaveLength(4);
    expect(changes[3]).toBe(ADD_KIND);
    await start();
    expect(changes.filter((sql) => sql.startsWith("ALTER"))).toEqual([ADD_KIND]);
  });

  it("looks for the kind in the label table of its own schema", async () => {
    const { start, query } = database();
    await start();
    const look = query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes("information_schema.columns"));
    expect(look).toContain("table_schema = current_schema()");
    expect(look).toContain("table_name = 'FoodLabel' AND column_name = 'Kind'");
  });

  it("does not change the table when the kind is there", async () => {
    const { start, changes } = database({ hasKind: true, owner: false });
    await expect(start()).resolves.toBeUndefined();
    expect(changes.filter((sql) => sql.startsWith("ALTER"))).toEqual([]);
  });

  it("stops start-up when the kind cannot be added", async () => {
    await expect(database({ owner: false }).start()).rejects.toThrow("must be owner");
  });

  it("makes the kind as the entity says", () => {
    const column = getMetadataArgsStorage().columns
      .find(({ target, options }) => target === FoodLabelEntity && options.name === "Kind");
    expect(column?.options).toEqual({ type: "jsonb", name: "Kind", nullable: true });
  });
});
