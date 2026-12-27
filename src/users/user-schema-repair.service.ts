import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

/**
 * Adds AppUser and UserGoal columns newer than a database (production runs without
 * synchronize). Idempotent. Set USER_AUTO_SCHEMA=false to skip.
 */
@Injectable()
export class UserSchemaRepairService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UserSchemaRepairService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const raw = this.config.get<string>("USER_AUTO_SCHEMA");
    if (raw === "0" || String(raw).toLowerCase() === "false") return;
    for (const [table, column] of [
      ["AppUser", '"MealSplits" jsonb'],
      ["UserGoal", '"CustomCalories" boolean NOT NULL DEFAULT false'],
    ]) {
      try {
        await this.dataSource.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS ${column}`);
      } catch (error) {
        this.logger.warn(`${table} schema repair skipped: ${(error as Error).message}`);
      }
    }
  }
}
