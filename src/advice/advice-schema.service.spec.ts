import type { DataSource } from "typeorm";
import { AdviceSchemaService } from "./advice-schema.service";

/** Runs the work as one transaction and leaves out the statement that makes servers take turns. */
const dataSource = (query: jest.Mock) => ({
  transaction: (work: (manager: unknown) => unknown) =>
    work({ query: async (sql: string) => (sql.includes("pg_advisory_xact_lock") ? [] : query(sql)) }),
}) as unknown as DataSource;
const service = (query: jest.Mock) => new AdviceSchemaService(dataSource(query));

describe("AdviceSchemaService", () => {
  it("creates the tables and indexes, and can run again", async () => {
    const existing = new Set<string>();
    // Like Postgres: creating something that exists fails unless the statement says IF NOT EXISTS.
    const query = jest.fn(async (sql: string) => {
      const [, guard, name] = /^CREATE (?:TABLE|(?:UNIQUE )?INDEX) (IF NOT EXISTS )?"(\w+)"/.exec(sql)!;
      if (existing.has(name) && !guard) throw new Error(`"${name}" already exists`);
      existing.add(name);
      return [];
    });

    await service(query).onApplicationBootstrap();
    await service(query).onApplicationBootstrap();

    expect([...existing]).toEqual(["Advice", "IDX_Advice_User_Date", "UQ_Advice_Fixed", "AdviceAiCall", "AdviceConsent"]);
  });

  it("fails start-up when a table cannot be created", async () => {
    const query = jest.fn().mockRejectedValue(new Error("permission denied"));
    await expect(service(query).onApplicationBootstrap()).rejects.toThrow("permission denied");
  });
});
