import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Between, EntityManager, Repository } from "typeorm";
import { addOnce } from "../common/database/add-once";
import { localDateKeyNow, resolveClientDateKey } from "../common/date/calendar-day-bounds";
import { HydrationTargetService } from "../common/hydration/hydration-target.service";
import { WaterLogEntity } from "../nutrition/entities/water-log.entity";
import { WaterTodayResponseDto } from "./dto/water-today-response.dto";
import { AddWaterResponseDto } from "./dto/add-water-response.dto";
import { WaterHistoryRowDto } from "./dto/water-history-row.dto";

@Injectable()
export class WaterLogService {
  constructor(
    @InjectRepository(WaterLogEntity)
    private readonly waterRepo: Repository<WaterLogEntity>,
    private readonly hydrationTargetService: HydrationTargetService,
  ) {}

  async getToday(userId: number, tzOffsetMinutes = 0): Promise<WaterTodayResponseDto> {
    const date = localDateKeyNow(tzOffsetMinutes);
    return this.buildDayPayload(userId, date);
  }

  async getDay(userId: number, date: string, tzOffsetMinutes = 0): Promise<WaterTodayResponseDto> {
    return this.buildDayPayload(userId, resolveClientDateKey(date, tzOffsetMinutes));
  }

  private async buildDayPayload(userId: number, date: string): Promise<WaterTodayResponseDto> {
    const row = await this.waterRepo.findOne({
      where: { userId, date, delFlag: false },
    });
    const amountMl = row?.amountMl != null ? Math.round(Number(row.amountMl)) : 0;
    const targetMl = await this.hydrationTargetService.getTargetMlForUser(userId);
    const progressPercent =
      targetMl <= 0 ? 0 : Math.round((amountMl / targetMl) * 1000) / 10;
    return {
      date,
      amountMl,
      targetMl,
      progressPercent,
    } as WaterTodayResponseDto;
  }

  async addAmount(
    userId: number, amountMl: number, date?: string, tzOffsetMinutes = 0, requestId?: string,
  ): Promise<AddWaterResponseDto> {
    if (amountMl < 50 || amountMl > 3000) {
      throw new BadRequestException("amountMl must be between 50 and 3000");
    }
    const dateKey = resolveClientDateKey(date, tzOffsetMinutes);
    if (!requestId) {
      return this.waterRepo.manager.transaction((manager) => this.addToDay(manager, userId, amountMl, dateKey));
    }
    // The date as it was sent: a retry after midnight without one is still the same request.
    const request = { kind: "addWater" as const, requestId, content: { amountMl, date } };
    return addOnce(this.waterRepo.manager, userId, request, (manager) => this.addToDay(manager, userId, amountMl, dateKey));
  }

  private async addToDay(
    manager: EntityManager, userId: number, amountMl: number, dateKey: string,
  ): Promise<AddWaterResponseDto> {
    const waterRepo = await this.lockDay(manager, userId, dateKey);
    const row = await waterRepo.findOne({
      where: { userId, date: dateKey, delFlag: false },
    });
    const current = row?.amountMl != null ? Math.round(Number(row.amountMl)) : 0;
    const next = current + amountMl;

    if (row) {
      row.amountMl = String(next);
      row.updatedAt = new Date();
      await waterRepo.save(row);
    } else {
      await waterRepo.save(
        waterRepo.create({
          userId,
          date: dateKey,
          amountMl: String(amountMl),
          delFlag: false,
        }),
      );
    }

    return { success: true, todayTotalMl: next } as AddWaterResponseDto;
  }

  /** Held until commit, so two changes at once cannot both start from the same total or both make the row of the day. */
  private async lockDay(manager: EntityManager, userId: number, dateKey: string): Promise<Repository<WaterLogEntity>> {
    await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`water-log:${userId}:${dateKey}`]);
    return manager.withRepository(this.waterRepo);
  }

  async setTodayTotal(userId: number, amountMl: number, tzOffsetMinutes = 0): Promise<AddWaterResponseDto> {
    return this.setDayTotal(userId, localDateKeyNow(tzOffsetMinutes), amountMl, tzOffsetMinutes);
  }

  async setDayTotal(userId: number, date: string, amountMl: number, tzOffsetMinutes = 0): Promise<AddWaterResponseDto> {
    if (amountMl < 0 || amountMl > 20000) {
      throw new BadRequestException("amountMl must be between 0 and 20000");
    }
    const dateKey = resolveClientDateKey(date, tzOffsetMinutes);
    await this.waterRepo.manager.transaction(async (manager) => {
      const waterRepo = await this.lockDay(manager, userId, dateKey);
      const row = await waterRepo.findOne({
        where: { userId, date: dateKey, delFlag: false },
      });

      if (row) {
        row.amountMl = String(amountMl);
        row.updatedAt = new Date();
        await waterRepo.save(row);
      } else {
        await waterRepo.save(
          waterRepo.create({
            userId,
            date: dateKey,
            amountMl: String(amountMl),
            delFlag: false,
          }),
        );
      }
    });

    return { success: true, todayTotalMl: amountMl } as AddWaterResponseDto;
  }

  async history(userId: number, from: string, to: string): Promise<WaterHistoryRowDto[]> {
    const a = from.trim().slice(0, 10);
    const b = to.trim().slice(0, 10);
    if (a > b) {
      throw new BadRequestException("`from` must be on or before `to`");
    }
    const rows = await this.waterRepo.find({
      where: {
        userId,
        delFlag: false,
        date: Between(a, b),
      },
      order: { date: "ASC" },
    });
    return rows.map((r) => ({
      date: r.date,
      amountMl: Math.round(Number(r.amountMl)),
    })) as WaterHistoryRowDto[];
  }
}
