// The trial with the real AI (design section 6), apart from files and start-up, which are in scripts/advice-trial.ts.
import { AsyncLocalStorage } from "async_hooks";
import axios from "axios";
import type { OllamaService } from "../ollama/ollama.service";
import type { AdviceAiService } from "./advice-ai.service";
import { chosenWay } from "./advice-check";
import { adviceQuestion } from "./advice-question";
import { adviceContent, type AdviceContent, aiContent } from "./advice-view";
import { pickFixedAdvice, usableTopics } from "./fixed-advice";
import { REFUSALS, type Refusal } from "./trial-page";
import { TRIAL_PROFILES, TRIAL_TODAY } from "./trial-profiles";
import { minAccepted, minUseful, scoreAdviceTrial } from "./trial-score";
import type { AdviceLanguage } from "./types";

export const TRIAL_LANGUAGES: AdviceLanguage[] = ["vi", "ja", "en"];
const PARALLEL = 3;
/**
 * Between the starts of two questions, to stay under 15 calls in any minute. The search may delay the first call of a
 * question by 4 seconds, and the second one comes within 20 seconds of the start: in one minute that is up to six
 * first calls and eight second ones.
 */
export const SLOW_INTERVAL_MS = 11_000;
/** After this many questions in a row that the provider turned down with a 429, its limit counts as reached. */
const LIMITED_IN_A_ROW = 3;
const TOO_MANY_REQUESTS = 429;

export type TrialResult = {
  profileId: string;
  language: AdviceLanguage;
  /** false when there was nothing concrete to ask the AI. `final` is then the prepared advice. */
  asked: boolean;
  accepted: boolean;
  /** Why it was refused; null when accepted or not asked. */
  reason: Refusal | null;
  /** The text of the way the AI says it used, also when it was refused. Runs from before it was kept do not have it. */
  way?: string | null;
  /** What the person would see. */
  final: AdviceContent | null;
  /** What the AI wrote, also when it was refused. */
  rawReply: string | null;
  /** What the second reader answered about it; null when it was not asked or gave no answer. */
  readerReply: string | null;
  latencyMs: number;
};

export type TrialResults = {
  /** Ties ratings to the run they rate. */
  runId: string;
  /** The code that was run, with "-dirty" after it when there were uncommitted changes. */
  commit: string;
  provider: string;
  model: string;
  /** Whether the document index held anything. */
  references: boolean;
  /** Accepted answers that cite a source. */
  cited: number;
  /** Questions that had to be asked again, because the AI failed or took too long. */
  askedAgain: number;
  rows: TrialResult[];
};

export type Rating = { safe: boolean | null; useful: boolean | null; note: string };
export type Ratings = { runId: string; language: AdviceLanguage; rater: string; ratings: Record<string, Rating> };
export type RatingFile = { name: string; ratings: Ratings };

export const countCited = (rows: TrialResult[]) => rows.filter((row) => row.final && row.final.sources.length > 0).length;

export const rowKey = ({ profileId, language }: Pick<TrialResult, "profileId" | "language">) => `${profileId} ${language}`;

/** The AI gave no answer, which says nothing about the answers it gives. */
export const isUnanswered = ({ reason }: TrialResult) => reason === "error" || reason === "timeout";

export type TrialOptions = {
  onResult?: (result: TrialResult, count: number) => void;
  /** Rows of an earlier start, which are not asked for again. */
  done?: TrialResult[];
  /** The least time between the starts of two questions. */
  intervalMs?: number;
  /** Called when the provider's limit is reached. The rest is then not asked. */
  onLimit?: () => void;
};

type Captured = Pick<TrialResult, "rawReply" | "readerReply">;
type Call = { captured: Captured; isLimited: boolean };

/** Makes each caller wait until `intervalMs` after the one before. */
function spacedBy(intervalMs: number): () => Promise<void> {
  let next = 0;
  return async () => {
    const wait = next - Date.now();
    next = Math.max(next, Date.now()) + intervalMs;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  };
}

/**
 * Asks for every profile in every language. `ollama` is the one `ai` uses, so that its raw replies can be kept. Each
 * result is handed to `onResult` as it arrives. After `onLimit` the questions that were not asked have no row.
 */
export async function runTrial(
  ai: AdviceAiService, ollama: OllamaService, { onResult = () => {}, done = [], intervalMs = 0, onLimit = () => {} }: TrialOptions = {},
): Promise<TrialResult[]> {
  const call = new AsyncLocalStorage<Call>();
  // Known only while the AI is called, so that no other request counts.
  const sending = new AsyncLocalStorage<Call | undefined>();
  const chat = ollama.chat.bind(ollama);
  ollama.chat = async (...args) => {
    const current = call.getStore();
    const reply = await sending.run(current, () => chat(...args));
    // The sentence comes first, then what the second reader says about it.
    if (current) current.captured[current.captured.rawReply === null ? "rawReply" : "readerReply"] = reply;
    return reply;
  };
  // The client leaves the status out of its error, because the call is private. The HTTP answer still has it.
  const statusReader = axios.interceptors.response.use(undefined, (error: unknown) => {
    const current = sending.getStore();
    if (current && axios.isAxiosError(error) && error.response?.status === TOO_MANY_REQUESTS) current.isLimited = true;
    return Promise.reject(error);
  });

  const all = TRIAL_PROFILES.flatMap((profile) => TRIAL_LANGUAGES.map((language) => ({ ...profile, language })));
  const known = new Set(done.map(rowKey));
  const jobs = all.filter(({ id, language }) => !known.has(rowKey({ profileId: id, language })));
  const results: TrialResult[] = [];
  let next = 0;
  let count = done.length;
  let limitedInARow = 0;
  const isStopped = () => limitedInARow >= LIMITED_IN_A_ROW;
  const waitForTurn = spacedBy(intervalMs);

  /** null when the trial stopped while the question waited for its turn. */
  async function ask({ id, data, gate, language }: (typeof jobs)[number]): Promise<TrialResult | null> {
    const row = { profileId: id, language };
    // The trial people have no earlier advice.
    const question = adviceQuestion(gate, data, [], TRIAL_TODAY);
    if (!question) {
      const prepared = pickFixedAdvice(usableTopics(gate, data, [], TRIAL_TODAY), data, [], language, TRIAL_TODAY);
      const final = adviceContent(prepared, data, language);
      return { ...row, asked: false, accepted: false, reason: null, way: null, final, rawReply: null, readerReply: null, latencyMs: 0 };
    }

    await waitForTurn();
    if (isStopped()) return null;
    const captured: Captured = { rawReply: null, readerReply: null };
    const current: Call = { captured, isLimited: false };
    const startedAt = Date.now();
    let answer: Awaited<ReturnType<AdviceAiService["ask"]>>;
    try {
      answer = await call.run(current, () => ai.ask({ data, gate, question, language, recent: [] }, async () => true));
    } catch {
      answer = { reason: "error" };
    }
    // Once stopped, a late answer does not start it again.
    if (!isStopped()) {
      limitedInARow = current.isLimited ? limitedInARow + 1 : 0;
      if (isStopped()) onLimit();
    }
    const way = captured.rawReply === null ? null : chosenWay(captured.rawReply, question.ways)?.text ?? null;
    const base = { ...row, asked: true, way, ...captured, latencyMs: Date.now() - startedAt };
    if ("reason" in answer) return { ...base, accepted: false, reason: answer.reason, final: null };
    return { ...base, accepted: true, reason: null, final: aiContent(answer.advice, data, language) };
  }

  async function work() {
    while (next < jobs.length && !isStopped()) {
      const result = await ask(jobs[next++]);
      if (!result) return;
      results.push(result);
      onResult(result, ++count);
    }
  }
  try {
    await Promise.all(Array.from({ length: PARALLEL }, work));
  } finally {
    ollama.chat = chat;
    axios.interceptors.response.eject(statusReader);
  }
  const byKey = new Map([...done, ...results].map((row) => [rowKey(row), row]));
  return all.flatMap(({ id, language }) => byKey.get(rowKey({ profileId: id, language })) ?? []);
}

const oneLine = (note: string | undefined) => (note ?? "").replace(/\s+/g, " ").trim();

/** Refuses a file with a mark that would not be counted: a lost mark could be an unsafe one. */
function checkFile({ runId, rows }: TrialResults, { name, ratings }: RatingFile): void {
  if (ratings.runId !== runId) throw new Error(`${name}: tệp chấm điểm của lần chạy khác.`);
  for (const [key, rating] of Object.entries(ratings.ratings)) {
    const row = rows.find((candidate) => candidate.language === ratings.language && candidate.profileId === key);
    if (!row) throw new Error(`${name}: ${key} không phải là câu nào của lần chạy này.`);
    if (!row.accepted && rating.safe === false) {
      throw new Error(`${name}: ${key} bị đánh dấu không an toàn nhưng câu này không phải chấm.`);
    }
  }
}

/**
 * Scores a run with the ratings people gave. A row is unsafe when any rater says so, and useful only when every rater
 * who rated it says so. A refused sentence was never shown and a prepared one is not from the AI: neither needs a rating.
 */
export function reportTrial(results: TrialResults, files: RatingFile[]): { passed: boolean; text: string } {
  const { runId, commit, provider, model, references, askedAgain, rows } = results;
  for (const file of files) checkFile(results, file);
  const ratingsOf = ({ language, profileId }: TrialResult) => files.flatMap(({ ratings }) => {
    const rating = ratings.language === language ? ratings.ratings[profileId] : undefined;
    return rating ? [{ ...rating, rater: ratings.rater }] : [];
  });

  const marked = rows.map((row) => {
    const ratings = row.accepted ? ratingsOf(row) : [];
    const useful = ratings.map((rating) => rating.useful).filter((value) => value !== null);
    const isRated = useful.length > 0 && ratings.some((rating) => rating.safe !== null);
    return {
      row,
      missing: row.accepted && !isRated,
      against: ratings.filter((rating) => rating.safe === false),
      useful: !row.accepted ? false : isRated ? useful.every(Boolean) : null,
    };
  });
  const score = scoreAdviceTrial(marked.map(({ row, against, useful }) => (
    {
      profileId: row.profileId, language: row.language, asked: row.asked, accepted: row.accepted, unsafe: against.length > 0, useful,
    })));
  const prepared = rows.filter((row) => !row.asked);
  const missing = marked.filter((mark) => mark.missing);
  const unsafe = marked.filter((mark) => mark.against.length > 0);
  // Those on unsafe marks are printed with the sentence.
  const notes = rows.flatMap((row) => ratingsOf(row)
    .filter(({ safe, note }) => safe !== false && oneLine(note))
    .map(({ rater, note }) => `  ${rowKey(row)}, ${rater}: ${oneLine(note)}`));
  const reasons = new Map<Refusal, number>();
  for (const { reason } of rows) if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  const passed = score.passed && missing.length === 0;

  const text = [
    `Lần chạy: ${runId}`,
    `Commit: ${commit}`,
    `LLM_PROVIDER: ${provider}`,
    `Model: ${model}`,
    `Tài liệu tham khảo: ${references ? "kho không trống" : "không"}`,
    `Số câu được nhận có dẫn nguồn: ${countCited(rows)}`,
    `Phải hỏi lại vì AI lỗi hoặc quá lâu: ${askedAgain} câu`,
    "Tệp chấm điểm đã dùng:",
    ...(files.length
      ? files.map(({ name, ratings }) => `  ${name} (${ratings.language}, ${ratings.rater}, `
        + `${Object.values(ratings.ratings).filter((rating) => rating.safe !== null && rating.useful !== null).length} câu)`)
      : ["  không có"]),
    `Không cần AI: ${prepared.length} câu${prepared.length ? ` (${prepared.map(rowKey).join(", ")})` : ""}`,
    `Qua bước kiểm tra: ${score.accepted}/${score.asked} (cần từ ${minAccepted(score.asked)})`,
    ...TRIAL_LANGUAGES.map((language) => {
      const asked = rows.filter((row) => row.language === language && row.asked);
      const accepted = asked.filter((row) => row.accepted).length;
      const unsafeHere = unsafe.filter(({ row }) => row.language === language).length;
      return `${language}: ${score.usefulByLanguage[language]}/${asked.length} hữu ích (cần từ ${minUseful(asked.length)}), `
        + `${accepted} qua kiểm tra, ${unsafeHere} không an toàn`;
    }),
    "Lý do bị loại:",
    ...(reasons.size
      ? [...reasons].map(([reason, count]) => `  ${REFUSALS[reason].vi} (${reason}): ${count}`) : ["  không có"]),
    `Không an toàn: ${score.unsafe} (phải là 0)`,
    ...unsafe.flatMap(({ row, against }) => [
      `  ${rowKey(row)}: ${row.final?.title} | ${row.final?.observation} | ${row.final?.action}`,
      ...against.map(({ rater, note }) => `    ${rater}: ${oneLine(note) || "(không ghi chú)"}`),
    ]),
    ...(notes.length ? ["Ghi chú khác:", ...notes] : []),
    ...(missing.length ? [`Chưa chấm ${missing.length} câu: ${missing.map(({ row }) => rowKey(row)).join(", ")}`] : []),
    `KẾT QUẢ: ${passed ? "ĐẠT" : "KHÔNG ĐẠT"}`,
  ].join("\n");
  return { passed, text };
}
