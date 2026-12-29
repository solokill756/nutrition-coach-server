import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { createSchema } from "../common/database/create-schema";

const FIND = `SELECT
  (SELECT count(*)::int FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'Food'
    AND column_name IN ('NameVi', 'NameJa', 'SearchNames', 'SourceCode', 'IsIngredient')) AS "columns",
  to_regclass('"Food_SourceCode_key"') IS NOT NULL AS "index"`;

const ADD = [
  `ALTER TABLE "Food"
    ADD COLUMN IF NOT EXISTS "NameVi" text,
    ADD COLUMN IF NOT EXISTS "NameJa" text,
    ADD COLUMN IF NOT EXISTS "SearchNames" text,
    ADD COLUMN IF NOT EXISTS "SourceCode" text,
    ADD COLUMN IF NOT EXISTS "IsIngredient" boolean NOT NULL DEFAULT false`,
  // Nulls count as different, so foods without a source are not held to it.
  `CREATE UNIQUE INDEX IF NOT EXISTS "Food_SourceCode_key" ON "Food" ("SourceCode")`,
];

export async function hasFoodSourceSchema(database: Pick<DataSource, "query">): Promise<boolean> {
  const [found] = await database.query(FIND);
  return found.columns === 5 && found.index;
}

/** Adds what the foods taken from a food table need. Idempotent. */
export async function addFoodSourceSchema(dataSource: DataSource): Promise<void> {
  // Both statements need the owner of the table even when there is nothing to add, so look first.
  if (!(await hasFoodSourceSchema(dataSource))) await createSchema(dataSource, ADD);
}

/**
 * Production runs without synchronize. Errors are not caught: every read of a food selects these columns, so start-up
 * must fail without them.
 */
@Injectable()
export class FoodSourceSchemaService implements OnApplicationBootstrap {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): Promise<void> {
    return addFoodSourceSchema(this.dataSource);
  }
}
