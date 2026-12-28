import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

// "ActionKey", "Feedback", the origin 'fixed' and its index are from the time of prepared advice. "DiaryKey" and "LastDiaryKey"
// are still written, because they may not be null, but no longer read.
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "Advice" (
    "Id" bigserial PRIMARY KEY, "UserId" bigint NOT NULL, "DateKey" date NOT NULL, "Language" text NOT NULL,
    "Origin" text NOT NULL, "Topic" text NOT NULL, "ActionKey" text NULL, "Content" jsonb NOT NULL,
    "DiaryKey" text NOT NULL, "ProfileKey" text NOT NULL, "Feedback" text NULL,
    "CreatedAt" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "IDX_Advice_User_Date" ON "Advice" ("UserId", "DateKey")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_Advice_Fixed" ON "Advice" ("UserId", "DateKey", "Language")
    WHERE "Origin" = 'fixed'`,
  `CREATE TABLE IF NOT EXISTS "AdviceAiCall" (
    "UserId" bigint NOT NULL, "DateKey" date NOT NULL, "Count" int NOT NULL, "LastAt" timestamptz NOT NULL,
    "LastLanguage" text NOT NULL, "LastDiaryKey" text NOT NULL, "RunningUntil" timestamptz NULL,
    PRIMARY KEY ("UserId", "DateKey")
  )`,
  `CREATE TABLE IF NOT EXISTS "AdviceConsent" (
    "UserId" bigint PRIMARY KEY, "Allowed" boolean NOT NULL, "UpdatedAt" timestamptz NOT NULL DEFAULT now()
  )`,
];

/**
 * Creates the advice tables (production runs without synchronize). Idempotent.
 * Errors are not caught: consent and account deletion depend on these tables, so start-up must fail without them.
 */
@Injectable()
export class AdviceSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, STATEMENTS);
  }
}
