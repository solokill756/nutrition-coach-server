import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { localDateKeyNow } from "../common/date/calendar-day-bounds";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";

/** Whether a person agreed to have their diary and profile sent to the AI service. */
@Injectable()
export class AdviceConsentService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly eventBus: DashboardEventBus,
  ) {}

  /** null: not asked yet. */
  async get(userId: number): Promise<boolean | null> {
    const rows: { Allowed: boolean }[] = await this.dataSource.query(
      `SELECT "Allowed" FROM "AdviceConsent" WHERE "UserId" = $1`,
      [userId],
    );
    return rows[0]?.Allowed ?? null;
  }

  async set(userId: number, allowed: boolean): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "AdviceConsent" ("UserId", "Allowed") VALUES ($1, $2)
        ON CONFLICT ("UserId") DO UPDATE SET "Allowed" = EXCLUDED."Allowed", "UpdatedAt" = now()`,
      [userId, allowed],
    );
    this.eventBus.emitDiaryChanged(userId, localDateKeyNow(), { allDates: true });
  }
}
