import { Body, Controller, Get, HttpCode, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { getRequestTzOffsetMinutes } from "../common/date/request-tz-offset";
import { AdviceConsentService } from "./advice-consent.service";
import { AdviceService } from "./advice.service";
import { AdviceConsentDto, AdviceQueryDto } from "./dto/advice.dto";

type AuthenticatedRequest = Request & { user: { userId: number } };

@Controller("api/advice")
@UseGuards(JwtAuthGuard)
export class AdviceController {
  constructor(
    private readonly adviceService: AdviceService,
    private readonly consentService: AdviceConsentService,
  ) {}

  @Get("today")
  async today(@Req() req: AuthenticatedRequest, @Query() { language }: AdviceQueryDto) {
    return this.adviceService.today(req.user.userId, language, getRequestTzOffsetMinutes(req));
  }

  /** Takes up to 20 seconds. Goes on when the app stops waiting, so that the answer is there next time. */
  @Post("today")
  @HttpCode(200)
  async generate(@Req() req: AuthenticatedRequest, @Query() { language }: AdviceQueryDto) {
    return this.adviceService.generate(req.user.userId, language, getRequestTzOffsetMinutes(req));
  }

  @Put("consent")
  async consent(@Req() req: AuthenticatedRequest, @Body() { allowed }: AdviceConsentDto) {
    await this.consentService.set(req.user.userId, allowed);
    return { ok: true };
  }
}
