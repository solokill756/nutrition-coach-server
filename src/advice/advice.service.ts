import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { localDateKeyNow } from "../common/date/calendar-day-bounds";
import { AdviceAiCallService } from "./advice-ai-call.service";
import { AdviceAiService } from "./advice-ai.service";
import { AdviceConsentService } from "./advice-consent.service";
import { shiftDayKey } from "./advice-amounts";
import { AdviceFactsService } from "./advice-facts.service";
import { adviceGate } from "./advice-gate";
import type { AdviceQuestion } from "./advice-question";
import { AdviceStoreService } from "./advice-store.service";
import {
  type AdviceContext, type AdviceView, adviceView, aiContent, aiState, canShowAi, figuresOnlyView, FULL_DAYS_NEEDED,
  notEnoughDataView, questionNow, recentAdvice, visibleFacts,
} from "./advice-view";
import type { AdviceLanguage } from "./types";

/** An action is not repeated within this many days. */
const ACTION_REST_DAYS = 7;

/** Shows each person one piece of advice a day, written by AI. Without it, only their figures. */
@Injectable()
export class AdviceService {
  private readonly logger = new Logger(AdviceService.name);

  constructor(
    private readonly factsService: AdviceFactsService,
    private readonly consentService: AdviceConsentService,
    private readonly store: AdviceStoreService,
    private readonly calls: AdviceAiCallService,
    private readonly ai: AdviceAiService,
    private readonly config: ConfigService,
  ) {}

  async today(userId: number, language: AdviceLanguage, tzOffsetMinutes: number): Promise<AdviceView> {
    return this.show(await this.load(userId, language, tzOffsetMinutes, localDateKeyNow(tzOffsetMinutes)));
  }

  /** Asks the AI for the advice of today when there is none yet, and answers like `today` whether it worked or not. */
  async generate(userId: number, language: AdviceLanguage, tzOffsetMinutes: number): Promise<AdviceView> {
    // Kept for the whole request, which may pass midnight.
    const dateKey = localDateKeyNow(tzOffsetMinutes);
    const reload = () => this.load(userId, language, tzOffsetMinutes, dateKey);
    const context = await reload();
    const state = aiState(context);
    const question = state === "due" || state === "failed" ? questionNow(context) : null;
    if (!question) return this.show(context);

    const turn = await this.calls.claim(userId, dateKey, language, context.data.diaryKey, context.aiCalls.used);
    if (turn !== null) {
      await this.writeWithAi(context, question, reload);
      // If this fails, the turn runs out by itself.
      await this.orLog(this.calls.release(userId, dateKey, turn));
    }
    return this.show(await reload());
  }

  private async writeWithAi(
    context: AdviceContext, question: AdviceQuestion, reload: () => Promise<AdviceContext>,
  ): Promise<void> {
    const { userId, language, dateKey, data, gate, stored } = context;
    // The AI takes seconds, and the person may change something meanwhile.
    const isStillAllowed = async () => {
      const current = await reload();
      return current.aiEnabled && current.consent === true && current.gate.aiAllowed
        && current.data.profileKey === data.profileKey;
    };
    const recent = recentAdvice(stored.filter((advice) => advice.dateKey < dateKey));
    const answer = await this.ai.ask({ data, gate, question, language, recent }, isStillAllowed);
    if ("reason" in answer) return;
    const { advice } = answer;
    await this.orLog((async () => {
      if (!(await isStillAllowed())) return;
      await this.store.insertAi(userId, dateKey, language, {
        topic: advice.topic,
        content: aiContent(advice, data, language),
        diaryKey: data.diaryKey,
        profileKey: data.profileKey,
      });
    })());
  }

  /** There are still figures to show when this fails. The error itself may hold the advice text, so it is not logged. */
  private async orLog(work: Promise<void>): Promise<void> {
    try {
      await work;
    } catch {
      this.logger.warn("[ADVICE-AI] reason=save_failed");
    }
  }

  private async load(
    userId: number, language: AdviceLanguage, tzOffsetMinutes: number, dateKey: string,
  ): Promise<AdviceContext> {
    const [data, consent, stored, aiCalls] = await Promise.all([
      this.factsService.load(userId, dateKey, tzOffsetMinutes),
      this.consentService.get(userId),
      this.store.recent(userId, shiftDayKey(dateKey, -ACTION_REST_DAYS)),
      this.calls.get(userId, dateKey),
    ]);
    const gate = adviceGate(data.profile);
    return {
      userId, language, dateKey, data: { ...data, facts: visibleFacts(data.facts, gate) }, gate, consent, stored, aiCalls,
      aiEnabled: this.config.get<string>("ADVICE_AI_ENABLED")?.trim().toLowerCase() === "true",
    };
  }

  private show(context: AdviceContext): AdviceView {
    if (context.gate.mode === "figures_only") return figuresOnlyView(context);
    if (context.data.fullDays < FULL_DAYS_NEEDED) return notEnoughDataView(context);
    const advice = context.stored.find((candidate) => canShowAi(candidate, context));
    return advice ? adviceView(context, advice) : figuresOnlyView(context);
  }
}
