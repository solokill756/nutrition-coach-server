import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { getRequestTzOffsetMinutes } from "../common/date/request-tz-offset";
import { AdviceConsentService } from "./advice-consent.service";
import { AdviceService } from "./advice.service";
import { AdviceConsentDto, AdviceFeedbackDto, AdviceQueryDto } from "./dto/advice.dto";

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

  @Post(":id/feedback")
  async feedback(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() { value }: AdviceFeedbackDto) {
    const adviceId = /^[1-9]\d*$/.test(id) ? Number(id) : NaN;
    // Such an id cannot exist, and Postgres would fail on it.
    if (!Number.isSafeInteger(adviceId)) throw new NotFoundException("Advice not found");
    await this.adviceService.setFeedback(req.user.userId, adviceId, value);
    return { ok: true };
  }

  @Put("consent")
  async consent(@Req() req: AuthenticatedRequest, @Body() { allowed }: AdviceConsentDto) {
    await this.consentService.set(req.user.userId, allowed);
    return { ok: true };
  }
}
