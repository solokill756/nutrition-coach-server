import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

const FIND = `SELECT 1 AS found FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'LogFood' AND column_name = 'IncompleteNutrients'`;
const ADD = `ALTER TABLE "LogFood" ADD COLUMN IF NOT EXISTS "IncompleteNutrients" text[]`;

/**
 * Production runs without synchronize. Errors are not caught: every read of the diary selects this column, so start-up
 * must fail without it.
 */
@Injectable()
export class LogFoodIncompleteSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    // The statement needs the owner of the table even when there is nothing to add, so look first.
    const found = await this.dataSource.query(FIND);
    if (found.length === 0) await createSchema(this.dataSource, [ADD]);
  }
}
