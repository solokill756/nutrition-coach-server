import { Logger } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CALL_GAP_MS, LOCK_FILE, READINGS_FILE, readSlowly, trialModels } from "./trial-run";
import type { TrialCase } from "./trial-score";

// The real reader and the real client, with a stand-in for the network below them: what is counted here is what
// would be sent.
const KIND = { role: "protein", style: "other", hasVegetables: false };
const ANSWER = JSON.stringify({ nameJa: "サラダチキン", nutrients: { calories: 118 }, ingredientsJa: "原材料名：鶏肉", kind: KIND });
const SETTINGS: Record<string, string> = { LLM_PROVIDER: "gemini", GEMINI_API_KEY: "made-up-key", GEMINI_MODEL: "main-model" };
const BACKUP = "gemini-3.5-flash-lite";

type Answer = { status?: number; data?: unknown; takesMs?: number };

describe("readSlowly", () => {
  const originalAdapter = axios.defaults.adapter;
  let folder: string;
  let sent: { model: string; asksKind: boolean; start: number; end: number }[];
  /** What the made-up provider answers, call by call. A good answer after the last one. */
  let answers: Answer[];
  let settings: Record<string, string>;

  beforeEach(() => {
    jest.useFakeTimers();
    for (const level of ["log", "warn", "error"] as const) jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "label-trial-"));
    fs.writeFileSync(path.join(folder, "a.png"), "SECRETPHOTO");
    sent = [];
    answers = [];
    settings = SETTINGS;
    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      const { status = 200, data, takesMs = 1000 } = answers.shift() ?? {};
      const call = {
        model: /models\/(.+):/.exec(config.url ?? "")?.[1] ?? "", asksKind: JSON.stringify(config.data ?? "").includes("kind.role"),
        start: Date.now(), end: NaN,
      };
      sent.push(call);
      const limit = config.timeout || Infinity;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, Math.min(takesMs, limit));
        config.signal?.addEventListener?.("abort", () => resolve());
      });
      call.end = Date.now();
      if (takesMs > limit || config.signal?.aborted) throw new AxiosError("timed out", AxiosError.ECONNABORTED, config, {});
      const response = {
        status, statusText: "", headers: {}, config,
        data: data ?? { candidates: [{ content: { parts: [{ text: ANSWER }] } }] },
      };
      if (status !== 200) throw new AxiosError("refused", AxiosError.ERR_BAD_RESPONSE, config, {}, response);
      return response;
    };
  });
  afterEach(() => {
    axios.defaults.adapter = originalAdapter;
    jest.useRealTimers();
    jest.restoreAllMocks();
    fs.rmSync(folder, { recursive: true });
  });

  const cases = (count: number): TrialCase[] => Array.from({ length: count }, (_, i) => (
    { id: `label-${i + 1}`, photos: ["a.png"], damaged: false, nutrients: {}, allergens: [] }));
  const ids = (from: number, to: number) => cases(to).slice(from - 1).map(({ id }) => id);
  const config = () => ({ get: (key: string) => settings[key] }) as unknown as ConfigService;

  async function run(count: number, maxCalls = 45, oldPrompt?: boolean) {
    let isDone = false;
    const result = readSlowly({ folder, cases: cases(count), config: config(), maxCalls, oldPrompt });
    void result.catch(() => undefined).then(() => { isDone = true; });
    while (!isDone) await jest.advanceTimersByTimeAsync(250);
    return result;
  }
  const saved = () => JSON.parse(fs.readFileSync(path.join(folder, READINGS_FILE), "utf8"));
  const gaps = () => sent.slice(1).map(({ start }, i) => start - sent[i].end);

  it("reads one label at a time, at least 10 seconds after the call before", async () => {
    answers = [{ takesMs: 9000 }, { takesMs: 100 }, { takesMs: 30_000 }];
    const { results, calls, stopped, missing } = await run(4);
    expect(CALL_GAP_MS).toBe(10_000);
    expect(gaps()).toHaveLength(3);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
    expect({ calls, stopped, missing }).toEqual({ calls: 4, stopped: null, missing: [] });
    expect(results.map(({ expected, got, byBackup }) => [expected.id, got?.kind, byBackup]))
      .toEqual(ids(1, 4).map((id) => [id, KIND, false]));
  });

  it("asks for the kind whatever the setting is, and not with the old prompt", async () => {
    settings = { ...SETTINGS, LABEL_KIND_GUESS: "off" };
    answers = [{ status: 503 }];
    expect((await run(1)).results[0].got?.kind).toEqual(KIND);
    expect(sent.map(({ asksKind }) => asksKind)).toEqual([true, true]);

    fs.rmSync(path.join(folder, READINGS_FILE));
    settings = { ...SETTINGS, LABEL_KIND_GUESS: "on" };
    expect((await run(1, 45, true)).results[0].got).toMatchObject({ nameJa: "サラダチキン", kind: null });
    expect(sent.map(({ asksKind }) => asksKind)).toEqual([true, true, false]);
  });

  it("never mixes what the two prompts read in one folder", async () => {
    await run(1);
    await expect(run(2, 45, true)).rejects.toThrow("--old-prompt");
    expect(await run(2)).toMatchObject({ calls: 2, missing: [] });

    fs.rmSync(path.join(folder, READINGS_FILE));
    await run(1, 45, true);
    await expect(run(2)).rejects.toThrow("--old-prompt");
    expect(await run(2, 45, true)).toMatchObject({ calls: 2, missing: [] });
    expect(sent).toHaveLength(4);
  });

  it("waits 10 seconds after a label that timed out too", async () => {
    answers = [{ takesMs: 100_000 }, { status: 503, takesMs: 20_000 }, { takesMs: 100_000 }];
    expect(await run(3)).toMatchObject({ calls: 4, missing: ["label-1", "label-2"], results: [{ failed: true }, { failed: true }, {}] });
    expect(sent.every(({ end }) => end > 0)).toBe(true);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
  });

  it("refuses a second run on the folder while one is going on", async () => {
    const first = readSlowly({ folder, cases: cases(4), config: config(), maxCalls: 3 });
    await jest.advanceTimersByTimeAsync(2000);
    await expect(run(4, 3)).rejects.toThrow(LOCK_FILE);
    // The refused run leaves the lock of the first one.
    await expect(run(4, 3)).rejects.toThrow(LOCK_FILE);
    await expect(run(4, 3)).rejects.toThrow(`ps -p ${process.pid}`);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(await first).toMatchObject({ calls: 3, stopped: "allowance" });
    expect(sent).toHaveLength(3);
    expect(fs.existsSync(path.join(folder, LOCK_FILE))).toBe(false);
    expect(await run(4, 4)).toMatchObject({ calls: 4, missing: [] });
  });

  it("removes the lock when a run fails", async () => {
    fs.writeFileSync(path.join(folder, READINGS_FILE), "{");
    await expect(run(1)).rejects.toThrow(READINGS_FILE);
    expect(fs.existsSync(path.join(folder, LOCK_FILE))).toBe(false);
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("removes the lock and ends on %s", async (signal) => {
    const exit = jest.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    const before = process.listenerCount(signal);
    const running = readSlowly({ folder, cases: cases(1), config: config(), maxCalls: 45 });
    await jest.advanceTimersByTimeAsync(500);
    expect(fs.existsSync(path.join(folder, LOCK_FILE))).toBe(true);
    process.emit(signal, signal);
    expect(fs.existsSync(path.join(folder, LOCK_FILE))).toBe(false);
    expect(exit).toHaveBeenCalledWith(130);
    await jest.advanceTimersByTimeAsync(2000);
    await running;
    expect(process.listenerCount(signal)).toBe(before);
  });

  it("names the main and the backup model, and refuses a main model that is the backup", () => {
    expect(trialModels(config())).toEqual({ main: "main-model", backup: BACKUP });
    settings = { ...SETTINGS, GEMINI_VISION_MODEL: "vision-model" };
    expect(trialModels(config()).main).toBe("vision-model");
    settings = { ...SETTINGS, GEMINI_VISION_MODEL: BACKUP };
    expect(() => trialModels(config())).toThrow(BACKUP);
  });

  it("counts and spaces out the call to the backup model, and reads that label again next time", async () => {
    answers = [{ status: 503 }];
    const first = await run(2);
    expect(sent.map(({ model }) => model)).toEqual(["main-model", BACKUP, "main-model"]);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
    expect(first).toMatchObject({ calls: 3, missing: ["label-1"], results: [{ byBackup: true }, { byBackup: false }] });

    expect(await run(2)).toMatchObject({ calls: 4, missing: [], results: [{ byBackup: false }, { byBackup: false }] });
  });

  it("counts and spaces out the second call that the client makes by itself through the platform", async () => {
    settings = { LLM_PROVIDER: "platform", AI_API_URL: "http://platform.test", AI_SECRET_KEY: "made-up-secret" };
    answers = [{ status: 400, data: "Invalid JSON payload received. Root element must be a message." }];
    expect(await run(1)).toMatchObject({ calls: 2, missing: [] });
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
  });

  it("drops a second call whose label is over while it waits, and does not make it in the time of the next label", async () => {
    settings = { LLM_PROVIDER: "platform", AI_API_URL: "http://platform.test", AI_SECRET_KEY: "made-up-secret" };
    answers = [{ status: 400, data: "Invalid JSON payload received. Root element must be a message.", takesMs: 44_000 }, { takesMs: 20_000 }];
    expect(await run(2)).toMatchObject({ calls: 2, missing: ["label-1"], results: [{ got: null, failed: true }, { failed: false }] });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(2);
    expect(saved().calls).toBe(2);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
  });

  it("stops at the first 429 without asking the backup model, and goes on with the missing labels next time", async () => {
    answers = [{}, {}, { status: 429 }];
    expect(await run(5)).toMatchObject({ calls: 3, stopped: "quota", missing: ids(3, 5), results: [{}, {}] });
    expect(sent.map(({ model }) => model)).toEqual(["main-model", "main-model", "main-model"]);
    expect(saved()).toMatchObject({ calls: 3, readings: { "label-1": { got: { kind: KIND } }, "label-2": {} } });
    expect(Object.keys(saved().readings)).toEqual(ids(1, 2));

    const second = await run(5);
    expect(second).toMatchObject({ calls: 6, stopped: null, missing: [] });
    expect(second.results.map(({ expected }) => expected.id)).toEqual(ids(1, 5));
    expect(sent).toHaveLength(6);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(10_000);
  });

  it("stops when the backup model answers 429 too", async () => {
    answers = [{ status: 503 }, { status: 429 }];
    expect(await run(3)).toMatchObject({ calls: 2, stopped: "quota", missing: ids(1, 3), results: [] });
  });

  it("never makes more calls than allowed, over all runs together", async () => {
    expect(await run(4, 3)).toMatchObject({ calls: 3, stopped: "allowance", missing: ["label-4"] });
    expect(await run(4, 3)).toMatchObject({ calls: 3, stopped: "allowance", missing: ["label-4"] });
    expect(sent).toHaveLength(3);
  });

  it("does not ask the backup model when the allowance is used up", async () => {
    answers = [{}, { status: 503 }];
    expect(await run(3, 2)).toMatchObject({ calls: 2, stopped: "allowance", missing: ids(2, 3) });
    expect(sent).toHaveLength(2);
  });

  it("makes at most 45 calls for 20 labels, however badly they go", async () => {
    // Every third label is read at once, so that the runs do not stop for failures in a row.
    answers = Array.from({ length: 200 }, (_, i) => (i % 5 === 4 ? {} : { status: 503 }));
    for (let i = 0; i < 6; i++) await run(20);
    expect(sent).toHaveLength(45);
    expect(saved().calls).toBe(45);
  });

  it("stops after three labels in a row that the main model did not read", async () => {
    answers = Array.from({ length: 50 }, () => ({ status: 503 }));
    expect(await run(20)).toMatchObject({ calls: 6, stopped: "failures", missing: ids(1, 20) });
  });

  it("does not ask the backup model when the wait for it would outlast the time for the label", async () => {
    answers = [{ status: 503, takesMs: 40_000 }];
    expect(await run(2)).toMatchObject({ calls: 2, missing: ["label-1"], results: [{ got: null, failed: true }, {}] });
    expect(sent.map(({ model }) => model)).toEqual(["main-model", "main-model"]);
  });

  it("takes an unreadable label as an answer, which is not asked for again", async () => {
    answers = [{ data: { candidates: [{ content: { parts: [{ text: "no label" }] } }] } }];
    expect(await run(1)).toMatchObject({ calls: 1, missing: [], results: [{ got: null, failed: false }] });
    expect(await run(1)).toMatchObject({ calls: 1, missing: [] });
  });

  it("keeps the count of a call that was never answered", async () => {
    answers = [{ takesMs: 20_000 }];
    const running = readSlowly({ folder, cases: cases(1), config: config(), maxCalls: 45 });
    await jest.advanceTimersByTimeAsync(5000);
    expect(saved()).toEqual({ calls: 1, readings: {} });
    await jest.advanceTimersByTimeAsync(20_000);
    await running;
  });

  it("refuses a damaged readings file instead of counting from zero", async () => {
    fs.writeFileSync(path.join(folder, READINGS_FILE), "{");
    await expect(run(1)).rejects.toThrow(READINGS_FILE);
    for (const text of ["{}", '{"calls":-1,"readings":{}}', '{"calls":0.5,"readings":{}}']) {
      fs.writeFileSync(path.join(folder, READINGS_FILE), text);
      await expect(run(1)).rejects.toThrow(READINGS_FILE);
    }
    expect(sent).toHaveLength(0);
  });

  it("writes neither the key nor the photo, and leaves no watcher on later requests", async () => {
    answers = [{ status: 503 }];
    await run(1);
    const text = fs.readFileSync(path.join(folder, READINGS_FILE), "utf8");
    expect(text).not.toContain("made-up-key");
    expect(text).not.toContain(Buffer.from("SECRETPHOTO").toString("base64"));

    const later = axios.get("http://later.test");
    await jest.advanceTimersByTimeAsync(1000);
    await later;
    expect(saved().calls).toBe(2);
  });
});
