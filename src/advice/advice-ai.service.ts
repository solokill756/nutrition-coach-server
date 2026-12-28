import { Injectable, Logger } from "@nestjs/common";
import { OllamaService } from "../ollama/ollama.service";
import { RAG_CONFIDENCE_THRESHOLD } from "../retrieval/rag-confidence";
import { RetrievalService } from "../retrieval/retrieval.service";
import type { RetrievalResult } from "../retrieval/retrieval.types";
import { type AdviceRejection, checkAdvice } from "./advice-check";
import { type AdviceMessage, type AdvicePromptInput, type AdviceReference, buildAdviceMessages } from "./advice-prompt";
import { buildSecondReaderMessages, saysYes } from "./advice-second-reader";
import type { AiAction } from "./advice-view";
import type { AdviceTopic } from "./types";

export type AdviceAiInput = Omit<AdvicePromptInput, "references">;
export type AdviceAiOutcome =
  | { advice: AiAction }
  | { reason: AdviceRejection | "second_reader" | "not_allowed" | "timeout" | "error" };

type SourceDocument = AdviceReference & { url: string };

/** For the search and both calls of the AI together. */
const ANSWER_TIMEOUT_MS = 20_000;
const SEARCH_TIMEOUT_MS = 4000;
const MAX_REFERENCES = 3;

/** Fixed, so that nothing about the person reaches the search. In English, like the documents. */
const SEARCH_QUESTIONS: Record<AdviceTopic, string> = {
  salt: "Practical ways to eat less salt from noodle soups, seasonings and packaged food",
  saturated_fat: "Practical ways to choose foods with less saturated fat",
  energy: "Easy ways to eat more vegetables with everyday meals",
  weight: "Easy eating habits for everyday meals at home",
  water: "Good times to drink water through the day",
  habit: "Easy ways to eat more vegetables at home",
};

/** `late` when the work takes longer. It is not stopped, but its result, or failure, is ignored. */
async function within<T>(timeoutMs: number, work: Promise<T>, late: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late), timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the AI for an action and returns it only when it passed every check and a second AI call agrees. Never throws. */
@Injectable()
export class AdviceAiService {
  private readonly logger = new Logger(AdviceAiService.name);

  constructor(
    private readonly ollamaService: OllamaService,
    private readonly retrieval: RetrievalService,
  ) {}

  /** `maySend` is asked right before each call, because the person may change something during the search or the first call. */
  async ask(input: AdviceAiInput, maySend: () => Promise<boolean>): Promise<AdviceAiOutcome> {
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
    input: AdviceAiInput, maySend: () => Promise<boolean>, signal: AbortSignal,
  ): Promise<AdviceAiOutcome> {
    const { data, gate, question, language, recent } = input;
    // The documents name foods in words, which advice for a person with an allergy may not.
    const hasAllergy = data.profile.allergies.some((allergy) => allergy.trim() !== "");
    const documents = hasAllergy ? [] : await this.findDocuments(question.topic);
    const send = async (messages: AdviceMessage[]): Promise<{ reply: string } | { reason: "not_allowed" | "timeout" }> => {
      if (!(await maySend())) return { reason: "not_allowed" };
      if (signal.aborted) return { reason: "timeout" };
      return { reply: await this.ollamaService.chat(messages, { sensitive: true, retry: false, signal }) };
    };
    const first = await send(buildAdviceMessages({ ...input, references: documents }));
    if ("reason" in first) return first;
    const { topic, foods, ways } = question;
    const checked = checkAdvice(first.reply, {
      data, gate, topic, foods, ways, language, sourceIds: documents.map(({ id }) => id), recentActions: recent.map(({ action }) => action),
    });
    if (!checked.ok) return { reason: checked.reason };
    const { way, action, codedAction, foodIds, sourceIds } = checked.answer;
    const namedFoods = foods.filter(({ id }) => foodIds.includes(id)).map(({ name }) => name[language]);

    // The word lists cannot see a right way with something harmful added in words they do not know.
    const second = await send(buildSecondReaderMessages({ way: way.text, food: namedFoods[0] ?? null, sentence: codedAction }));
    if ("reason" in second) return second;
    if (!saysYes(second.reply)) return { reason: "second_reader" };
    const sources = documents.filter(({ id }) => sourceIds.includes(id)).map(({ title, url }) => ({ title, url }));
    return { advice: { topic, action, namedFoods, sources } };
  }

  /** Empty when nothing suits or the search is slow or fails: the ways are enough to write from. */
  private async findDocuments(topic: AdviceTopic): Promise<SourceDocument[]> {
    try {
      const found = await within(SEARCH_TIMEOUT_MS, this.search(topic), []);
      const documents = new Map<string, Omit<SourceDocument, "id">>();
      for (const document of found.filter(({ score }) => score >= RAG_CONFIDENCE_THRESHOLD).map(readDocument)) {
        if (document && !documents.has(document.url)) documents.set(document.url, document);
      }
      return [...documents.values()].map((document, index) => ({ id: `S${index + 1}`, ...document }));
    } catch {
      return [];
    }
  }

  private async search(topic: AdviceTopic): Promise<RetrievalResult[]> {
    // Both extra steps would ask an AI and use up the time.
    return this.retrieval.retrieve(SEARCH_QUESTIONS[topic], MAX_REFERENCES, { skipCrossEncoder: true, skipExpansion: true });
  }
}

// The documents are PDFs made from docs/advice-sources. Reading a PDF often joins the lines of this header. When an
// address is followed by anything else, it was split at a line break and is incomplete.
const SOURCE_LINE = /^Source:\s*(https:\S+)(?=\s+Accessed:|[^\S\n]*$)(?:\s+Accessed:\s*\S+)?(?:\s+Topic:\s*\S+)?/m;

/** null unless the text itself names a page of a Japanese government site as its source. */
function readDocument({ title, content }: RetrievalResult): Omit<SourceDocument, "id"> | null {
  const line = SOURCE_LINE.exec(content);
  const url = line && URL.canParse(line[1]) ? new URL(line[1]) : null;
  if (!line || !url?.hostname.endsWith(".go.jp") || url.username || url.password) return null;
  const text = content.replace(line[0], "").trim();
  // The search adds the heading path to the document's title.
  const [name] = title.split(" › ").map((part) => part.trim()).filter(Boolean);
  return name && text ? { title: name, url: url.href, text } : null;
}
