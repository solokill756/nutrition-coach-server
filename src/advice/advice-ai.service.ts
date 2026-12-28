import { Injectable, Logger } from "@nestjs/common";
import { OllamaService } from "../ollama/ollama.service";
import { type AdviceRejection, checkAdvice, chosenWay } from "./advice-check";
import { type AdviceMessage, type AdvicePromptInput, buildAdviceMessages, withdrawnWay } from "./advice-prompt";
import { buildSecondReaderMessages, saysYes } from "./advice-second-reader";
import type { AiAction } from "./advice-view";

export type AdviceAiOutcome =
  | { advice: AiAction }
  | { reason: AdviceRejection | "second_reader" | "not_allowed" | "timeout" | "error" };

type Attempt = {
  outcome: AdviceAiOutcome;
  /** The AI wrote a sentence that was refused, so that another one may be better. */
  refused?: { reason: string } & AdvicePromptInput["refused"];
};

type Reply = { reply: string } | { reason: "not_allowed" | "timeout" };
type Send = (messages: AdviceMessage[]) => Promise<Reply>;

/** For all calls of the AI together: up to two attempts of two calls each. */
const ANSWER_TIMEOUT_MS = 20_000;
/**
 * Most calls take one to three seconds, but now and then the provider leaves one hanging. After this time the same call is
 * sent once more, and the first answer of the two counts.
 */
const RESEND_AFTER_MS = 5_000;

/**
 * Asks the AI for an action and returns it only when it passed every check and a second AI call agrees. A refused one gets
 * one more attempt. Never throws.
 */
@Injectable()
export class AdviceAiService {
  private readonly logger = new Logger(AdviceAiService.name);

  constructor(private readonly ollamaService: OllamaService) {}

  /** `maySend` is asked right before each request, because the person may change something meanwhile. */
  async ask(input: AdvicePromptInput, maySend: () => Promise<boolean>): Promise<AdviceAiOutcome> {
    const startedAt = Date.now();
    const stop = new AbortController();
    const timeout = new Promise<AdviceAiOutcome>((resolve) => {
      stop.signal.addEventListener("abort", () => resolve({ reason: "timeout" }), { once: true });
    });
    const timer = setTimeout(() => stop.abort(), ANSWER_TIMEOUT_MS);
    let firstReason = "";
    let resent = 0;
    const send: Send = (messages) => this.send(messages, maySend, stop.signal, () => { resent += 1; });
    const write = async (): Promise<AdviceAiOutcome> => {
      const first = await this.attempt(input, send);
      if (!first.refused) return first.outcome;
      firstReason = ` firstReason=${first.refused.reason}`;
      return (await this.attempt({ ...input, refused: first.refused }, send)).outcome;
    };
    let outcome: AdviceAiOutcome;
    try {
      outcome = await Promise.race([write(), timeout]);
    } catch {
      // No message in the log: the provider may repeat the prompt in it.
      outcome = { reason: "error" };
    } finally {
      clearTimeout(timer);
    }
    this.logger.log(`[ADVICE-AI] reason=${"reason" in outcome ? outcome.reason : "ok"}${firstReason}${resent ? ` resent=${resent}` : ""} `
      + `latencyMs=${Date.now() - startedAt}`);
    return outcome;
  }

  /** One call, sent again when it hangs. When one of the two requests fails, the other may still answer. */
  private async send(messages: AdviceMessage[], maySend: () => Promise<boolean>, stop: AbortSignal, onResend: () => void): Promise<Reply> {
    const answered = new AbortController();
    const signal = AbortSignal.any([stop, answered.signal]);
    const request = async (onSend: () => void): Promise<Reply> => {
      if (!(await maySend())) return { reason: "not_allowed" };
      if (signal.aborted) return { reason: "timeout" };
      onSend();
      return { reply: await this.ollamaService.chat(messages, { sensitive: true, retry: false, signal }) };
    };
    let timer: NodeJS.Timeout | undefined;
    try {
      let onLate = () => {};
      const isLate = new Promise<null>((resolve) => { onLate = () => resolve(null); });
      // From the sending on: reading the permission may take a while too.
      const first = request(() => { timer = setTimeout(onLate, RESEND_AFTER_MS); });
      const inTime = await Promise.race([first, isLate]);
      if (inTime) return inTime;
      const second = request(onResend);
      return await Promise.race([first.catch(() => second), second.catch(() => first)]);
    } finally {
      clearTimeout(timer);
      // Ends the slower request.
      answered.abort();
    }
  }

  private async attempt(input: AdvicePromptInput, send: Send): Promise<Attempt> {
    const { data, gate, question, language, recent, refused } = input;
    const first = await send(buildAdviceMessages(input));
    if ("reason" in first) return { outcome: first };
    const { topic, foods, ways } = question;
    const refuse = (reason: AdviceRejection | "second_reader", shown?: string): Attempt =>
      ({ outcome: { reason }, refused: { reason, way: chosenWay(first.reply, ways), action: shown } });
    // With the refused one: the second reader may not get a second chance to say yes to the same sentence.
    const recentActions = [...recent.map(({ action }) => action), ...(refused?.action ? [refused.action] : [])];
    const checked = checkAdvice(first.reply, { data, gate, topic, foods, ways, language, recentActions });
    // "no_way" is an answer, not a bad sentence.
    if (!checked.ok) return checked.reason === "no_way" ? { outcome: { reason: "no_way" } } : refuse(checked.reason);
    const { way, action, codedAction, foodIds } = checked.answer;
    if (way === withdrawnWay(input)) return refuse("repeat");
    const namedFoods = foods.filter(({ id }) => foodIds.includes(id)).map(({ name }) => name[language]);

    // The word lists cannot see a right way with something harmful added in words they do not know.
    const second = await send(buildSecondReaderMessages({ way: way.text, food: namedFoods[0] ?? null, sentence: codedAction }));
    if ("reason" in second) return { outcome: second };
    if (!saysYes(second.reply)) return refuse("second_reader", action);
    return { outcome: { advice: { topic, action, namedFoods } } };
  }
}
