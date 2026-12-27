import type { DataSource } from "typeorm";
import { AdviceStoreService, type NewFixedAdvice } from "./advice-store.service";
import type { AdviceContent, StoredAdvice } from "./advice-view";

const CONTENT: AdviceContent = {
  title: "Title", observation: "Observation", action: "Action", figures: [], foods: [], namedFoods: [], coverage: null,
  limitSource: null, sources: [],
};
const NEW: NewFixedAdvice = { topic: "habit", actionKey: "habit_log", content: CONTENT, diaryKey: "diary", profileKey: "profile" };
const OLD: StoredAdvice = {
  id: 5, dateKey: "2026-12-27", language: "vi", origin: "fixed", topic: "salt", actionKey: "salt_broth", content: CONTENT,
  diaryKey: "diary", profileKey: "profile", feedback: "not_for_me", createdAt: new Date("2026-12-27T03:00:00Z"),
};

function build(result: unknown) {
  const query = jest.fn().mockResolvedValue(result);
  const outside = jest.fn().mockResolvedValue(result);
  const transaction = (work: (manager: { query: typeof query }) => Promise<unknown>) => work({ query });
  // `query` has what ran in a transaction, or on its own.
  const single = (...values: unknown[]) => { outside(); return query(...values); };
  return { store: new AdviceStoreService({ query: single, transaction } as unknown as DataSource), query, outside };
}

/** One statement on one line, with the value of each parameter in its place. */
function statement(query: jest.Mock, index = 0): string {
  const [sql, parameters] = query.mock.calls[index] as [string, unknown[]];
  return sql.replace(/\s+/g, " ").trim().replace(/\$(\d+)/g, (_code, position) => `<${parameters[Number(position) - 1]}>`);
}

describe("AdviceStoreService", () => {
  it("reads one person's advice with plain ids and day keys", async () => {
    const { store, query } = build([{
      Id: "5", DateKey: "2026-12-27", Language: "vi", Origin: "fixed", Topic: "salt", ActionKey: "salt_broth", Content: CONTENT,
      DiaryKey: "diary", ProfileKey: "profile", Feedback: "not_for_me", CreatedAt: OLD.createdAt,
    }]);
    await expect(store.recent(7, "2026-11-29")).resolves.toEqual([OLD]);
    expect(statement(query)).toContain(`"DateKey"::text`);
    expect(statement(query)).toContain(`WHERE "UserId" = <7> AND "DateKey" >= <2026-11-29>::date`);
  });

  it("adds one prepared advice per day and language, and only for an active account it locks", async () => {
    const { store, query } = build([{ Id: "12" }]);
    await expect(store.insertFixed(7, "2026-12-27", "ja", NEW)).resolves.toBe(12);
    expect(statement(query)).toContain(
      `SELECT "Id", <2026-12-27>::date, <ja>::text, 'fixed', <habit>::text, <habit_log>::text, <${JSON.stringify(CONTENT)}>::jsonb, `
      + `<diary>::text, <profile>::text FROM "AppUser" WHERE "Id" = <7> AND "DelFlag" = false FOR SHARE `
      + `ON CONFLICT ("UserId", "DateKey", "Language") WHERE "Origin" = 'fixed' DO NOTHING`,
    );
  });

  it("answers null when nothing was added", async () => {
    await expect(build([]).store.insertFixed(7, "2026-12-27", "ja", NEW)).resolves.toBeNull();
  });

  it("adds AI advice only for an active account whose consent still stands, and locks both", async () => {
    const { store, query } = build([]);
    const { actionKey: _actionKey, ...advice } = NEW;
    await store.insertAi(7, "2026-12-27", "ja", advice);
    expect(statement(query)).toContain(
      `SELECT "Id", <2026-12-27>::date, <ja>::text, 'ai', <habit>::text, <${JSON.stringify(CONTENT)}>::jsonb, <diary>::text, `
      + `<profile>::text FROM "AppUser" JOIN "AdviceConsent" ON "UserId" = "Id" `
      + `WHERE "Id" = <7> AND "DelFlag" = false AND "Allowed" = true FOR SHARE`,
    );
  });

  it("deletes what is older than 28 days after it added advice, in the same transaction", async () => {
    const { actionKey: _actionKey, ...advice } = NEW;
    for (const insert of [
      (store: AdviceStoreService) => store.insertFixed(7, "2026-12-27", "ja", NEW),
      (store: AdviceStoreService) => store.insertAi(7, "2026-12-27", "ja", advice),
    ]) {
      const { store, query, outside } = build([{ Id: "12" }]);
      await insert(store);
      // The insert comes first, because it locks the person.
      expect(statement(query)).toMatch(/^INSERT INTO "Advice"/);
      expect([statement(query, 1), statement(query, 2)]).toEqual([
        `DELETE FROM "Advice" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
        `DELETE FROM "AdviceAiCall" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
      ]);
      expect(query).toHaveBeenCalledTimes(3);
      expect(outside).not.toHaveBeenCalled();

      // Nothing added: the day has advice already, or the account is deleted and not locked.
      const nothing = build([]);
      await insert(nothing.store);
      expect(nothing.query).toHaveBeenCalledTimes(1);
    }
  });

  it("changes a row only while it is as it was read, and clears the feedback on the old action", async () => {
    const { store, query } = build([[], 1]);
    await expect(store.replaceFixed(OLD, NEW)).resolves.toBe(true);
    const sql = statement(query);
    expect(sql).toContain(`SET "Topic" = <habit>, "ActionKey" = <habit_log>, `);
    expect(sql).toContain(`"Feedback" = NULL WHERE "Id" = <5> AND "Topic" = <salt> AND "ActionKey" = <salt_broth> `
      + `AND "Feedback" IS NOT DISTINCT FROM <not_for_me>::text AND EXISTS`);
    await expect(build([[], 0]).store.replaceFixed(OLD, NEW)).resolves.toBe(false);
  });

  it("saves feedback only on the person's own advice while the account exists", async () => {
    const { store, query } = build([[], 1]);
    await expect(store.setFeedback(7, 5, "helpful")).resolves.toBe(true);
    expect(statement(query)).toBe(`UPDATE "Advice" SET "Feedback" = <helpful> WHERE "Id" = <5> AND "UserId" = <7> `
      + `AND EXISTS (SELECT 1 FROM "AppUser" u WHERE u."Id" = "Advice"."UserId" AND u."DelFlag" = false)`);
    await expect(build([[], 0]).store.setFeedback(7, 5, "helpful")).resolves.toBe(false);
  });
});
