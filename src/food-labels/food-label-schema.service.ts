import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "FoodLabel" (
    "FoodId" bigint PRIMARY KEY REFERENCES "Food"("Id") ON DELETE CASCADE,
    "Barcode" text NULL,
    "Source" text NOT NULL,
    "Label" jsonb NOT NULL,
    "ScannedAt" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "IDX_FoodLabel_Barcode" ON "FoodLabel" ("Barcode")`,
  `CREATE TABLE IF NOT EXISTS "FoodLabelRead" (
    "UserId" bigint NOT NULL, "DateKey" date NOT NULL, "Count" int NOT NULL,
    PRIMARY KEY ("UserId", "DateKey")
  )`,
];

const FIND_KIND = `SELECT 1 AS found FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'FoodLabel' AND column_name = 'Kind'`;
const ADD_KIND = `ALTER TABLE "FoodLabel" ADD COLUMN IF NOT EXISTS "Kind" jsonb`;

/**
 * Creates the label tables (production runs without synchronize). Idempotent.
 * Errors are not caught: every food search depends on "FoodLabel", and every read of a label selects "Kind", so
 * start-up must fail without them.
 */
@Injectable()
export class FoodLabelSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, STATEMENTS);
    // The statement needs the owner of the table even when there is nothing to add, so look first.
    const found = await this.dataSource.query(FIND_KIND);
    if (found.length === 0) await createSchema(this.dataSource, [ADD_KIND]);
  }
}
