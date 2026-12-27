import type { DataSource } from "typeorm";
import { createSchema } from "./create-schema";

const STATEMENTS = [`CREATE TABLE IF NOT EXISTS "A" ("Id" int)`, `CREATE INDEX IF NOT EXISTS "B" ON "A" ("Id")`];

/** Postgres checks IF NOT EXISTS first and creates later, so two sessions can both try and one fails. */
function database() {
  const existing = new Set<string>();
  let free: Promise<void> = Promise.resolve();
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  const connect = () => {
    const transaction = async (work: (manager: unknown) => Promise<void>) => {
      const created: string[] = [];
      let release = () => {};
      const query = async (sql: string) => {
        if (sql.includes("pg_advisory_xact_lock")) {
          const before = free;
          free = new Promise((resolve) => (release = resolve));
          await before;
          return;
        }
        const name = /IF NOT EXISTS "(\w+)"/.exec(sql)![1];
        if (existing.has(name)) return;
        await pause();
        if (existing.has(name)) throw new Error("duplicate key value violates unique constraint");
        existing.add(name);
        created.push(name);
        if (failOn === name) throw new Error("permission denied");
      };
      try {
        await work({ query });
      } catch (error) {
        created.forEach((name) => existing.delete(name));
        throw error;
      } finally {
        release();
      }
    };
    return { transaction } as unknown as DataSource;
  };
  let failOn = "";
  return { existing, connect, failOn: (name: string) => { failOn = name; } };
}

describe("createSchema", () => {
  it("lets two servers start together, and one start again", async () => {
    const db = database();
    await Promise.all([createSchema(db.connect(), STATEMENTS), createSchema(db.connect(), STATEMENTS)]);
    await createSchema(db.connect(), STATEMENTS);
    expect([...db.existing]).toEqual(["A", "B"]);
  });

  it("reports a failure, keeps nothing half made and lets the next start try again", async () => {
    const db = database();
    db.failOn("B");
    await expect(createSchema(db.connect(), STATEMENTS)).rejects.toThrow("permission denied");
    expect(db.existing.size).toBe(0);
    db.failOn("");
    await createSchema(db.connect(), STATEMENTS);
    expect(db.existing.size).toBe(2);
  });
});
