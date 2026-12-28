import type { DataSource } from "typeorm";
import { AdviceStoreService, type NewAdvice } from "./advice-store.service";
import type { AdviceContent, StoredAdvice } from "./advice-view";

const CONTENT: AdviceContent = {
  title: "Title", observation: "Observation", action: "Action", figures: [], foods: [], namedFoods: [], coverage: null,
  limitSource: null,
};
const NEW: NewAdvice = { topic: "habit", content: CONTENT, diaryKey: "diary", profileKey: "profile" };
const OLD: StoredAdvice = {
  id: 5, dateKey: "2026-12-27", language: "vi", origin: "fixed", topic: "salt", content: CONTENT,
  profileKey: "profile", createdAt: new Date("2026-12-27T03:00:00Z"),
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
      Id: "5", DateKey: "2026-12-27", Language: "vi", Origin: "fixed", Topic: "salt", Content: CONTENT,
      ProfileKey: "profile", CreatedAt: OLD.createdAt,
    }]);
    await expect(store.recent(7, "2026-11-29")).resolves.toEqual([OLD]);
    expect(statement(query)).toContain(`"DateKey"::text`);
    expect(statement(query)).toContain(`WHERE "UserId" = <7> AND "DateKey" >= <2026-11-29>::date`);
  });

  it("adds AI advice only for an active account whose consent still stands, and locks both", async () => {
    const { store, query } = build([]);
    await store.insertAi(7, "2026-12-27", "ja", NEW);
    expect(statement(query)).toContain(
      `SELECT "Id", <2026-12-27>::date, <ja>::text, 'ai', <habit>::text, <${JSON.stringify(CONTENT)}>::jsonb, <diary>::text, `
      + `<profile>::text FROM "AppUser" JOIN "AdviceConsent" ON "UserId" = "Id" `
      + `WHERE "Id" = <7> AND "DelFlag" = false AND "Allowed" = true FOR SHARE`,
    );
  });

  it("deletes what is older than 28 days after it added advice, in the same transaction", async () => {
    const { store, query, outside } = build([{ Id: "12" }]);
    await store.insertAi(7, "2026-12-27", "ja", NEW);
    // The insert comes first, because it locks the person.
    expect(statement(query)).toMatch(/^INSERT INTO "Advice"/);
    expect([statement(query, 1), statement(query, 2)]).toEqual([
      `DELETE FROM "Advice" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
      `DELETE FROM "AdviceAiCall" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
    ]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(outside).not.toHaveBeenCalled();
  });

  it("deletes nothing when nothing was added, as the person is then not locked", async () => {
    const { store, query } = build([]);
    await store.insertAi(7, "2026-12-27", "ja", NEW);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
