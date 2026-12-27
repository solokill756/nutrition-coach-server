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

/**
 * Creates the label tables (production runs without synchronize). Idempotent.
 * Errors are not caught: every food search depends on "FoodLabel", so start-up must fail without it.
 */
@Injectable()
export class FoodLabelSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    await createSchema(this.dataSource, STATEMENTS);
  }
}
