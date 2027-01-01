import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

const DELETE_OLD = `DELETE FROM "MealSuggestion" WHERE "DateKey" < current_date - 30`;

/** Suggestions are kept for 30 days. */
@Injectable()
export class MealSuggestionCleanupService {
  private readonly logger = new Logger(MealSuggestionCleanupService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async deleteOld(): Promise<void> {
    try {
      await this.dataSource.query(DELETE_OLD);
    } catch {
      // The error is not logged: a database error can quote the row. The next day tries again.
      this.logger.warn("[MEAL-SUGGESTION] reason=cleanup_failed");
    }
  }
}
