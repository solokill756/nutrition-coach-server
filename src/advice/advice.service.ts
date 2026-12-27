import { Injectable, NotFoundException } from "@nestjs/common";
import { localDateKeyNow } from "../common/date/calendar-day-bounds";
import { AdviceConsentService } from "./advice-consent.service";
import { shiftDayKey } from "./advice-amounts";
import { AdviceFactsService } from "./advice-facts.service";
import { adviceGate } from "./advice-gate";
import { AdviceStoreService } from "./advice-store.service";
import {
  adviceContent, type AdviceContent, type AdviceContext, type AdviceFeedback, type AdviceView, adviceView, canShowAi,
  figuresOnlyView, FULL_DAYS_NEEDED, notEnoughDataView, type StoredAdvice, visibleFacts,
} from "./advice-view";
import { buildFixedAdvice, pickFixedAdvice, type RecentAdvice, REJECTED_DAYS, usableTopics } from "./fixed-advice";
import { FIXED_COPY } from "./fixed-copy";
import type { AdviceLanguage } from "./types";

const adviceNotFound = () =>
  new NotFoundException({ errorKey: "advice.errors.notFound", message: "Advice not found" });

/** Shows each person one piece of advice a day. */
@Injectable()
export class AdviceService {
  constructor(
    private readonly factsService: AdviceFactsService,
    private readonly consentService: AdviceConsentService,
    private readonly store: AdviceStoreService,
  ) {}

  /** Today's advice. Answers 404 for a deleted account. */
  async today(userId: number, language: AdviceLanguage, tzOffsetMinutes: number): Promise<AdviceView> {
    return this.show(await this.load(userId, language, tzOffsetMinutes));
  }

  async setFeedback(userId: number, adviceId: number, value: AdviceFeedback): Promise<void> {
    if (!(await this.store.setFeedback(userId, adviceId, value))) throw adviceNotFound();
  }

  private async load(userId: number, language: AdviceLanguage, tzOffsetMinutes: number): Promise<AdviceContext> {
    const dateKey = localDateKeyNow(tzOffsetMinutes);
    const [data, consent, stored] = await Promise.all([
      this.factsService.load(userId, dateKey, tzOffsetMinutes),
      this.consentService.get(userId),
      this.store.recent(userId, shiftDayKey(dateKey, -REJECTED_DAYS)),
    ]);
    const gate = adviceGate(data.profile);
    return { userId, language, dateKey, data: { ...data, facts: visibleFacts(data.facts, gate) }, gate, consent, stored };
  }

  private async show(context: AdviceContext): Promise<AdviceView> {
    if (context.gate.mode === "figures_only") return figuresOnlyView(context);
    if (context.data.fullDays < FULL_DAYS_NEEDED) return notEnoughDataView(context);
    const ai = context.stored.find((advice) => canShowAi(advice, context));
    return ai ? adviceView(context, ai) : this.showPrepared(context);
  }

  /** Keeps the action chosen earlier today, with current figures, for as long as its topic may be shown. */
  private async showPrepared(context: AdviceContext): Promise<AdviceView> {
    const { userId, language, dateKey, data, gate, stored } = context;
    const todays = stored.filter((advice) => advice.origin === "fixed" && advice.dateKey === dateKey);
    const saved = todays.find((advice) => advice.language === language);
    const kept = saved && rebuild(saved, context);
    if (saved && kept) return kept;

    // The same action in another language comes first, so that changing the language does not change the advice.
    const other = todays.find((advice) => canKeep(advice, context));
    const recent = toRecent(stored);
    const { topic, actionKey, ...text } = other
      ? buildFixedAdvice(other.topic, other.actionKey!, data, language)
      : pickFixedAdvice(usableTopics(gate, data, recent, dateKey), data, recent, language, dateKey);
    const content = adviceContent({ topic, ...text }, data, language);
    const advice = { topic, actionKey, content, diaryKey: data.diaryKey, profileKey: data.profileKey };
    const view = (id: number | null) => adviceView(context, { id, origin: "fixed", topic, content, feedback: null });

    if (saved) {
      const replaced = await this.store.replaceFixed(saved, { ...advice, content: { ...content, earlier: earlierOf(saved) } });
      if (replaced) return view(saved.id);
    } else {
      const id = await this.store.insertFixed(userId, dateKey, language, advice);
      if (id !== null) return view(id);
    }

    // Another request wrote first, or the account was deleted meanwhile.
    const current = (await this.store.recent(userId, dateKey)).find((row) =>
      row.origin === "fixed" && row.dateKey === dateKey && row.language === language);
    if (!current) throw adviceNotFound();
    // The other request may have read an older profile. Its advice is then not for now, so this one is shown unsaved.
    return rebuild(current, context) ?? view(null);
  }
}

/** Ignores the recent days: an action already shown today stays, also when it was rejected. */
function canKeep({ topic, actionKey }: StoredAdvice, { gate, data, dateKey }: AdviceContext): boolean {
  return actionKey !== null && usableTopics(gate, data, [], dateKey).includes(topic)
    && Object.keys(FIXED_COPY[topic].actions).includes(actionKey);
}

function rebuild(saved: StoredAdvice, context: AdviceContext): AdviceView | null {
  if (!canKeep(saved, context)) return null;
  const { data, language } = context;
  const content = adviceContent(buildFixedAdvice(saved.topic, saved.actionKey!, data, language), data, language);
  return adviceView(context, { ...saved, content });
}

/** What the row held today, so that a rejected or recent action is still known after its topic changed. */
function earlierOf({ topic, actionKey, content, feedback }: StoredAdvice): AdviceContent["earlier"] {
  const earlier = content.earlier ?? [];
  const before = earlier.find((advice) => advice.actionKey === actionKey);
  return [
    ...earlier.filter((advice) => advice !== before),
    { topic, actionKey, action: content.action, feedback: feedback ?? before?.feedback ?? null },
  ];
}

const toRecent = (stored: StoredAdvice[]): RecentAdvice[] =>
  stored.flatMap(({ dateKey, topic, actionKey, feedback, content }) => [
    { dateKey, topic, actionKey, action: content.action, feedback },
    ...(content.earlier ?? []).map((advice) => ({ dateKey, ...advice })),
  ]);
