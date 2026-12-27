import { Logger } from "@nestjs/common";
import { AdviceAiService, type AdviceAiInput } from "./advice-ai.service";
import { adviceGate } from "./advice-gate";
import type { AdviceData, AdviceFact } from "./types";

const FOOD = "Phở bò Hà Nội";
const SALT: AdviceFact = { id: "F1", kind: "salt_avg", topic: "salt", value: 11, over: true, days: 5 };

function makeInput(changes: Partial<AdviceAiInput> = {}, facts: AdviceFact[] = [SALT]): AdviceAiInput {
  const profile = { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] };
  const data: AdviceData = {
    profile, ageGroup: "30-49", fullDays: 5, facts,
    foods: [{ id: "M1", name: { vi: FOOD, ja: "フォー", en: "Pho" }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor: ["salt"] }],
    loggedNames: { vi: [], ja: [], en: [] }, weighIns: { fastLoss: false, today: false },
    coverage: { salt: 0.8, saturatedFat: 0.7 }, limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
    diaryKey: "d", profileKey: "p",
  };
  return { data, gate: adviceGate(profile), topics: ["salt", "habit"], language: "vi", recent: [], ...changes };
}

const REPLY = {
  topic: "salt", title: "Nước dùng", observation: "Bạn ăn {F1}. Bạn hay ăn {M1}.", action: "Để lại phần nước dùng ở bữa tới.",
  factIds: ["F1"], foodIds: ["M1"], sourceIds: [] as string[],
};
const chunk = (changes: Record<string, unknown> = {}) => ({
  id: "doc-1", source: "upload", domain: "guidelines", score: 0.8, title: "Less salt from soups › Less salt from soups",
  content: "Source: https://www.mhlw.go.jp/salt Accessed: 2026-12-27 Topic: salt\n\nLeave the broth in the bowl.", ...changes,
});

const askAllowed = (service: AdviceAiService, input: AdviceAiInput) => service.ask(input, async () => true);
const never = () => new Promise<never>(() => undefined);

function setup(reply: unknown = REPLY, chunks: unknown[] = []) {
  const chat = jest.fn((_messages: { role: string; content: string }[], _options?: unknown): Promise<string> =>
    Promise.resolve(typeof reply === "string" ? reply : JSON.stringify(reply)));
  const retrieve = jest.fn((_question: string, _topK: number, _hints: unknown): Promise<unknown[]> => Promise.resolve(chunks));
  const service = new AdviceAiService({ chat } as never, { retrieve } as never);
  const sentReferences = () =>
    JSON.parse(/<data>\n(.*)\n<\/data>/.exec(chat.mock.calls[0][0][1].content)![1]).references;
  return { service, chat, retrieve, sentReferences };
}

/** Tells whether the promise has settled by now. */
function watch<T>(promise: Promise<T>) {
  const state: { value?: T } = {};
  void promise.then((value) => { state.value = value; });
  return state;
}

let logged: jest.SpyInstance[];

beforeEach(() => {
  jest.useFakeTimers();
  logged = (["log", "warn", "error", "debug"] as const).map((level) => jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined));
  logged.push(...(["log", "warn", "error"] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined)));
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const logLines = () => logged.flatMap((spy) => spy.mock.calls.map((call) => call.join(" ")));

describe("AdviceAiService.ask", () => {
  it("returns the checked advice with figures and names filled in", async () => {
    const { service, chat } = setup();
    await expect(askAllowed(service, makeInput())).resolves.toEqual({
      advice: { ...REPLY, observation: `Bạn ăn ít nhất 11 g muối mỗi ngày. Bạn hay ăn ${FOOD}.` },
      sources: [],
    });
    expect(chat).toHaveBeenCalledTimes(1);
    expect(chat).toHaveBeenCalledWith(expect.any(Array), { sensitive: true, retry: false, signal: expect.any(AbortSignal) });
  });

  it("does not give the AI the figures of today, and refuses their codes", async () => {
    const facts: AdviceFact[] = [
      SALT, { id: "F2", kind: "salt_today", topic: "salt", value: 4.4, over: false },
      { id: "F3", kind: "energy_today", topic: "energy", value: 900, over: false },
      { id: "F4", kind: "energy_left", topic: "energy", value: 950, over: false },
    ];
    const { service, chat } = setup({ ...REPLY, observation: "Bạn ăn {F2}. Bạn hay ăn {M1}.", factIds: ["F2"] });
    await expect(askAllowed(service, makeInput({ topics: ["salt", "energy", "habit"] }, facts))).resolves.toEqual({ reason: "code" });
    const sent = JSON.parse(/<data>\n(.*)\n<\/data>/.exec(chat.mock.calls[0][0][1].content)![1]);
    expect(sent.facts.map(({ id }: AdviceFact) => id)).toEqual(["F1"]);
    // The app still shows them.
    expect(facts).toHaveLength(4);
  });

  it("gives up with the reason after a refused answer and does not ask again", async () => {
    const { service, chat } = setup({ ...REPLY, action: "Uống thuốc trước bữa tới." });
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "medical" });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("refuses an action shown before", async () => {
    const recent = [{ dateKey: "2026-12-25", topic: "salt" as const, actionKey: null, action: REPLY.action, feedback: null }];
    await expect(askAllowed(setup().service, makeInput({ recent }))).resolves.toEqual({ reason: "repeat" });
  });

  it("answers with an error when the AI fails", async () => {
    const { service, chat } = setup();
    chat.mockRejectedValue(new Error(`HTTP 500: ${FOOD}`));
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "error" });
  });
});

describe("AdviceAiService permission", () => {
  it("is asked for after the search, and without it nothing is sent", async () => {
    const { service, chat, retrieve } = setup();
    let found: (chunks: unknown[]) => void = () => undefined;
    retrieve.mockImplementation(() => new Promise((resolve) => { found = resolve; }));
    const maySend = jest.fn(async () => false);
    const answer = service.ask(makeInput(), maySend);
    await jest.advanceTimersByTimeAsync(1000);
    expect(maySend).not.toHaveBeenCalled();
    found([]);
    await expect(answer).resolves.toEqual({ reason: "not_allowed" });
    expect(chat).not.toHaveBeenCalled();
    expect(logLines()).toEqual(["[ADVICE-AI] reason=not_allowed latencyMs=1000"]);
  });

  it("counts as missing when it cannot be read", async () => {
    const { service, chat } = setup();
    await expect(service.ask(makeInput(), () => Promise.reject(new Error("down")))).resolves.toEqual({ reason: "error" });
    expect(chat).not.toHaveBeenCalled();
  });
});

describe("AdviceAiService time limits", () => {
  it("asks without references when the search takes longer than 4 seconds", async () => {
    const { service, chat, retrieve, sentReferences } = setup();
    retrieve.mockImplementation(never);
    const answer = askAllowed(service, makeInput());
    await jest.advanceTimersByTimeAsync(3999);
    expect(chat).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    await expect(answer).resolves.toMatchObject({ advice: { topic: "salt" }, sources: [] });
    expect(sentReferences()).toEqual([]);
  });

  it.each<[string, () => Promise<never>]>([
    ["rejects", () => Promise.reject(new Error("down"))],
    ["throws", () => { throw new Error("down"); }],
  ])("asks without references when the search %s", async (_case, search) => {
    const { service, retrieve, sentReferences } = setup();
    retrieve.mockImplementation(search);
    await expect(askAllowed(service, makeInput())).resolves.toMatchObject({ advice: { topic: "salt" } });
    expect(sentReferences()).toEqual([]);
  });

  it("gives up 20 seconds after the search began, and drops an answer that comes later", async () => {
    const { service, chat, retrieve } = setup();
    retrieve.mockImplementation(never);
    let reply: (text: string) => void = () => undefined;
    chat.mockImplementation(() => new Promise((resolve) => { reply = resolve; }));
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(19_999);
    expect(answer.value).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    expect(answer.value).toEqual({ reason: "timeout" });
    reply(JSON.stringify(REPLY));
    await jest.advanceTimersByTimeAsync(1000);
    expect(answer.value).toEqual({ reason: "timeout" });
    expect(logLines()).toEqual(["[ADVICE-AI] reason=timeout latencyMs=20000"]);
  });

  it("stops the running request when the time is over, and not before", async () => {
    const { service, chat } = setup();
    chat.mockImplementation(never);
    void askAllowed(service, makeInput());
    await jest.advanceTimersByTimeAsync(19_999);
    const { signal } = chat.mock.calls[0][1] as { signal: AbortSignal };
    expect(signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
  });

  it("says timeout when the stopped request fails at that moment", async () => {
    const { service, chat } = setup();
    chat.mockImplementation((_messages, options) => new Promise((_resolve, reject) => {
      (options as { signal: AbortSignal }).signal.addEventListener("abort", () => reject(new Error("canceled")));
    }));
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(20_000);
    expect(answer.value).toEqual({ reason: "timeout" });
  });

  it("sends nothing when the permission comes after the time is over", async () => {
    const { service, chat } = setup();
    let permit: (may: boolean) => void = () => undefined;
    const answer = watch(service.ask(makeInput(), () => new Promise((resolve) => { permit = resolve; })));
    await jest.advanceTimersByTimeAsync(20_000);
    permit(true);
    await jest.advanceTimersByTimeAsync(1000);
    expect(answer.value).toEqual({ reason: "timeout" });
    expect(chat).not.toHaveBeenCalled();
  });

  it("leaves no timer behind", async () => {
    await askAllowed(setup().service, makeInput());
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("AdviceAiService references", () => {
  it("searches with a fixed question for the topic, without anything about the person", async () => {
    const { service, retrieve } = setup();
    await askAllowed(service, makeInput());
    await askAllowed(service, makeInput({ data: { ...makeInput().data, foods: [], profile: { ...makeInput().data.profile, conditions: ["hypertension"] } } }));
    expect(retrieve.mock.calls[0]).toEqual(retrieve.mock.calls[1]);
    // The question needs no rephrasing, which would be a second AI call.
    expect(retrieve).toHaveBeenCalledWith(expect.stringMatching(/salt/), 3, { skipCrossEncoder: true, skipExpansion: true });
  });

  it("searches for the topic that is over its limit, otherwise for habits", async () => {
    const { service, retrieve } = setup();
    const fat: AdviceFact = { id: "F2", kind: "sat_fat_avg", topic: "saturated_fat", value: 30, over: true };
    await askAllowed(service, makeInput({ topics: ["salt", "saturated_fat", "habit"] }, [{ ...SALT, over: false }, fat]));
    await askAllowed(service, makeInput({}, [{ ...SALT, over: false }]));
    expect(retrieve.mock.calls.map(([question]) => question)).toEqual([expect.stringMatching(/saturated fat/), expect.stringMatching(/vegetables/)]);
  });

  it("shows the title and address of a source the AI used", async () => {
    const { service, sentReferences } = setup({ ...REPLY, sourceIds: ["S1"] }, [chunk(), chunk({ content: "Source: https://www.maff.go.jp/a\nText" })]);
    await expect(askAllowed(service, makeInput())).resolves.toMatchObject({
      sources: [{ title: "Less salt from soups", url: "https://www.mhlw.go.jp/salt" }],
    });
    expect(sentReferences()).toEqual([
      { id: "S1", title: "Less salt from soups", text: "Leave the broth in the bowl." },
      { id: "S2", title: "Less salt from soups", text: "Text" },
    ]);
  });

  it("does not show a source the AI did not use, and refuses one that does not exist", async () => {
    await expect(askAllowed(setup(REPLY, [chunk()]).service, makeInput())).resolves.toMatchObject({ sources: [] });
    await expect(askAllowed(setup({ ...REPLY, sourceIds: ["S2"] }, [chunk()]).service, makeInput())).resolves.toEqual({ reason: "code" });
  });

  it("neither searches nor sends anything for a person with an allergy", async () => {
    const { service, retrieve, sentReferences } = setup({ ...REPLY, sourceIds: ["S1"] }, [chunk()]);
    const input = makeInput();
    input.data.profile.allergies = [" ", "Shellfish"];
    await expect(askAllowed(service, input)).resolves.toEqual({ reason: "code" });
    expect(retrieve).not.toHaveBeenCalled();
    expect(sentReferences()).toEqual([]);
  });

  it("uses the better of two parts of one document", async () => {
    const other = chunk({ id: "doc-2", content: "Source: https://www.mhlw.go.jp/salt\nA weaker part." });
    const { service, sentReferences } = setup(REPLY, [chunk(), other]);
    await askAllowed(service, makeInput());
    expect(sentReferences().map(({ text }: { text: string }) => text)).toEqual(["Leave the broth in the bowl."]);
  });

  it.each<[string, Record<string, unknown>]>([
    ["no source line", { content: "Leave the broth in the bowl." }],
    ["only a link of its own", { content: "Leave the broth.", link: "https://www.mhlw.go.jp/salt" }],
    ["an address in the middle of a sentence", { content: "See the Source: https://www.mhlw.go.jp/salt" }],
    ["a plain http address", { content: "Source: http://www.mhlw.go.jp/salt\nText" }],
    ["another host", { content: "Source: https://example.com/www.mhlw.go.jp\nText" }],
    ["a host that only looks alike", { content: "Source: https://www.mhlw.go.jp.example.com/\nText" }],
    ["a host without the dot", { content: "Source: https://evilgo.jp/\nText" }],
    ["a disguised host", { content: "Source: https://www.mhlw.go.jp@example.com/\nText" }],
    ["an address that a line break in the PDF cut", { content: "Source: https://www.mhlw.go.jp/long_ address.html Accessed: 2026-12-27\nText" }],
    ["no text besides the source line", { content: "Source: https://www.mhlw.go.jp/salt" }],
    ["no title", { title: "" }],
    ["a low score", { score: 0.59 }],
  ])("does not use a document with %s", async (_case, changes) => {
    const { service, sentReferences } = setup(REPLY, [chunk(changes)]);
    await askAllowed(service, makeInput());
    expect(sentReferences()).toEqual([]);
  });
});

describe("AdviceAiService log", () => {
  it.each<[string, unknown, string]>([
    ["an accepted answer", REPLY, "ok"],
    ["a refused answer", { ...REPLY, topic: "weight" }, "topic"],
    ["no JSON", `${FOOD} is great`, "shape"],
  ])("has only the reason and the time for %s", async (_case, reply, reason) => {
    await askAllowed(setup(reply, [chunk()]).service, makeInput());
    expect(logLines()).toEqual([`[ADVICE-AI] reason=${reason} latencyMs=0`]);
  });

  it("has nothing from a failed call or search", async () => {
    const { service, chat, retrieve } = setup();
    chat.mockRejectedValue(new Error(FOOD));
    retrieve.mockRejectedValue(new Error(FOOD));
    await askAllowed(service, makeInput());
    expect(logLines()).toEqual(["[ADVICE-AI] reason=error latencyMs=0"]);
  });
});
