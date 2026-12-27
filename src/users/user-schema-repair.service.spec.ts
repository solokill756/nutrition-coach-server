import { Logger } from "@nestjs/common";
import { UserSchemaRepairService } from "./user-schema-repair.service";

function build(failing?: string, env: Record<string, string> = {}) {
  const query = jest.fn(async (sql: string) => {
    if (failing && sql.includes(`"${failing}"`)) throw new Error("must be owner of table");
  });
  const service = new UserSchemaRepairService({ query } as never, { get: (key: string) => env[key] } as never);
  return { service, query };
}

describe("UserSchemaRepairService", () => {
  let warned: jest.SpyInstance;
  beforeEach(() => { warned = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined); });
  afterEach(() => warned.mockRestore());

  it("adds both columns with statements that can run again", async () => {
    const { service, query } = build();
    await service.onApplicationBootstrap();
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      expect.stringContaining('ALTER TABLE "AppUser" ADD COLUMN IF NOT EXISTS "MealSplits"'),
      expect.stringContaining('ALTER TABLE "UserGoal" ADD COLUMN IF NOT EXISTS "CustomCalories"'),
    ]);
  });

  it("fails start-up without the UserGoal column, because every goal read needs it", async () => {
    await expect(build("UserGoal").service.onApplicationBootstrap()).rejects.toThrow("must be owner");
  });

  it("still adds the UserGoal column when AppUser cannot be changed", async () => {
    const { service, query } = build("AppUser");
    await service.onApplicationBootstrap();
    expect(query).toHaveBeenCalledTimes(2);
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it("does nothing when it is switched off", async () => {
    const { service, query } = build(undefined, { USER_AUTO_SCHEMA: "false" });
    await service.onApplicationBootstrap();
    expect(query).not.toHaveBeenCalled();
  });
});
