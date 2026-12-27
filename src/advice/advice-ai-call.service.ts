import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { LOCKED_CONSENTING_USER } from "./active-user-sql";
import type { AdviceLanguage } from "./types";

export type AdviceAiCall = {
  count: number;
  lastAt: Date;
  lastLanguage: AdviceLanguage;
  lastDiaryKey: string;
  /** Set while a call runs. */
  runningUntil: Date | null;
};

type Row = { Count: number; LastAt: Date; LastLanguage: AdviceLanguage; LastDiaryKey: string; RunningUntil: Date | null };

/** Failed calls count too. */
export const MAX_CALLS_PER_DAY = 3;

const GET = `
  SELECT "Count", "LastAt", "LastLanguage", "LastDiaryKey", "RunningUntil"
  FROM "AdviceAiCall" WHERE "UserId" = $1 AND "DateKey" = $2::date`;

// The count must still be the one the caller read. Otherwise a request that decided before another call ended
// would ask the AI again right after it. The end comes back as text, because a Date would lose its microseconds.
const CLAIM = `
  INSERT INTO "AdviceAiCall" ("UserId", "DateKey", "Count", "LastAt", "LastLanguage", "LastDiaryKey", "RunningUntil")
  SELECT "Id", $2::date, 1, now(), $3::text, $4::text, now() + interval '30 seconds' ${LOCKED_CONSENTING_USER}
  ON CONFLICT ("UserId", "DateKey") DO UPDATE
  SET "Count" = "AdviceAiCall"."Count" + 1, "LastAt" = EXCLUDED."LastAt", "LastLanguage" = EXCLUDED."LastLanguage",
    "LastDiaryKey" = EXCLUDED."LastDiaryKey", "RunningUntil" = EXCLUDED."RunningUntil"
  WHERE "AdviceAiCall"."Count" = $5 AND "AdviceAiCall"."Count" < ${MAX_CALLS_PER_DAY}
    AND ("AdviceAiCall"."RunningUntil" IS NULL OR "AdviceAiCall"."RunningUntil" <= now())
  RETURNING "RunningUntil"::text AS "RunningUntil"`;

const RELEASE = `
  UPDATE "AdviceAiCall" SET "RunningUntil" = NULL
  WHERE "UserId" = $1 AND "DateKey" = $2::date AND "RunningUntil" = $3::timestamptz`;

/** Limits how often the AI is asked for one person's advice: one call at a time and a few a day. */
@Injectable()
export class AdviceAiCallService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async get(userId: number, dateKey: string): Promise<AdviceAiCall | null> {
    const [row]: Row[] = await this.dataSource.query(GET, [userId, dateKey]);
    if (!row) return null;
    return {
      count: row.Count,
      lastAt: row.LastAt,
      lastLanguage: row.LastLanguage,
      lastDiaryKey: row.LastDiaryKey,
      runningUntil: row.RunningUntil,
    };
  }

  /**
   * Takes the next turn and counts it. `countBefore` is what `get` said, 0 for null. The result is what `release`
   * needs, or null when the AI must not be asked.
   */
  async claim(
    userId: number, dateKey: string, language: AdviceLanguage, diaryKey: string, countBefore: number,
  ): Promise<string | null> {
    const rows: { RunningUntil: string }[] =
      await this.dataSource.query(CLAIM, [userId, dateKey, language, diaryKey, countBefore]);
    return rows[0]?.RunningUntil ?? null;
  }

  /** Ends the turn, unless it ran out and another call has taken over. */
  async release(userId: number, dateKey: string, turn: string): Promise<void> {
    await this.dataSource.query(RELEASE, [userId, dateKey, turn]);
  }
}
