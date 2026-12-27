import { requireViewerId, visibleFoodSql } from "./visibility";

describe("visibleFoodSql", () => {
  it("hides other people's scans", () => expect(visibleFoodSql("f", "$5")).toBe(
    `(f."UserId" = $5 OR NOT EXISTS (SELECT 1 FROM "FoodLabel" fl WHERE fl."FoodId" = f."Id"))`));
});

describe("requireViewerId", () => {
  it("returns a user id", () => expect(requireViewerId(7)).toBe(7));

  it.each([undefined, null, NaN, 0, -1, 1.5, "7", Infinity])("throws for %p", (userId) =>
    expect(() => requireViewerId(userId as number)).toThrow("A user id is required"));
});
