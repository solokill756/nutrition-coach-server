import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { LOCKED_CONSENTING_USER } from "./active-user-sql";
import { sum } from "./advice-amounts";
import { deleteOldAdvice } from "./erase-advice";
import type { AdviceLanguage } from "./types";

export type AdviceAiCalls = {
  /** Calls of this day and of the last 24 hours. The app names the day, so the day alone would not limit anyone. */
  used: number;
  /** A call runs now, for whatever day. */
  isRunning: boolean;
  /** The latest one of this day. Not over and not running: the process died on the way. */
  last: { at: Date; language: AdviceLanguage; diaryKey: string; isOver: boolean } | null;
};

type Row = {
  Count: number; LastAt: Date; LastLanguage: AdviceLanguage; LastDiaryKey: string; IsToday: boolean; IsRunning: boolean; IsOver: boolean;
};

/** Failed calls count too. */
export const MAX_CALLS_PER_DAY = 3;

const COUNTED = `"UserId" = $1 AND ("DateKey" = $2::date OR "LastAt" > now() - interval '24 hours')`;

const GET = `
  SELECT "Count", "LastAt", "LastLanguage", "LastDiaryKey", "DateKey" = $2::date AS "IsToday",
    COALESCE("RunningUntil" > now(), false) AS "IsRunning", "RunningUntil" IS NULL AS "IsOver"
  FROM "AdviceAiCall" WHERE ${COUNTED}`;

// Two claims may be for different days, so for different rows. Only this lock makes one wait for the other. It is
// a statement of its own, because a statement does not see what was committed while it waited.
const LOCK_PERSON = `SELECT "Id" FROM "AppUser" WHERE "Id" = $1 AND "DelFlag" = false FOR NO KEY UPDATE`;

// The number of calls must still be the one the caller read. Otherwise a request that decided before another call
// ended would ask the AI again right after it. The end comes back as text: a Date would lose its microseconds.
const CLAIM = `
  INSERT INTO "AdviceAiCall" ("UserId", "DateKey", "Count", "LastAt", "LastLanguage", "LastDiaryKey", "RunningUntil")
  SELECT "Id", $2::date, 1, now(), $3::text, $4::text, now() + interval '30 seconds'
  FROM (SELECT "Id" ${LOCKED_CONSENTING_USER}) AS person
  WHERE NOT EXISTS (SELECT 1 FROM "AdviceAiCall" WHERE "UserId" = $1 AND "RunningUntil" > now())
    AND (SELECT COALESCE(SUM("Count"), 0) FROM "AdviceAiCall" WHERE ${COUNTED}) = $5::int AND $5::int < ${MAX_CALLS_PER_DAY}
  ON CONFLICT ("UserId", "DateKey") DO UPDATE
  SET "Count" = "AdviceAiCall"."Count" + 1, "LastAt" = EXCLUDED."LastAt", "LastLanguage" = EXCLUDED."LastLanguage",
    "LastDiaryKey" = EXCLUDED."LastDiaryKey", "RunningUntil" = EXCLUDED."RunningUntil"
  RETURNING "RunningUntil"::text AS "RunningUntil"`;

const RELEASE = `
  UPDATE "AdviceAiCall" SET "RunningUntil" = NULL
  WHERE "UserId" = $1 AND "DateKey" = $2::date AND "RunningUntil" = $3::timestamptz`;

/** Limits how often the AI is asked for one person's advice: one call at a time and a few a day. */
@Injectable()
export class AdviceAiCallService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async get(userId: number, dateKey: string): Promise<AdviceAiCalls> {
    const rows: Row[] = await this.dataSource.query(GET, [userId, dateKey]);
    const today = rows.find((row) => row.IsToday);
    return {
      used: sum(rows, (row) => row.Count),
      isRunning: rows.some((row) => row.IsRunning),
      last: today
        ? { at: today.LastAt, language: today.LastLanguage, diaryKey: today.LastDiaryKey, isOver: today.IsOver }
        : null,
    };
  }

  /**
   * Takes the next turn and counts it. `usedBefore` is what `get` said. The result is what `release` needs, or null
   * when the AI must not be asked.
   */
  async claim(
    userId: number, dateKey: string, language: AdviceLanguage, diaryKey: string, usedBefore: number,
  ): Promise<string | null> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(LOCK_PERSON, [userId]);
      const rows: { RunningUntil: string }[] =
        await manager.query(CLAIM, [userId, dateKey, language, diaryKey, usedBefore]);
      if (rows.length === 0) return null;
      await deleteOldAdvice(manager, userId, dateKey);
      return rows[0].RunningUntil;
    });
  }

  /** Ends the turn, unless it ran out and another call has taken over. */
  async release(userId: number, dateKey: string, turn: string): Promise<void> {
    await this.dataSource.query(RELEASE, [userId, dateKey, turn]);
  }
}
