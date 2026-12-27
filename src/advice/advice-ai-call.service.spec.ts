import type { DataSource } from "typeorm";
import { AdviceAiCallService } from "./advice-ai-call.service";

function build(result: unknown) {
  const query = jest.fn().mockResolvedValue(result);
  return { calls: new AdviceAiCallService({ query } as unknown as DataSource), query };
}

/** The statement on one line, with the value of each parameter in its place. */
function statement(query: jest.Mock): string {
  const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
  return sql.replace(/\s+/g, " ").trim().replace(/\$(\d+)/g, (_code, index) => `<${parameters[Number(index) - 1]}>`);
}

const TURN = "2026-12-27 12:00:30.123456+09";

describe("AdviceAiCallService", () => {
  it("reads what one person used today", async () => {
    const lastAt = new Date("2026-12-27T03:00:00Z");
    const { calls, query } = build([{ Count: 2, LastAt: lastAt, LastLanguage: "ja", LastDiaryKey: "diary", RunningUntil: null }]);
    await expect(calls.get(7, "2026-12-27")).resolves.toEqual({
      count: 2, lastAt, lastLanguage: "ja", lastDiaryKey: "diary", runningUntil: null,
    });
    expect(statement(query)).toContain(`WHERE "UserId" = <7> AND "DateKey" = <2026-12-27>::date`);
    await expect(build([]).calls.get(7, "2026-12-27")).resolves.toBeNull();
  });

  it("claims a turn in one statement, and only when nothing changed, none runs and fewer than three were used", async () => {
    const { calls, query } = build([{ RunningUntil: TURN }]);
    await expect(calls.claim(7, "2026-12-27", "ja", "diary", 1)).resolves.toBe(TURN);
    expect(query).toHaveBeenCalledTimes(1);
    const sql = statement(query);
    expect(sql).toContain(`SELECT "Id", <2026-12-27>::date, 1, now(), <ja>::text, <diary>::text, now() + interval '30 seconds' FROM "AppUser" `
      + `JOIN "AdviceConsent" ON "UserId" = "Id" WHERE "Id" = <7> AND "DelFlag" = false AND "Allowed" = true FOR SHARE ON CONFLICT`);
    expect(sql).toContain(`"Count" = "AdviceAiCall"."Count" + 1`);
    expect(sql).toContain(`WHERE "AdviceAiCall"."Count" = <1> AND "AdviceAiCall"."Count" < 3 `
      + `AND ("AdviceAiCall"."RunningUntil" IS NULL OR "AdviceAiCall"."RunningUntil" <= now())`);
  });

  it("answers null when the turn was not given", async () => {
    await expect(build([]).calls.claim(7, "2026-12-27", "ja", "diary", 0)).resolves.toBeNull();
  });

  it("gives back only its own turn", async () => {
    const { calls, query } = build([[], 1]);
    await calls.release(7, "2026-12-27", TURN);
    expect(statement(query)).toBe(`UPDATE "AdviceAiCall" SET "RunningUntil" = NULL `
      + `WHERE "UserId" = <7> AND "DateKey" = <2026-12-27>::date AND "RunningUntil" = <${TURN}>::timestamptz`);
  });
});
