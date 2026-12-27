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

/**
 * Creates the table of handled copy requests (production runs without synchronize). Idempotent.
 * Errors are not caught: copying cannot be made safe to repeat without it.
 */
@Injectable()
export class LogFoodCopySchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, [CREATE_TABLE]);
  }
}
