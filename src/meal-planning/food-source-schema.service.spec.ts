import { DataSource } from "typeorm";
import { FoodNutritionEntity } from "./entities/food-nutrition.entity";
import { FoodSourceSchemaService } from "./food-source-schema.service";

const TEXTS = ["NameVi", "NameJa", "SearchNames", "SourceCode"];
const COLUMNS = [...TEXTS, "IsIngredient"];

/** As in Postgres, changing a table needs its owner even when there is nothing left to change. */
function build({ columns = [] as string[], index = false, owner = true } = {}) {
  const existing = new Set(columns);
  const changes: string[] = [];
  const query = jest.fn(async (sql: string) => {
    if (sql.includes("information_schema.columns")) return [{ columns: existing.size, index }];
    if (sql.includes("pg_advisory_xact_lock")) return [];
    if (!owner) throw new Error("must be owner of table Food");
    changes.push(sql);
    for (const [, name] of sql.matchAll(/ADD COLUMN IF NOT EXISTS "(\w+)"/g)) existing.add(name);
    if (sql.startsWith('CREATE UNIQUE INDEX IF NOT EXISTS "Food_SourceCode_key"')) index = true;
    return [];
  });
  const dataSource = { query, transaction: (work: (manager: unknown) => Promise<void>) => work({ query }) };
  return { start: () => new FoodSourceSchemaService(dataSource as never).onApplicationBootstrap(), existing, changes };
}

describe("FoodSourceSchemaService", () => {
  it("adds the columns and the index to an older database, once", async () => {
    const { start, existing, changes } = build();
    await start();
    expect([...existing]).toEqual(COLUMNS);
    const { length } = changes;
    await start();
    expect(changes).toHaveLength(length);
  });

  it("adds the index when only that is missing", async () => {
    const { start, changes } = build({ columns: COLUMNS });
    await start();
    expect(changes.at(-1)).toContain('ON "Food" ("SourceCode")');
  });

  it("adds the kind of a food to a database that has the rest, as ready to eat", async () => {
    const { start, existing, changes } = build({ columns: TEXTS, index: true });
    await start();
    expect([...existing]).toEqual(COLUMNS);
    expect(changes[0]).toContain('"IsIngredient" boolean NOT NULL DEFAULT false');
  });

  it("starts for a database user who does not own the table when nothing is missing", async () => {
    await expect(build({ columns: COLUMNS, index: true, owner: false }).start()).resolves.toBeUndefined();
  });

  it("stops start-up when a column is missing and cannot be added", async () => {
    await expect(build({ owner: false }).start()).rejects.toThrow("must be owner");
  });

  it("makes what the entity says, so that synchronize has nothing to undo", async () => {
    const source = new DataSource({ type: "postgres", entities: [FoodNutritionEntity] });
    await (source as any).buildMetadatas();
    const { columns, indices } = source.getMetadata(FoodNutritionEntity);
    expect(columns.filter((c) => COLUMNS.includes(c.databaseName)).map((c) => [c.databaseName, c.type, c.isNullable]))
      .toEqual([...TEXTS.map((name) => [name, "text", true]), ["IsIngredient", "boolean", false]]);
    expect(columns.find((c) => c.databaseName === "IsIngredient")!.default).toBe(false);
    expect(indices.map((i) => [i.name, i.isUnique, i.columns.map((c) => c.databaseName)]))
      .toEqual([["Food_SourceCode_key", true, ["SourceCode"]]]);
  });
});
