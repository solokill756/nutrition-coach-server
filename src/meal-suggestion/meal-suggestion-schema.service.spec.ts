import type { DataSource } from "typeorm";
import { MealSuggestionSchemaService } from "./meal-suggestion-schema.service";

/** Runs the work as one transaction and leaves out the statement that makes servers take turns. */
const dataSource = (query: jest.Mock) => ({
  transaction: (work: (manager: unknown) => unknown) =>
    work({ query: async (sql: string) => (sql.includes("pg_advisory_xact_lock") ? [] : query(sql)) }),
}) as unknown as DataSource;
const service = (query: jest.Mock) => new MealSuggestionSchemaService(dataSource(query));

describe("MealSuggestionSchemaService", () => {
  it("creates the table and its index, and can run again", async () => {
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

    expect([...existing]).toEqual(["MealSuggestion", "UQ_MealSuggestion_User_Date_Meal"]);
  });

  it("fails start-up when the table cannot be created", async () => {
    const query = jest.fn().mockRejectedValue(new Error("permission denied"));
    await expect(service(query).onApplicationBootstrap()).rejects.toThrow("permission denied");
  });
});
