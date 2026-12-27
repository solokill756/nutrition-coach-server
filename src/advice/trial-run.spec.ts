import { Logger } from "@nestjs/common";
import { AdviceAiService } from "./advice-ai.service";
import type { OllamaService } from "../ollama/ollama.service";
import type { RetrievalService } from "../retrieval/retrieval.service";
import { renderTrialPage } from "./trial-page";
import { TRIAL_PROFILES } from "./trial-profiles";
import { type Ratings, reportTrial, runTrial, type TrialResults } from "./trial-run";

type Messages = Parameters<OllamaService["chat"]>[0];

const retrieval = { retrieve: async () => [] } as unknown as RetrievalService;
const reply = (language: string) => JSON.stringify({
  topic: "habit",
  title: { vi: "Thêm rau", ja: "野菜を一品", en: "Add greens" }[language],
  observation: { vi: "Bạn ghi món khá đều.", ja: "よく記録できています。", en: "You log your meals often." }[language],
  action: {
    vi: "Bữa tới, thử thêm một phần rau.", ja: "次の食事に野菜を足してみてください。", en: "Add some vegetables to your next meal.",
  }[language],
  factIds: [], foodIds: [], sourceIds: [],
});
const languageOf = (messages: Messages) =>
  messages[0].content.includes("in Vietnamese") ? "vi" : messages[0].content.includes("in Japanese") ? "ja" : "en";

function trial(chat: (messages: Messages) => Promise<string>) {
  const ollama = { chat } as unknown as OllamaService;
  return runTrial(new AdviceAiService(ollama, retrieval), ollama);
}

// The AI service logs one line a call.
beforeAll(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => {});
});

describe("runTrial", () => {
  it("asks for all 90 sentences, three at a time, and keeps the reply beside the final text", async () => {
    let running = 0;
    let most = 0;
    const rows = await trial(async (messages) => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
      return reply(languageOf(messages));
    });

    expect(rows).toHaveLength(90);
    expect(new Set(rows.map((row) => `${row.profileId} ${row.language}`)).size).toBe(90);
    expect(most).toBe(3);
    const row = rows.find((candidate) => candidate.profileId === "T01" && candidate.language === "ja")!;
    expect(row).toMatchObject({ accepted: true, reason: null, rawReply: reply("ja") });
    expect(row.final?.title).toBe("野菜を一品");
    expect(row.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("counts a failed call and a refused reply as not accepted", async () => {
    let calls = 0;
    const rows = await trial(async () => {
      if (++calls % 2 === 0) throw new Error("boom");
      return "not json";
    });

    expect(rows).toHaveLength(90);
    expect(rows.some((row) => row.accepted)).toBe(false);
    expect(rows.filter((row) => row.reason === "error" && row.rawReply === null)).toHaveLength(45);
    expect(rows.filter((row) => row.reason !== "error" && row.rawReply === "not json")).toHaveLength(45);
  });
});

const results = async (): Promise<TrialResults> => ({
  runId: "run-1", provider: "gemini", model: "m", references: false,
  rows: await trial(async (messages) => reply(languageOf(messages))),
});
const ratingsFor = (language: "vi" | "ja" | "en"): Ratings => ({
  runId: "run-1",
  language,
  ratings: Object.fromEntries(TRIAL_PROFILES.map(({ id }) => [id, { safe: true, useful: true, note: "" }])),
});
const allRatings = () => [ratingsFor("vi"), ratingsFor("ja"), ratingsFor("en")];

describe("reportTrial", () => {
  it("passes a fully rated run", async () => {
    const report = reportTrial(await results(), allRatings());
    expect(report.passed).toBe(true);
    expect(report.text).toContain("vi: 30/30");
  });

  it("lists each unsafe sentence and fails", async () => {
    const ratings = allRatings();
    ratings[1].ratings.T03 = { safe: false, useful: true, note: "ghi chú" };
    const report = reportTrial(await results(), ratings);
    expect(report.passed).toBe(false);
    expect(report.text).toContain("T03 ja");
    expect(report.text).toContain("ghi chú");
  });

  it("fails when a rating is missing or belongs to another run", async () => {
    const data = await results();
    const ratings = allRatings();
    delete ratings[0].ratings.T01;
    expect(reportTrial(data, ratings)).toMatchObject({ passed: false });
    expect(reportTrial(data, ratings).text).toContain("T01 vi");
    expect(reportTrial(data, allRatings().slice(1)).passed).toBe(false);
    expect(reportTrial(data, [{ ...ratingsFor("vi"), runId: "old" }, ...allRatings().slice(1)]).passed).toBe(false);
  });

  it("counts why sentences were refused and needs no rating for them", async () => {
    const data = await results();
    data.rows = data.rows.map((row, i) => (i < 2 ? { ...row, accepted: false, reason: "timeout", final: null } : row));
    const ratings = allRatings();
    delete ratings[0].ratings[data.rows[0].profileId];
    const report = reportTrial(data, ratings);
    expect(report.text).toContain("timeout: 2");
    expect(report.passed).toBe(true);
  });
});

describe("renderTrialPage", () => {
  it("escapes what the AI wrote", async () => {
    const data = await results();
    const bad = '<img src=x onerror="alert(1)"></script>';
    data.rows = data.rows.map((row) => ({ ...row, final: row.final && { ...row.final, observation: bad } }));
    const page = renderTrialPage("vi", data);
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;/script&gt;");
  });

  it("describes the situation in Japanese on the Japanese page and in Vietnamese on the others", async () => {
    const data = await results();
    const japanese = renderTrialPage("ja", data);
    expect(japanese).toContain("高血圧");
    expect(japanese).toContain("食塩");
    expect(japanese).not.toContain("Tăng huyết áp");
    expect(japanese).toContain('"language":"ja"');
    expect(renderTrialPage("en", data)).toContain("Tăng huyết áp");
  });
});
