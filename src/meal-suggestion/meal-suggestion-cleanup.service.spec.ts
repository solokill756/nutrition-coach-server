import { Logger } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { MealSuggestionCleanupService } from "./meal-suggestion-cleanup.service";

const service = (query: jest.Mock) => new MealSuggestionCleanupService({ query } as unknown as DataSource);

describe("MealSuggestionCleanupService", () => {
  afterEach(() => jest.restoreAllMocks());

  it("deletes suggestions older than 30 days", async () => {
    const query = jest.fn().mockResolvedValue([[], 2]);
    await service(query).deleteOld();
    expect(query.mock.calls).toEqual([[`DELETE FROM "MealSuggestion" WHERE "DateKey" < current_date - 30`]]);
  });

  it("does not stop the server when the clean-up fails, and logs no content", async () => {
    const logged = (["log", "warn", "error", "debug", "verbose"] as const)
      .map((level) => jest.spyOn(Logger.prototype, level).mockImplementation(() => {}));
    const query = jest.fn().mockRejectedValue(new Error("user 7 ate SHOP:rice-150"));

    await expect(service(query).deleteOld()).resolves.toBeUndefined();

    expect(logged.flatMap((spy) => spy.mock.calls)).toEqual([["[MEAL-SUGGESTION] reason=cleanup_failed"]]);
  });
});
