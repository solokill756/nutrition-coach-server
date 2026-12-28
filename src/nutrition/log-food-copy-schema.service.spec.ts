import type { DataSource } from "typeorm";
import { LogFoodCopySchemaService } from "./log-food-copy-schema.service";

/** Runs the work as one transaction and leaves out the statement that makes servers take turns. */
const dataSource = (query: jest.Mock) => ({
  transaction: (work: (manager: unknown) => unknown) =>
    work({ query: async (sql: string) => (sql.includes("pg_advisory_xact_lock") ? [] : query(sql)) }),
}) as unknown as DataSource;

describe("LogFoodCopySchemaService", () => {
  it("creates the request table with a statement that can run again", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await new LogFoodCopySchemaService(dataSource(query)).onApplicationBootstrap();

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('CREATE TABLE IF NOT EXISTS "LogFoodCopy"');
    expect(query.mock.calls[0][0]).toContain('PRIMARY KEY ("UserId", "RequestId")');
  });

  it("adds the newer columns to a table that is there, so that its rows count as copies", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await new LogFoodCopySchemaService(dataSource(query)).onApplicationBootstrap();

    const alter = query.mock.calls[1][0];
    expect(alter).toMatch(/^ALTER TABLE "LogFoodCopy"/);
    expect(alter).toContain(`ADD COLUMN IF NOT EXISTS "Kind" text NOT NULL DEFAULT 'copyEntries'`);
    expect(alter).toMatch(/ADD COLUMN IF NOT EXISTS "Content" text$/);
  });
});
