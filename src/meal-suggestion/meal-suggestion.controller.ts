import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { getRequestTzOffsetMinutes } from "../common/date/request-tz-offset";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { EatMealDto, MealSuggestionQueryDto, SelectMealDto } from "./dto/meal-suggestion.dto";
import { MealSuggestionService } from "./meal-suggestion.service";

type AuthenticatedRequest = Request & { user: { userId: number } };

@Controller("api/MealSuggestion")
@UseGuards(JwtAuthGuard)
export class MealSuggestionController {
  constructor(
    private readonly suggestions: MealSuggestionService,
    private readonly dashboardEventBus: DashboardEventBus,
  ) {}

  @Get()
  async get(@Req() req: AuthenticatedRequest, @Query() { language }: MealSuggestionQueryDto) {
    return this.suggestions.get(req.user.userId, new Date(), getRequestTzOffsetMinutes(req), language);
  }

  @Post(":id/select")
  @HttpCode(200)
  async select(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() { key }: SelectMealDto) {
    await this.suggestions.select(req.user.userId, this.parseId(id), key);
    return { ok: true };
  }

  @Post(":id/eat")
  @HttpCode(200)
  async eat(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() { key, requestId }: EatMealDto) {
    const result = await this.suggestions.eat(req.user.userId, this.parseId(id), key, requestId);
    this.dashboardEventBus.emitDiaryChanged(req.user.userId, result.dateKey);
    return result;
  }

  private parseId(id: string): number {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw new BadRequestException({ errorKey: "validation.failed", message: "Please check your input" });
    }
    return Number(id);
  }
}
