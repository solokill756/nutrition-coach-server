import { Injectable, Logger } from "@nestjs/common";
import { OllamaService } from "../ollama/ollama.service";
import { type AdviceRejection, checkAdvice } from "./advice-check";
import { type AdviceMessage, type AdvicePromptInput, buildAdviceMessages } from "./advice-prompt";
import { buildSecondReaderMessages, saysYes } from "./advice-second-reader";
import type { AiAction } from "./advice-view";

export type AdviceAiOutcome =
  | { advice: AiAction }
  | { reason: AdviceRejection | "second_reader" | "not_allowed" | "timeout" | "error" };

/** For both calls of the AI together. */
const ANSWER_TIMEOUT_MS = 20_000;

/** Asks the AI for an action and returns it only when it passed every check and a second AI call agrees. Never throws. */
@Injectable()
export class AdviceAiService {
  private readonly logger = new Logger(AdviceAiService.name);

  constructor(private readonly ollamaService: OllamaService) {}

  /** `maySend` is asked right before each call, because the person may change something during the first call. */
  async ask(input: AdvicePromptInput, maySend: () => Promise<boolean>): Promise<AdviceAiOutcome> {
    const startedAt = Date.now();
    const stop = new AbortController();
    const timeout = new Promise<AdviceAiOutcome>((resolve) => {
      stop.signal.addEventListener("abort", () => resolve({ reason: "timeout" }), { once: true });
    });
    const timer = setTimeout(() => stop.abort(), ANSWER_TIMEOUT_MS);
    let outcome: AdviceAiOutcome;
    try {
      outcome = await Promise.race([this.write(input, maySend, stop.signal), timeout]);
    } catch {
      // No message in the log: the provider may repeat the prompt in it.
      outcome = { reason: "error" };
    } finally {
      clearTimeout(timer);
    }
    this.logger.log(`[ADVICE-AI] reason=${"reason" in outcome ? outcome.reason : "ok"} latencyMs=${Date.now() - startedAt}`);
    return outcome;
  }

  private async write(
    input: AdvicePromptInput, maySend: () => Promise<boolean>, signal: AbortSignal,
  ): Promise<AdviceAiOutcome> {
    const { data, gate, question, language, recent } = input;
    const send = async (messages: AdviceMessage[]): Promise<{ reply: string } | { reason: "not_allowed" | "timeout" }> => {
      if (!(await maySend())) return { reason: "not_allowed" };
      if (signal.aborted) return { reason: "timeout" };
      return { reply: await this.ollamaService.chat(messages, { sensitive: true, retry: false, signal }) };
    };
    const first = await send(buildAdviceMessages(input));
    if ("reason" in first) return first;
    const { topic, foods, ways } = question;
    const checked = checkAdvice(first.reply, {
      data, gate, topic, foods, ways, language, recentActions: recent.map(({ action }) => action),
    });
    if (!checked.ok) return { reason: checked.reason };
    const { way, action, codedAction, foodIds } = checked.answer;
    const namedFoods = foods.filter(({ id }) => foodIds.includes(id)).map(({ name }) => name[language]);

    // The word lists cannot see a right way with something harmful added in words they do not know.
    const second = await send(buildSecondReaderMessages({ way: way.text, food: namedFoods[0] ?? null, sentence: codedAction }));
    if ("reason" in second) return second;
    if (!saysYes(second.reply)) return { reason: "second_reader" };
    return { advice: { topic, action, namedFoods } };
  }
}
