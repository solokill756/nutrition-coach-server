import { BadRequestException, Body, Controller, DefaultValuePipe, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CreateLogFoodDto } from "./dto/create-log-food.dto";
import { UpdateLogFoodDto } from "./dto/update-log-food.dto";
import { CopyLogFoodDto } from "./dto/copy-log-food.dto";
import { LogFoodService } from "./log-food.service";
import { getRequestTzOffsetMinutes } from "../common/date/request-tz-offset";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { localDateKeyFromInstant, resolveClientDateKey } from "../common/date/calendar-day-bounds";

@Controller("api/LogFood")
@UseGuards(JwtAuthGuard)
export class LogFoodController {
  constructor(
    private readonly logFoodService: LogFoodService,
    private readonly dashboardEventBus: DashboardEventBus,
  ) {}

  @Post()
  async create(@Req() req: Request & { user: { userId: number } }, @Body() body: CreateLogFoodDto) {
    const result = await this.logFoodService.create(req.user.userId, body);
    const dateKey = resolveClientDateKey(body.loggedOn, getRequestTzOffsetMinutes(req));
    this.dashboardEventBus.emitDiaryChanged(req.user.userId, dateKey);
    return result;
  }

  @Post("copy")
  async copy(@Req() req: Request & { user: { userId: number } }, @Body() body: CopyLogFoodDto) {
    const result = await this.logFoodService.copy(req.user.userId, body);
    this.dashboardEventBus.emitDiaryChanged(req.user.userId, body.loggedOn);
    return result;
  }

  @Patch(":id")
  async update(
    @Req() req: Request & { user: { userId: number } },
    @Param("id") id: string,
    @Body() body: UpdateLogFoodDto,
  ) {
    const item = await this.logFoodService.update(req.user.userId, this.parseId(id), body);
    this.emitEntryDay(req, new Date(item.loggedAt as string));
    return item;
  }

  @Get()
  async list(
    @Req() req: Request & { user: { userId: number } },
    @Query("startDate") startDate: string,
    @Query("endDate") endDate: string,
    @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query("pageSize", new DefaultValuePipe(500), ParseIntPipe) pageSize: number,
    @Query("includeQuickAdd") includeQuickAdd?: string,
  ) {
    const start = startDate?.trim() || new Date().toISOString().slice(0, 10);
    const end = endDate?.trim() || start;
    const shouldIncludeQuickAdd = String(includeQuickAdd ?? "").toLowerCase() === "true";
    return this.logFoodService.list(
      req.user.userId,
      start,
      end,
      page,
      pageSize,
      shouldIncludeQuickAdd,
      getRequestTzOffsetMinutes(req),
    );
  }

  @Delete(":id")
  async remove(@Req() req: Request & { user: { userId: number } }, @Param("id") id: string) {
    const loggedAt = await this.logFoodService.softDelete(req.user.userId, this.parseId(id));
    this.emitEntryDay(req, loggedAt);
    return { ok: true };
  }

  private parseId(id: string): number {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw new BadRequestException({ errorKey: "validation.failed", message: "Please check your input" });
    }
    return Number(id);
  }

  private emitEntryDay(req: Request & { user: { userId: number } }, loggedAt: Date): void {
    const dateKey = localDateKeyFromInstant(loggedAt, getRequestTzOffsetMinutes(req));
    this.dashboardEventBus.emitDiaryChanged(req.user.userId, dateKey);
  }
}
