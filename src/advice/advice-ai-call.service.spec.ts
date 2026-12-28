import type { DataSource } from "typeorm";
import { AdviceAiCallService } from "./advice-ai-call.service";

/** Answers the statements in turn. `log` has each one on one line, with the value of each parameter in its place. */
function build(...results: unknown[]) {
  const log: string[] = [];
  const query = async (sql: string, parameters: unknown[]) => {
    log.push(sql.replace(/\s+/g, " ").trim().replace(/\$(\d+)/g, (_code, index) => `<${parameters[Number(index) - 1]}>`));
    return results.shift();
  };
  const transaction = async (work: (manager: { query: typeof query }) => Promise<unknown>) => {
    log.push("BEGIN");
    const result = await work({ query });
    log.push("COMMIT");
    return result;
  };
  return { calls: new AdviceAiCallService({ query, transaction } as unknown as DataSource), log };
}

const TURN = "2026-12-27 12:00:30.123456+09";
const LAST_AT = new Date("2026-12-27T03:00:00Z");
const row = (changes: Record<string, unknown> = {}) => ({
  Count: 1, LastAt: LAST_AT, LastLanguage: "ja", LastDiaryKey: "diary", IsToday: true, IsRunning: false, IsOver: true, ...changes,
});

describe("AdviceAiCallService", () => {
  it("adds up the calls of the day and of the last 24 hours, and tells the last one of the day", async () => {
    const { calls, log } = build([row(), row({ Count: 2, IsToday: false, LastLanguage: "vi" })]);
    await expect(calls.get(7, "2026-12-27")).resolves.toEqual({
      used: 3, isRunning: false, last: { at: LAST_AT, language: "ja", diaryKey: "diary", isOver: true },
    });
    expect(log[0]).toContain(`WHERE "UserId" = <7> AND ("DateKey" = <2026-12-27>::date OR "LastAt" > now() - interval '24 hours')`);
    // The clock of the database decides, as it does in the claim.
    expect(log[0]).toContain(`COALESCE("RunningUntil" > now(), false) AS "IsRunning"`);
  });

  it("knows a call that runs for another day", async () => {
    await expect(build([row({ IsToday: false, IsRunning: true, IsOver: false })]).calls.get(7, "2026-12-27"))
      .resolves.toEqual({ used: 1, isRunning: true, last: null });
    await expect(build([]).calls.get(7, "2026-12-27")).resolves.toEqual({ used: 0, isRunning: false, last: null });
  });

  it("locks the person before it looks at their calls and claims a turn", async () => {
    const { calls, log } = build([{ Id: "7" }], [{ RunningUntil: TURN }]);
    await expect(calls.claim(7, "2026-12-27", "ja", "diary", 1)).resolves.toBe(TURN);
    expect(log).toEqual([
      "BEGIN", expect.any(String), expect.any(String),
      `DELETE FROM "Advice" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
      `DELETE FROM "AdviceAiCall" WHERE "UserId" = <7> AND "DateKey" < <2026-12-27>::date - 28`,
      "COMMIT",
    ]);
    expect(log[1]).toBe(`SELECT "Id" FROM "AppUser" WHERE "Id" = <7> AND "DelFlag" = false FOR NO KEY UPDATE`);
    expect(log[2]).toContain(`SELECT "Id", <2026-12-27>::date, 1, now(), <ja>::text, <diary>::text, now() + interval '30 seconds' `
      + `FROM (SELECT "Id" FROM "AppUser" JOIN "AdviceConsent" ON "UserId" = "Id" `
      + `WHERE "Id" = <7> AND "DelFlag" = false AND "Allowed" = true FOR SHARE) AS person`);
    expect(log[2]).toContain(`NOT EXISTS (SELECT 1 FROM "AdviceAiCall" WHERE "UserId" = <7> AND "RunningUntil" > now())`);
    expect(log[2]).toContain(`(SELECT COALESCE(SUM("Count"), 0) FROM "AdviceAiCall" WHERE "UserId" = <7> `
      + `AND ("DateKey" = <2026-12-27>::date OR "LastAt" > now() - interval '24 hours')) = <1>::int AND <1>::int < 3`);
    expect(log[2]).toContain(`"Count" = "AdviceAiCall"."Count" + 1`);
  });

  it("answers null when the turn was not given, and deletes nothing", async () => {
    const { calls, log } = build([{ Id: "7" }], []);
    await expect(calls.claim(7, "2026-12-27", "ja", "diary", 0)).resolves.toBeNull();
    expect(log).toHaveLength(4);
  });

  it("gives back only its own turn", async () => {
    const { calls, log } = build([[], 1]);
    await calls.release(7, "2026-12-27", TURN);
    expect(log).toEqual([`UPDATE "AdviceAiCall" SET "RunningUntil" = NULL `
      + `WHERE "UserId" = <7> AND "DateKey" = <2026-12-27>::date AND "RunningUntil" = <${TURN}>::timestamptz`]);
  });
});
