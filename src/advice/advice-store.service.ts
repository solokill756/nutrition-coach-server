import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { ACTIVE_OWNER, LOCKED_ACTIVE_USER, LOCKED_CONSENTING_USER } from "./active-user-sql";
import type { AdviceContent, AdviceFeedback, StoredAdvice } from "./advice-view";
import { deleteOldAdvice } from "./erase-advice";
import type { AdviceLanguage, AdviceTopic } from "./types";

type Row = {
  Id: string; DateKey: string; Language: AdviceLanguage; Origin: "ai" | "fixed"; Topic: AdviceTopic;
  ActionKey: string | null; Content: AdviceContent; DiaryKey: string; ProfileKey: string; Feedback: AdviceFeedback | null;
  CreatedAt: Date;
};

export type NewAdvice = { topic: AdviceTopic; content: AdviceContent; diaryKey: string; profileKey: string };
export type NewFixedAdvice = NewAdvice & { actionKey: string };

// DateKey as text, because pg would turn a date into a Date in the server's timezone.
const RECENT = `
  SELECT "Id", "DateKey"::text AS "DateKey", "Language", "Origin", "Topic", "ActionKey", "Content", "DiaryKey", "ProfileKey",
    "Feedback", "CreatedAt"
  FROM "Advice" WHERE "UserId" = $1 AND "DateKey" >= $2::date
  ORDER BY "Advice"."DateKey" DESC, "Id" DESC`;

const INSERT_FIXED = `
  INSERT INTO "Advice"
    ("UserId", "DateKey", "Language", "Origin", "Topic", "ActionKey", "Content", "DiaryKey", "ProfileKey")
  SELECT "Id", $2::date, $3::text, 'fixed', $4::text, $5::text, $6::jsonb, $7::text, $8::text ${LOCKED_ACTIVE_USER}
  ON CONFLICT ("UserId", "DateKey", "Language") WHERE "Origin" = 'fixed' DO NOTHING
  RETURNING "Id"`;

const INSERT_AI = `
  INSERT INTO "Advice" ("UserId", "DateKey", "Language", "Origin", "Topic", "Content", "DiaryKey", "ProfileKey")
  SELECT "Id", $2::date, $3::text, 'ai', $4::text, $5::jsonb, $6::text, $7::text ${LOCKED_CONSENTING_USER}
  RETURNING "Id"`;

// Guarded by the old values, so that of two requests only one changes the row and no feedback gets lost.
const REPLACE_FIXED = `
  UPDATE "Advice"
  SET "Topic" = $5, "ActionKey" = $6, "Content" = $7::jsonb, "DiaryKey" = $8, "ProfileKey" = $9, "Feedback" = NULL
  WHERE "Id" = $1 AND "Topic" = $2 AND "ActionKey" = $3 AND "Feedback" IS NOT DISTINCT FROM $4::text AND ${ACTIVE_OWNER}`;

const SET_FEEDBACK = `
  UPDATE "Advice" SET "Feedback" = $3 WHERE "Id" = $1 AND "UserId" = $2 AND ${ACTIVE_OWNER}`;

/** Reads and writes the advice each person was shown. Never writes for a deleted account. */
@Injectable()
export class AdviceStoreService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Advice from `fromKey` on, newest first. */
  async recent(userId: number, fromKey: string): Promise<StoredAdvice[]> {
    const rows: Row[] = await this.dataSource.query(RECENT, [userId, fromKey]);
    return rows.map((row) => ({
      id: Number(row.Id),
      dateKey: row.DateKey,
      language: row.Language,
      origin: row.Origin,
      topic: row.Topic,
      actionKey: row.ActionKey,
      content: row.Content,
      diaryKey: row.DiaryKey,
      profileKey: row.ProfileKey,
      feedback: row.Feedback,
      createdAt: row.CreatedAt,
    }));
  }

  /** The new id, or null when the day already has prepared advice in this language or the account is deleted. */
  async insertFixed(
    userId: number, dateKey: string, language: AdviceLanguage, advice: NewFixedAdvice,
  ): Promise<number | null> {
    const { topic, actionKey, content, diaryKey, profileKey } = advice;
    return this.insert(userId, dateKey, INSERT_FIXED, [
      userId, dateKey, language, topic, actionKey, JSON.stringify(content), diaryKey, profileKey,
    ]);
  }

  /** Saves nothing when the consent was withdrawn or the account deleted meanwhile. */
  async insertAi(userId: number, dateKey: string, language: AdviceLanguage, advice: NewAdvice): Promise<void> {
    const { topic, content, diaryKey, profileKey } = advice;
    await this.insert(userId, dateKey, INSERT_AI, [userId, dateKey, language, topic, JSON.stringify(content), diaryKey, profileKey]);
  }

  /** False when the row is no longer as `old` says, or is gone. */
  async replaceFixed(old: StoredAdvice, advice: NewFixedAdvice): Promise<boolean> {
    const { topic, actionKey, content, diaryKey, profileKey } = advice;
    return this.update(REPLACE_FIXED, [
      old.id, old.topic, old.actionKey, old.feedback, topic, actionKey, JSON.stringify(content), diaryKey, profileKey,
    ]);
  }

  /** False when this person has no such advice. */
  async setFeedback(userId: number, adviceId: number, value: AdviceFeedback): Promise<boolean> {
    return this.update(SET_FEEDBACK, [adviceId, userId, value]);
  }

  /** The new id, if a row was added. The insert locks the person, so the old rows go after it. */
  private async insert(userId: number, dateKey: string, sql: string, parameters: unknown[]): Promise<number | null> {
    return this.dataSource.transaction(async (manager) => {
      const rows: { Id: string }[] = await manager.query(sql, parameters);
      if (rows.length === 0) return null;
      await deleteOldAdvice(manager, userId, dateKey);
      return Number(rows[0].Id);
    });
  }

  private async update(sql: string, parameters: unknown[]): Promise<boolean> {
    // For an UPDATE, TypeORM returns the rows and how many there were.
    const [, count]: [unknown[], number] = await this.dataSource.query(sql, parameters);
    return count > 0;
  }
}
