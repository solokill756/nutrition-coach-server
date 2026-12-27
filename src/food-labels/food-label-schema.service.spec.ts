import type { DataSource } from "typeorm";
import { FoodLabelSchemaService } from "./food-label-schema.service";

/** Runs the work as one transaction and leaves out the statement that makes servers take turns. */
const dataSource = (query: jest.Mock) => ({
  transaction: (work: (manager: unknown) => unknown) =>
    work({ query: async (sql: string) => (sql.includes("pg_advisory_xact_lock") ? [] : query(sql)) }),
}) as unknown as DataSource;
const service = (query: jest.Mock) => new FoodLabelSchemaService(dataSource(query));

describe("FoodLabelSchemaService", () => {
  it("creates both tables and the barcode index with statements that can run again", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await service(query).onApplicationBootstrap();

    const statements = query.mock.calls.map(([sql]) => sql as string);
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
});
