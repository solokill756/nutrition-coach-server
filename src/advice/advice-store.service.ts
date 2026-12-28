import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { LOCKED_CONSENTING_USER } from "./active-user-sql";
import type { AdviceContent, StoredAdvice } from "./advice-view";
import { deleteOldAdvice } from "./erase-advice";
import type { AdviceLanguage, AdviceTopic } from "./types";

type Row = {
  Id: string; DateKey: string; Language: AdviceLanguage; Origin: "ai" | "fixed"; Topic: AdviceTopic;
  Content: AdviceContent; ProfileKey: string; CreatedAt: Date;
};

export type NewAdvice = { topic: AdviceTopic; content: AdviceContent; diaryKey: string; profileKey: string };

// DateKey as text, because pg would turn a date into a Date in the server's timezone.
const RECENT = `
  SELECT "Id", "DateKey"::text AS "DateKey", "Language", "Origin", "Topic", "Content", "ProfileKey", "CreatedAt"
  FROM "Advice" WHERE "UserId" = $1 AND "DateKey" >= $2::date
  ORDER BY "Advice"."DateKey" DESC, "Id" DESC`;

const INSERT_AI = `
  INSERT INTO "Advice" ("UserId", "DateKey", "Language", "Origin", "Topic", "Content", "DiaryKey", "ProfileKey")
  SELECT "Id", $2::date, $3::text, 'ai', $4::text, $5::jsonb, $6::text, $7::text ${LOCKED_CONSENTING_USER}
  RETURNING "Id"`;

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
      content: row.Content,
      profileKey: row.ProfileKey,
      createdAt: row.CreatedAt,
    }));
  }

  /** Saves nothing when the consent was withdrawn or the account deleted meanwhile. */
  async insertAi(userId: number, dateKey: string, language: AdviceLanguage, advice: NewAdvice): Promise<void> {
    const { topic, content, diaryKey, profileKey } = advice;
    await this.dataSource.transaction(async (manager) => {
      const rows: unknown[] =
        await manager.query(INSERT_AI, [userId, dateKey, language, topic, JSON.stringify(content), diaryKey, profileKey]);
      // The insert locks the person, so the old rows go after it.
      if (rows.length > 0) await deleteOldAdvice(manager, userId, dateKey);
    });
  }
}
