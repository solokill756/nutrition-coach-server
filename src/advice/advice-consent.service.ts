import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { localDateKeyNow } from "../common/date/calendar-day-bounds";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { LOCKED_ACTIVE_USER } from "./active-user-sql";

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

  /** Answers 404 for a deleted account and saves nothing. */
  async set(userId: number, allowed: boolean): Promise<void> {
    const saved: unknown[] = await this.dataSource.query(
      `INSERT INTO "AdviceConsent" ("UserId", "Allowed") SELECT "Id", $2::boolean ${LOCKED_ACTIVE_USER}
        ON CONFLICT ("UserId") DO UPDATE SET "Allowed" = EXCLUDED."Allowed", "UpdatedAt" = now()
        RETURNING "UserId"`,
      [userId, allowed],
    );
    if (saved.length === 0) throw new NotFoundException("User not found");
    this.eventBus.emitDiaryChanged(userId, localDateKeyNow(), { allDates: true });
  }
}
