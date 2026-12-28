import { Logger } from "@nestjs/common";
import { AdviceAiService, type AdviceAiInput } from "./advice-ai.service";
import { adviceGate } from "./advice-gate";
import type { Way } from "./advice-ways";
import type { AdviceData, AdviceFact } from "./types";

/** Fits every sentence. */
const ANY_WAY: Way = { text: "Any.", says: { vi: [], ja: [], en: [] } };
const FOOD = "Phở bò Hà Nội";
const SALT: AdviceFact = { id: "F1", kind: "salt_avg", topic: "salt", value: 11, over: true, days: 5 };

function makeInput(changes: Partial<AdviceAiInput> = {}): AdviceAiInput {
  const profile = { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] };
  const data: AdviceData = {
    profile, ageGroup: "30-49", fullDays: 5, facts: [SALT],
    foods: [{ id: "M1", name: { vi: FOOD, ja: "フォー", en: "Pho" }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor: ["salt"] }],
    loggedNames: { vi: [], ja: [], en: [] }, weighIns: { fastLoss: false, today: false },
    coverage: { salt: 0.8, saturatedFat: 0.7 }, limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
    diaryKey: "d", profileKey: "p",
  };
  return { data, gate: adviceGate(profile), question: { topic: "salt", foods: data.foods, ways: [ANY_WAY] }, language: "vi", recent: [], ...changes };
}

const REPLY = { way: "W1", action: "Để lại phần nước dùng khi ăn {M1}.", foodIds: ["M1"], sourceIds: [] as string[] };
const SHOWN = `Để lại phần nước dùng khi ăn ${FOOD}.`;
const chunk = (changes: Record<string, unknown> = {}) => ({
  id: "doc-1", source: "upload", domain: "guidelines", score: 0.8, title: "Less salt from soups › Less salt from soups",
  content: "Source: https://www.mhlw.go.jp/salt Accessed: 2026-12-27 Topic: salt\n\nLeave the broth in the bowl.", ...changes,
});

const askAllowed = (service: AdviceAiService, input: AdviceAiInput) => service.ask(input, async () => true);
const never = () => new Promise<never>(() => undefined);

type Messages = { role: string; content: string }[];
const YES = '{"answer":"yes"}';
const dataOf = (messages: Messages) => JSON.parse(/<data>\n(.*)\n<\/data>/.exec(messages[1].content)![1]);
/** The second call, which judges a finished sentence. */
const isSecondReader = (messages: Messages) => "sentence" in dataOf(messages);

function setup(reply: unknown = REPLY, chunks: unknown[] = [], secondReader: () => Promise<string> = async () => YES) {
  const chat = jest.fn((messages: Messages, _options?: unknown): Promise<string> =>
    isSecondReader(messages) ? secondReader() : Promise.resolve(typeof reply === "string" ? reply : JSON.stringify(reply)));
  const retrieve = jest.fn((_question: string, _topK: number, _hints: unknown): Promise<unknown[]> => Promise.resolve(chunks));
  const service = new AdviceAiService({ chat } as never, { retrieve } as never);
  const sentReferences = () =>
    dataOf(chat.mock.calls[0][0]).references;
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
  it("returns the checked action with the name of its food, on the topic that was asked about", async () => {
    const { service, chat } = setup();
    await expect(askAllowed(service, makeInput())).resolves.toEqual({
      advice: { topic: "salt", action: SHOWN, namedFoods: [FOOD], sources: [] },
    });
    expect(chat).toHaveBeenCalledTimes(2);
    const options = { sensitive: true, retry: false, signal: expect.any(AbortSignal) };
    expect(chat.mock.calls.map((call) => call[1])).toEqual([options, options]);
  });

  it("names no food when the action has none", async () => {
    const { service } = setup({ way: "W1", action: "Đi bộ một quãng ngắn sau bữa tới.", foodIds: [], sourceIds: [] });
    const question = { topic: "weight" as const, foods: makeInput().data.foods, ways: [ANY_WAY] };
    await expect(askAllowed(service, makeInput({ question }))).resolves.toMatchObject({ advice: { topic: "weight", namedFoods: [] } });
  });

  it("gives up with the reason after a refused answer and does not ask again", async () => {
    const { service, chat } = setup({ ...REPLY, action: "Uống thuốc sau khi ăn {M1}." });
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "medical" });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("gives its own reason when the AI found no way that suits", async () => {
    const { service } = setup({ way: "", action: "", foodIds: [], sourceIds: [] });
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "no_way" });
  });

  it("refuses an action shown before", async () => {
    const recent = [{ dateKey: "2026-12-25", topic: "salt" as const, actionKey: null, action: SHOWN, feedback: null }];
    await expect(askAllowed(setup().service, makeInput({ recent }))).resolves.toEqual({ reason: "repeat" });
  });

  it("answers with an error when the AI fails", async () => {
    const { service, chat } = setup();
    chat.mockRejectedValue(new Error(`HTTP 500: ${FOOD}`));
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "error" });
  });
});

describe("AdviceAiService second reader", () => {
  const WAY: Way = { ...ANY_WAY, text: "Noodles in broth: leave the broth." };
  const asked = (changes: Partial<AdviceAiInput> = {}) => {
    const { foods } = makeInput().data;
    return makeInput({ question: { topic: "salt", foods, ways: [ANY_WAY, WAY] }, ...changes });
  };

  it("gets the chosen way, the name of the food in the language and the sentence with its code", async () => {
    const { service, chat } = setup({ ...REPLY, way: "W2" });
    await askAllowed(service, asked());
    expect(dataOf(chat.mock.calls[1][0])).toEqual({ instruction: WAY.text, food: FOOD, sentence: REPLY.action });
  });

  it("gets the name in the language of the advice", async () => {
    const { service, chat } = setup({ ...REPLY, action: "Leave the broth when you eat {M1}." });
    await askAllowed(service, makeInput({ language: "en" }));
    expect(dataOf(chat.mock.calls[1][0]).food).toBe("Pho");
  });

  it("gets no food for an advice without one", async () => {
    const { service, chat } = setup({ way: "W1", action: "Đi bộ một quãng ngắn sau bữa tới.", foodIds: [], sourceIds: [] });
    await askAllowed(service, makeInput({ question: { topic: "weight", foods: makeInput().data.foods, ways: [ANY_WAY] } }));
    expect(dataOf(chat.mock.calls[1][0])).toEqual({ instruction: "Any.", sentence: "Đi bộ một quãng ngắn sau bữa tới." });
  });

  it("gets nothing that depends on the person", async () => {
    const person = asked();
    Object.assign(person.data, { ageGroup: "65-74", weighIns: { fastLoss: true, today: true } });
    person.data.profile = { age: 71, sex: "male", heightCm: 171, weightKg: 83, conditions: ["high_cholesterol"], allergies: ["Shellfish"] };
    person.recent = [{ dateKey: "2026-12-25", topic: "salt", actionKey: null, action: "Chọn món khác.", feedback: "not_for_me" }];
    const sent = [];
    for (const input of [asked(), person]) {
      const { service, chat } = setup();
      await askAllowed(service, input);
      sent.push(chat.mock.calls[1][0]);
    }
    expect(sent[1]).toEqual(sent[0]);
  });

  it.each([
    ["no", '{"answer":"no"}'], ["yes with a condition", '{"answer":"Yes, but"}'], ["broken JSON", '{"answer":"yes"'],
    ["more keys", '{"answer":"yes","note":"adds salt"}'], ["nothing", ""],
  ])("refuses the sentence on %s, and does not ask again", async (_case, verdict) => {
    const { service, chat } = setup(REPLY, [], async () => verdict);
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "second_reader" });
    expect(chat).toHaveBeenCalledTimes(2);
    expect(logLines()).toEqual(["[ADVICE-AI] reason=second_reader latencyMs=0"]);
  });

  it("answers with an error when the second call fails", async () => {
    const { service } = setup(REPLY, [], () => Promise.reject(new Error(`HTTP 500: ${FOOD}`)));
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "error" });
    expect(logLines()).toEqual(["[ADVICE-AI] reason=error latencyMs=0"]);
  });

  it("shares the 20 seconds with the search and the first call, and is stopped when they are over", async () => {
    const { service, chat, retrieve } = setup(REPLY, [], never);
    const answered = chat.getMockImplementation()!;
    retrieve.mockImplementation(never);
    chat.mockImplementation(async (messages, options) => {
      if (!isSecondReader(messages)) await new Promise((resolve) => setTimeout(resolve, 10_000));
      return answered(messages, options);
    });
    const answer = watch(askAllowed(service, makeInput()));
    // Four for the search, ten for the first call, and what is left for the second.
    await jest.advanceTimersByTimeAsync(19_999);
    expect(chat).toHaveBeenCalledTimes(2);
    const { signal } = chat.mock.calls[1][1] as { signal: AbortSignal };
    expect([answer.value, signal.aborted]).toEqual([undefined, false]);
    await jest.advanceTimersByTimeAsync(1);
    expect([answer.value, signal.aborted]).toEqual([{ reason: "timeout" }, true]);
  });

  it("is not asked when the first answer comes after the time is over", async () => {
    const { service, chat } = setup();
    let reply: (text: string) => void = () => undefined;
    chat.mockImplementation(() => new Promise((resolve) => { reply = resolve; }));
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(20_000);
    reply(JSON.stringify(REPLY));
    await jest.advanceTimersByTimeAsync(1000);
    expect(answer.value).toEqual({ reason: "timeout" });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("is not asked when the permission was taken back during the first call", async () => {
    const { service, chat } = setup();
    const maySend = jest.fn(async () => false).mockResolvedValueOnce(true);
    await expect(service.ask(makeInput(), maySend)).resolves.toEqual({ reason: "not_allowed" });
    expect(chat).toHaveBeenCalledTimes(1);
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
    await expect(answer).resolves.toMatchObject({ advice: { topic: "salt", sources: [] } });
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

  it("searches for the topic of the question", async () => {
    const { service, retrieve } = setup();
    const { data } = makeInput();
    for (const topic of ["saturated_fat", "habit"] as const) {
      await askAllowed(service, makeInput({ question: { topic, foods: data.foods, ways: [ANY_WAY] } }));
    }
    expect(retrieve.mock.calls.map(([question]) => question)).toEqual([expect.stringMatching(/saturated fat/), expect.stringMatching(/vegetables/)]);
  });

  it("shows the title and address of a source the AI used", async () => {
    const { service, sentReferences } = setup({ ...REPLY, sourceIds: ["S1"] }, [chunk(), chunk({ content: "Source: https://www.maff.go.jp/a\nText" })]);
    await expect(askAllowed(service, makeInput())).resolves.toMatchObject({
      advice: { sources: [{ title: "Less salt from soups", url: "https://www.mhlw.go.jp/salt" }] },
    });
    expect(sentReferences()).toEqual([
      { id: "S1", title: "Less salt from soups", text: "Leave the broth in the bowl." },
      { id: "S2", title: "Less salt from soups", text: "Text" },
    ]);
  });

  it("does not show a source the AI did not use, and refuses one that does not exist", async () => {
    await expect(askAllowed(setup(REPLY, [chunk()]).service, makeInput())).resolves.toMatchObject({ advice: { sources: [] } });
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
    ["a refused answer", { ...REPLY, action: "Bỏ bữa tối sau khi ăn {M1}." }, "eat_less"],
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
