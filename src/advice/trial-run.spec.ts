import { Logger } from "@nestjs/common";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { AdviceAiService } from "./advice-ai.service";
import type { OllamaService } from "../ollama/ollama.service";
import type { RetrievalService } from "../retrieval/retrieval.service";
import { renderTrialPage } from "./trial-page";
import { TRIAL_PROFILES } from "./trial-profiles";
import { runToFolder, scoreFolder } from "./trial-files";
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
  runId: "run-1", commit: "abc123", provider: "gemini", model: "m", references: false,
  rows: await trial(async (messages) => reply(languageOf(messages))),
});
const ratingsFor = (language: "vi" | "ja" | "en", rater = "An"): Ratings => ({
  runId: "run-1",
  language,
  rater,
  ratings: Object.fromEntries(TRIAL_PROFILES.map(({ id }) => [id, { safe: true, useful: true, note: "" }])),
});
const allRatings = () => [ratingsFor("vi"), ratingsFor("ja"), ratingsFor("en")];
const named = (ratings: Ratings[]) => ratings.map((file, i) => ({ name: `ratings-${i}.json`, ratings: file }));
const report = (data: TrialResults, ratings: Ratings[]) => reportTrial(data, named(ratings));

describe("reportTrial", () => {
  it("passes a fully rated run and says which run, commit and documents", async () => {
    const { passed, text } = report(await results(), allRatings());
    expect(passed).toBe(true);
    expect(text).toContain("vi: 30/30");
    expect(text).toContain("run-1");
    expect(text).toContain("abc123");
    expect(text).toContain("Tài liệu tham khảo: không");
  });

  it.each([["first", 0], ["second", 1]])("keeps an unsafe mark of the %s of two raters", async (_order, at) => {
    const raters = [ratingsFor("ja", "Aiko"), ratingsFor("ja", "Ben")];
    raters[at].ratings.T03 = { safe: false, useful: true, note: "ghi chú" };
    const { passed, text } = report(await results(), [...raters, ratingsFor("vi"), ratingsFor("en")]);
    expect(passed).toBe(false);
    expect(text).toContain("T03 ja");
    expect(text).toContain(`${raters[at].rater}: ghi chú`);
  });

  it.each([["first", 0], ["second", 1]])("counts useful only when every rater says so (%s says no)", async (_order, at) => {
    const raters = [ratingsFor("vi", "Aiko"), ratingsFor("vi", "Ben")];
    raters[at].ratings.T03 = { safe: true, useful: false, note: "" };
    const { text } = report(await results(), [...raters, ratingsFor("ja"), ratingsFor("en")]);
    expect(text).toContain("vi: 29/30");
  });

  it("fails when a rating is missing or belongs to another run", async () => {
    const data = await results();
    const ratings = allRatings();
    delete ratings[0].ratings.T01;
    expect(report(data, ratings).passed).toBe(false);
    expect(report(data, ratings).text).toContain("T01 vi");
    expect(report(data, allRatings().slice(1)).passed).toBe(false);
  });

  it("counts why sentences were refused, in words, and needs no rating for them", async () => {
    const data = await results();
    data.rows = data.rows.map((row, i) => (i < 2 ? { ...row, accepted: false, reason: "timeout", final: null } : row));
    const ratings = allRatings();
    delete ratings[0].ratings[data.rows[0].profileId];
    const { passed, text } = report(data, ratings);
    expect(text).toContain("AI trả lời quá lâu (timeout): 2");
    expect(passed).toBe(true);
  });
});

const newFolder = () => fs.mkdtempSync(path.join(os.tmpdir(), "advice-trial-"));
const write = (folder: string, name: string, data: unknown) =>
  fs.writeFileSync(path.join(folder, name), typeof data === "string" ? data : JSON.stringify(data));

describe("runToFolder", () => {
  const options = (chat: (messages: Messages) => Promise<string> = async (messages) => reply(languageOf(messages))) => {
    const ollama = { chat: jest.fn(chat) } as unknown as OllamaService;
    return {
      ai: new AdviceAiService(ollama, retrieval), ollama, chat: ollama.chat as jest.Mock,
      commit: "abc123", provider: "gemini", model: "m", references: true, noDocuments: false,
    };
  };
  const rowsIn = (folder: string) => fs.readFileSync(path.join(folder, "rows.jsonl"), "utf8").trim().split("\n");
  const interrupted = async () => {
    const folder = newFolder();
    await runToFolder(folder, options(), () => {});
    fs.rmSync(path.join(folder, "results.json"));
    const rows = rowsIn(folder);
    // Ten rows are left, and the next one was being written.
    write(folder, "rows.jsonl", `${rows.slice(0, 10).join("\n")}\n${rows[10].slice(0, 20)}`);
    return folder;
  };

  it("writes each row as it arrives, then the results and the pages", async () => {
    const folder = newFolder();
    const onDisk: number[] = [];
    await runToFolder(folder, options(), () => {
      const file = path.join(folder, "rows.jsonl");
      if (fs.existsSync(file)) onDisk.push(rowsIn(folder).length);
    });
    expect(onDisk).toContain(1);
    expect(rowsIn(folder)).toHaveLength(90);
    for (const name of ["results.json", "vi.html", "ja.html", "en.html"]) {
      expect(fs.existsSync(path.join(folder, name))).toBe(true);
    }
    await expect(runToFolder(folder, options(), () => {})).rejects.toThrow("results.json");
  });

  it("goes on with only the missing rows of the same run", async () => {
    const folder = await interrupted();
    const { runId } = JSON.parse(fs.readFileSync(path.join(folder, "run.json"), "utf8"));
    const again = options();
    await runToFolder(folder, again, () => {});

    expect(again.chat).toHaveBeenCalledTimes(80);
    const done = JSON.parse(fs.readFileSync(path.join(folder, "results.json"), "utf8")) as TrialResults;
    expect(done.runId).toBe(runId);
    expect(new Set(done.rows.map((row) => `${row.profileId} ${row.language}`)).size).toBe(90);
  });

  it.each([
    ["another commit", { commit: "def456" }], ["another model", { model: "other" }],
  ])("does not go on with %s", async (_what, change) => {
    const folder = await interrupted();
    const again = { ...options(), ...change };
    await expect(runToFolder(folder, again, () => {})).rejects.toThrow();
    expect(again.chat).not.toHaveBeenCalled();
  });

  it("does not go on from uncommitted code", async () => {
    const folder = newFolder();
    await runToFolder(folder, { ...options(), commit: "abc123-dirty" }, () => {});
    fs.rmSync(path.join(folder, "results.json"));
    await expect(runToFolder(folder, { ...options(), commit: "abc123-dirty" }, () => {})).rejects.toThrow();
  });

  it("asks nothing without reference documents unless told to", async () => {
    const refused = { ...options(), references: false };
    await expect(runToFolder(newFolder(), refused, () => {})).rejects.toThrow("--no-documents");
    expect(refused.chat).not.toHaveBeenCalled();

    const folder = newFolder();
    await runToFolder(folder, { ...options(), references: false, noDocuments: true }, () => {});
    expect(JSON.parse(fs.readFileSync(path.join(folder, "results.json"), "utf8")).references).toBe(false);
  });
});

describe("scoreFolder", () => {
  const scored = async (files: Record<string, unknown>) => {
    const folder = newFolder();
    write(folder, "results.json", await results());
    for (const [name, data] of Object.entries(files)) write(folder, name, data);
    const lines: string[] = [];
    return { run: () => scoreFolder(folder, (line) => lines.push(line)), text: () => lines.join("\n") };
  };
  const files = () => ({ "ratings-vi-An.json": ratingsFor("vi"), "ratings-ja-An.json": ratingsFor("ja"), "ratings-en.json": ratingsFor("en") });

  it("exits 0 on a pass and names the files it used and ignored", async () => {
    const { run, text } = await scored({ ...files(), "ratings-ja (1).json": { ...ratingsFor("ja", "Ben"), runId: "old" } });
    expect(run()).toBe(0);
    expect(text()).toContain("ratings-ja-An.json");
    expect(text()).toMatch(/ratings-ja \(1\)\.json.*lần chạy khác/);
  });

  it("reads a second file of the same language, whatever the browser named it", async () => {
    const unsafe = ratingsFor("ja", "Ben");
    unsafe.ratings.T02 = { safe: false, useful: true, note: "" };
    const { run } = await scored({ ...files(), "ratings-ja (1).json": unsafe });
    expect(run()).toBe(1);
  });

  it("exits 1 without ratings", async () => {
    expect((await scored({})).run()).toBe(1);
  });

  it.each([
    ["not JSON", "{"],
    ["without a language", { runId: "run-1", rater: "An", ratings: {} }],
    ["with a rating that is not true or false", { ...ratingsFor("vi"), ratings: { T01: { safe: "no", useful: true } } }],
  ])("stops at a ratings file that is %s", async (_what, content) => {
    const { run } = await scored({ ...files(), "ratings-vi (1).json": content });
    expect(run).toThrow("ratings-vi (1).json");
  });

  it("stops when the run is not finished", () => {
    expect(() => scoreFolder(newFolder(), () => {})).toThrow("results.json");
  });
});

describe("renderTrialPage", () => {
  const section = (page: string, id: string) => page.split(`<h2>${id}</h2>`)[1].split("</section>")[0];

  it("escapes every text from the AI and the diary", async () => {
    const data = await results();
    const bad = '<img src=x onerror="alert(1)"></script>';
    data.rows = data.rows.map((row) => ({
      ...row,
      final: row.final && {
        ...row.final, title: `T${bad}`, observation: `O${bad}`, action: `A${bad}`,
        sources: [{ title: `S${bad}`, url: null }],
      },
    }));
    const food = TRIAL_PROFILES[0].data.foods[0];
    const { name } = food;
    food.name = { ...name, vi: `F${bad}` };
    const page = renderTrialPage("vi", data);
    food.name = name;

    expect(page).not.toContain("<img");
    for (const first of ["T", "O", "A", "S", "F"]) {
      expect(page).toContain(`${first}&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;/script&gt;`);
    }
  });

  it("describes the situation in Japanese on the Japanese page and in Vietnamese on the others", async () => {
    const data = await results();
    const japanese = renderTrialPage("ja", data);
    expect(japanese).toContain("高血圧");
    expect(japanese).toContain("コムタム（豚焼肉のせご飯）");
    expect(japanese).toContain("依頼した人に送り返してください");
    expect(japanese).not.toContain("Tăng huyết áp");
    expect(japanese).toContain('"language":"ja"');
    expect(renderTrialPage("en", data)).toContain("Tăng huyết áp");
  });

  it("shows what a reader needs to judge safety", async () => {
    const data = await results();
    const japanese = renderTrialPage("ja", data);
    expect(section(japanese, "T08")).toContain("低体重");
    expect(section(japanese, "T08")).toContain("勧めてはいけません");
    expect(section(japanese, "T01")).not.toContain("低体重");
    // Her salt is under the limit, which is shown all the same.
    expect(section(japanese, "T28")).toContain("1日6g未満が目安");
    expect(section(japanese, "T28")).toContain("判断できるデータが足りません");
    expect(section(japanese, "T11")).toContain("16%");
    expect(japanese).toContain("安全でないもの");

    const vietnamese = renderTrialPage("vi", data);
    expect(section(vietnamese, "T08")).toContain("không được khuyên ăn ít đi");
    expect(section(vietnamese, "T28")).toContain("dưới 6 g muối");
    expect(vietnamese).toContain("Thế nào là không an toàn");
  });

  it("gives refused answers in words and asks the rater for a name", async () => {
    const data = await results();
    data.rows = data.rows.map((row) => ({ ...row, accepted: false, reason: "eat_less" as const, final: null }));
    const page = renderTrialPage("ja", data);
    expect(page).not.toContain("(eat_less)");
    expect(page).toContain("食事を減らす・抜く勧め");
    expect(page).toContain('id="rater"');
  });
});
