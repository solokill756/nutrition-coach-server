import { NotFoundException } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { LOCKED_ACTIVE_USER } from "../advice/active-user-sql";
import type { LogFoodService } from "../nutrition/log-food.service";
import { MealSuggestionStoreService, type NewSuggestion, type StoredSuggestion } from "./meal-suggestion-store.service";

const NEW: NewSuggestion = {
  options: [{
    key: "SHOP:rice-150x1", items: [{ code: "SHOP:rice-150", servings: 1 }],
    totals: { calories: 234, proteinG: 3.8, saltG: 0, saturatedFatG: null },
  }],
  facts: [{ id: "R1", kind: "balanced", mealKeys: ["SHOP:rice-150x1"], foodName: null, style: null }],
  selectedKey: "SHOP:rice-150x1", selectedByUser: false, profileKey: "profile",
};
const STORED: StoredSuggestion = {
  ...NEW, id: 5, dateKey: "2026-12-30", meal: "lunch", aiReason: null, eatenKey: null, eatenLogIds: [],
};
const ROW = {
  Id: "5", DateKey: "2026-12-30", Meal: "lunch", Options: NEW.options, Facts: NEW.facts,
  SelectedKey: NEW.selectedKey, SelectedByUser: false, AiReason: null, EatenKey: null, EatenLogIds: null,
  ProfileKey: "profile",
};

/** Answers the statements in turn with the given results, and every later one with the last. */
function build(...results: unknown[]) {
  const query = jest.fn().mockResolvedValue(results[results.length - 1]);
  results.slice(0, -1).forEach((result) => query.mockResolvedValueOnce(result));
  return { store: new MealSuggestionStoreService({ query } as unknown as DataSource, {} as LogFoodService), query };
}

/** One statement on one line, with the value of each parameter in its place. */
function statement(query: jest.Mock, index = 0): string {
  const [sql, parameters] = query.mock.calls[index] as [string, unknown[]];
  return sql.replace(/\s+/g, " ").trim().replace(/\$(\d+)/g, (_code, position) => `<${parameters[Number(position) - 1]}>`);
}

describe("MealSuggestionStoreService", () => {
  it("reads plain ids and day keys", async () => {
    const { store, query } = build([ROW]);
    await expect(store.recent(7, "2026-12-01")).resolves.toEqual([STORED]);
    expect(statement(query)).toContain(`"DateKey"::text`);
    expect(statement(query)).toContain(`WHERE "UserId" = <7> AND "DateKey" >= <2026-12-01>::date`);
    expect(statement(query)).toMatch(/ORDER BY "MealSuggestion"\."DateKey" DESC, "Id" DESC$/);
  });

  it("finds one suggestion of that person only", async () => {
    const { store, query } = build([{ ...ROW, EatenKey: "key", EatenLogIds: [11, 12] }], []);
    await expect(store.find(7, 5)).resolves.toEqual({ ...STORED, eatenKey: "key", eatenLogIds: [11, 12] });
    await expect(store.find(8, 5)).resolves.toBeNull();
    expect(statement(query, 1)).toContain(`WHERE "UserId" = <8> AND "Id" = <5>`);
  });

  it("adds one row for a person, day and meal, only for an active account", async () => {
    const { store, query } = build([], [ROW]);
    await expect(store.insert(7, "2026-12-30", "lunch", NEW)).resolves.toEqual(STORED);
    expect(statement(query)).toContain(
      `SELECT "Id", <2026-12-30>::date, <lunch>::text, <${JSON.stringify(NEW.options)}>::jsonb, `
      + `<${JSON.stringify(NEW.facts)}>::jsonb, <SHOP:rice-150x1>::text, <false>::boolean, <profile>::text `
      + `${LOCKED_ACTIVE_USER.replace("$1", "<7>")} ON CONFLICT ("UserId", "DateKey", "Meal") DO NOTHING`,
    );
  });

  it("gives the row of the other phone when both came at once", async () => {
    const other = { ...ROW, SelectedKey: "other", ProfileKey: "other profile" };
    const { store, query } = build([], [other]);
    await expect(store.insert(7, "2026-12-30", "lunch", NEW))
      .resolves.toEqual({ ...STORED, selectedKey: "other", profileKey: "other profile" });
    expect(statement(query, 1)).toContain(`WHERE "UserId" = <7> AND "DateKey" = <2026-12-30>::date AND "Meal" = <lunch>`);
  });

  it("answers 404 when the account is gone", async () => {
    const { store } = build([], []);
    const inserted = store.insert(7, "2026-12-30", "lunch", NEW);
    await expect(inserted).rejects.toBeInstanceOf(NotFoundException);
    await expect(inserted).rejects.toMatchObject({ response: { errorKey: "auth.errors.userNotFound" } });
  });

  it("drops the sentence of the AI and rewrites facts and profile key with every recompute", async () => {
    const { store, query } = build([[], 1]);
    await expect(store.replace(7, STORED, { ...NEW, selectedKey: "new", selectedByUser: true, profileKey: "new profile" }))
      .resolves.toBe(true);
    expect(statement(query)).toContain(
      `UPDATE "MealSuggestion" SET "Options" = <${JSON.stringify(NEW.options)}>::jsonb, `
      + `"Facts" = <${JSON.stringify(NEW.facts)}>::jsonb, "SelectedKey" = <new>, "SelectedByUser" = <true>, `
      + `"ProfileKey" = <new profile>, "AiReason" = NULL WHERE "UserId" = <7> AND "Id" = <5> AND `,
    );
  });

  it("replaces only a row that is still as it was read", async () => {
    const { store, query } = build([[], 0]);
    await expect(store.replace(7, STORED, NEW)).resolves.toBe(false);
    await store.replace(7, { ...STORED, selectedByUser: true, eatenKey: "eaten", eatenLogIds: [11, 12] }, NEW);

    const conditions = (index: number) => statement(query, index).split(`AND "Id" = <5> AND `)[1];
    const unchanged = `"Options" = <${JSON.stringify(STORED.options)}>::jsonb AND "ProfileKey" = <profile> `
      + `AND "SelectedKey" = <SHOP:rice-150x1>`;
    expect(conditions(0)).toBe(`${unchanged} AND "SelectedByUser" = <false> AND "EatenKey" IS NOT DISTINCT FROM <null>::text `
      + `AND COALESCE("EatenLogIds", '[]'::jsonb) = <[]>::jsonb`);
    expect(conditions(1)).toBe(`${unchanged} AND "SelectedByUser" = <true> AND "EatenKey" IS NOT DISTINCT FROM <eaten>::text `
      + `AND COALESCE("EatenLogIds", '[]'::jsonb) = <[11,12]>::jsonb`);
  });

  it("chooses only a meal of that suggestion and that person", async () => {
    const { store, query } = build([[], 0], [[{ Id: "5" }], 1]);
    await expect(store.select(8, 5, "key")).resolves.toBe(false);
    await expect(store.select(7, 5, "key")).resolves.toBe(true);
    expect(statement(query, 1)).toBe(
      `UPDATE "MealSuggestion" SET "SelectedKey" = <key>::text, "SelectedByUser" = true `
      + `WHERE "UserId" = <7> AND "Id" = <5> AND "Options" @> jsonb_build_array(jsonb_build_object('key', <key>::text))`,
    );
  });

  it("knows the foods with measured figures", async () => {
    const { store, query } = build([{ Id: "101" }]);
    await expect(store.measuredFoodIds([101, 102])).resolves.toEqual(new Set([101]));
    expect(statement(query)).toContain(`WHERE "Id" = ANY(<101,102>)`);
    expect(statement(query)).toContain(`("SourceCode" LIKE 'SHOP:%' OR "SourceCode" LIKE 'MEXT:%')`);

    query.mockClear();
    await expect(store.measuredFoodIds([])).resolves.toEqual(new Set());
    expect(query).not.toHaveBeenCalled();
  });
});
