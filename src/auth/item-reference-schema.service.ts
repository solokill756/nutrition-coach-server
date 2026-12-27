import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

const REFERENCES = [
  { table: "LogFood", column: "FoodId", item: "Food" },
  { table: "MealFood", column: "FoodId", item: "Food" },
  { table: "UserStapleFood", column: "FoodId", item: "Food" },
  { table: "ExerciseLog", column: "ExerciseId", item: "Exercise" },
];

const EXISTING_KEY = `
  SELECT 1 AS "found" FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.contype = 'f' AND c.conrelid = $1::regclass AND c.confrelid = $2::regclass AND a.attname = $3`;

/**
 * Makes sure the database itself refuses a row that points at a missing food or exercise. Deleting an account removes
 * foods for good, and without these keys someone logging one at that moment would keep a link to nothing.
 * NOT VALID: new rows are checked, old ones are not, so old data cannot stop the key. Idempotent.
 */
@Injectable()
export class ItemReferenceSchemaService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ItemReferenceSchemaService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const { table, column, item } of REFERENCES) {
      try {
        const existing = await this.dataSource.query(EXISTING_KEY, [`"${table}"`, `"${item}"`, column]);
        if (existing.length > 0) continue;
        await this.dataSource.query(
          `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_${column}_item" ` +
            `FOREIGN KEY ("${column}") REFERENCES "${item}" ("Id") NOT VALID`,
        );
      } catch (error) {
        this.logger.warn(`${table}.${column} key not added: ${(error as Error).message}`);
      }
    }
  }
}
