import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

const COLUMNS = [
  { table: "AppUser", column: "MealSplits", type: "jsonb" },
  { table: "UserGoal", column: "CustomCalories", type: "boolean NOT NULL DEFAULT false" },
];

const FIND_COLUMN = `SELECT 1 AS "found" FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`;

/**
 * Adds AppUser and UserGoal columns newer than a database (production runs without
 * synchronize). Idempotent. Set USER_AUTO_SCHEMA=false to skip.
 * Errors are not caught: every read of a user or a goal selects these columns, so start-up must fail without them.
 */
@Injectable()
export class UserSchemaRepairService implements OnApplicationBootstrap {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const raw = this.config.get<string>("USER_AUTO_SCHEMA");
    if (raw === "0" || String(raw).toLowerCase() === "false") return;
    for (const { table, column, type } of COLUMNS) {
      // ALTER TABLE needs the owner of the table even when the column exists, so look first.
      const found: unknown[] = await this.dataSource.query(FIND_COLUMN, [table, column]);
      if (found.length > 0) continue;
      await this.dataSource.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
    }
  }
}
