import type { DataSource } from "typeorm";
import { LogFoodCopySchemaService } from "./log-food-copy-schema.service";

describe("LogFoodCopySchemaService", () => {
  it("creates the request table with a statement that can run again", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await new LogFoodCopySchemaService({ query } as unknown as DataSource).onApplicationBootstrap();

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('CREATE TABLE IF NOT EXISTS "LogFoodCopy"');
    expect(query.mock.calls[0][0]).toContain('PRIMARY KEY ("UserId", "RequestId")');
  });
});
