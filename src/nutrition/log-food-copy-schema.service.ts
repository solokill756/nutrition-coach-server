import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS "LogFoodCopy" (
  "UserId" bigint NOT NULL,
  "RequestId" uuid NOT NULL,
  "Ids" jsonb NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("UserId", "RequestId")
)`;

// The table was made for copies, so its older rows are copies. "Ids" holds the answer of any kind of request.
const ADD_COLUMNS = `ALTER TABLE "LogFoodCopy"
  ADD COLUMN IF NOT EXISTS "Kind" text NOT NULL DEFAULT 'copyEntries',
  ADD COLUMN IF NOT EXISTS "Content" text`;

/**
 * Creates the table of handled requests, which `addOnce` uses (production runs without synchronize). Idempotent.
 * Errors are not caught: adding something cannot be made safe to repeat without it.
 */
@Injectable()
export class LogFoodCopySchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, [CREATE_TABLE, ADD_COLUMNS]);
  }
}
