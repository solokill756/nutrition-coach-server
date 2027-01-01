import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

// The unique key is an index of its own: the account deletion test cannot read a UNIQUE (...) inside CREATE TABLE.
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "MealSuggestion" (
    "Id" bigserial PRIMARY KEY, "UserId" bigint NOT NULL, "DateKey" date NOT NULL, "Meal" text NOT NULL,
    "Options" jsonb NOT NULL, "Facts" jsonb NOT NULL, "SelectedKey" text NOT NULL,
    "SelectedByUser" boolean NOT NULL DEFAULT false, "AiReason" jsonb NULL, "EatenKey" text NULL,
    "EatenLogIds" jsonb NULL, "ProfileKey" text NOT NULL, "CreatedAt" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_MealSuggestion_User_Date_Meal" ON "MealSuggestion" ("UserId", "DateKey", "Meal")`,
];

/**
 * Creates the meal suggestion table (production runs without synchronize). Idempotent.
 * Errors are not caught: account deletion depends on this table, so start-up must fail without it.
 */
@Injectable()
export class MealSuggestionSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, STATEMENTS);
  }
}
