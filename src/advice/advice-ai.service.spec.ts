import { Logger } from "@nestjs/common";
import { AdviceAiService } from "./advice-ai.service";
import { adviceGate } from "./advice-gate";
import type { AdvicePromptInput } from "./advice-prompt";
import type { Way } from "./advice-ways";
import type { AdviceData, AdviceFact } from "./types";

/** Fits every sentence. */
const ANY_WAY: Way = { text: "Any.", says: { vi: [], ja: [], en: [] } };
const FOOD = "Phở bò Hà Nội";
const SALT: AdviceFact = { id: "F1", kind: "salt_avg", topic: "salt", value: 11, over: true, days: 5 };

function makeInput(changes: Partial<AdvicePromptInput> = {}): AdvicePromptInput {
  const profile = { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] };
  const data: AdviceData = {
    profile, ageGroup: "30-49", fullDays: 5, facts: [SALT],
    foods: [{ id: "M1", name: { vi: FOOD, ja: "フォー", en: "Pho" }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor: ["salt"] }],
    safeNames: { vi: [], ja: [], en: [] }, weighIns: { fastLoss: false, today: false },
    coverage: { salt: 0.8, saturatedFat: 0.7 }, limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
    diaryKey: "d", profileKey: "p",
  };
  return { data, gate: adviceGate(profile), question: { topic: "salt", foods: data.foods, ways: [ANY_WAY] }, language: "vi", recent: [], ...changes };
}

const REPLY = { way: "W1", action: "Để lại phần nước dùng khi ăn {M1}.", foodIds: ["M1"], sourceIds: [] };
const SHOWN = `Để lại phần nước dùng khi ăn ${FOOD}.`;

const askAllowed = (service: AdviceAiService, input: AdvicePromptInput) => service.ask(input, async () => true);
const never = () => new Promise<never>(() => undefined);

type Messages = { role: string; content: string }[];
const YES = '{"answer":"yes"}';
const dataOf = (messages: Messages) => JSON.parse(/<data>\n(.*)\n<\/data>/.exec(messages[1].content)![1]);
/** The second call, which judges a finished sentence. */
const isSecondReader = (messages: Messages) => "sentence" in dataOf(messages);

function setup(reply: unknown = REPLY, secondReader: () => Promise<string> = async () => YES) {
  const chat = jest.fn((messages: Messages, _options?: unknown): Promise<string> =>
    isSecondReader(messages) ? secondReader() : Promise.resolve(typeof reply === "string" ? reply : JSON.stringify(reply)));
  return { service: new AdviceAiService({ chat } as never), chat };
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
      advice: { topic: "salt", action: SHOWN, namedFoods: [FOOD] },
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

  it("refuses an action shown before", async () => {
    const recent = [{ dateKey: "2026-12-25", topic: "salt" as const, action: SHOWN }];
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
  const asked = (changes: Partial<AdvicePromptInput> = {}) => {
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
    person.recent = [{ dateKey: "2026-12-25", topic: "salt", action: "Chọn món khác." }];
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
  ])("refuses the sentence on %s", async (_case, verdict) => {
    const { service, chat } = setup(REPLY, async () => verdict);
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "repeat" });
    // The second attempt brought the same sentence, which is not judged again.
    expect(chat).toHaveBeenCalledTimes(3);
    expect(logLines()).toEqual(["[ADVICE-AI] reason=repeat firstReason=second_reader latencyMs=0"]);
  });

  it("answers with an error when the second call fails", async () => {
    const { service } = setup(REPLY, () => Promise.reject(new Error(`HTTP 500: ${FOOD}`)));
    await expect(askAllowed(service, makeInput())).resolves.toEqual({ reason: "error" });
    expect(logLines()).toEqual(["[ADVICE-AI] reason=error latencyMs=0"]);
  });

  it("shares the 20 seconds with the first call, and is stopped when they are over", async () => {
    const { service, chat } = setup(REPLY, never);
    const answered = chat.getMockImplementation()!;
    chat.mockImplementation(async (messages, options) => {
      if (!isSecondReader(messages)) await new Promise((resolve) => setTimeout(resolve, 4000));
      return answered(messages, options);
    });
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(19_999);
    // The writer, the second reader, and the second reader once more.
    const signals = chat.mock.calls.slice(1).map(([, options]) => (options as { signal: AbortSignal }).signal);
    expect([answer.value, ...signals.map(({ aborted }) => aborted)]).toEqual([undefined, false, false]);
    await jest.advanceTimersByTimeAsync(1);
    expect([answer.value, ...signals.map(({ aborted }) => aborted)]).toEqual([{ reason: "timeout" }, true, true]);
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
    expect(chat.mock.calls.filter(([messages]) => isSecondReader(messages))).toEqual([]);
  });

  it("is not asked when the permission was taken back during the first call", async () => {
    const { service, chat } = setup();
    const maySend = jest.fn(async () => false).mockResolvedValueOnce(true);
    await expect(service.ask(makeInput(), maySend)).resolves.toEqual({ reason: "not_allowed" });
    expect(chat).toHaveBeenCalledTimes(1);
  });
});

describe("AdviceAiService second attempt", () => {
  const WAYS = ["Leave the broth.", "Take less sauce.", "Pick another topping."].map((text): Way => ({ ...ANY_WAY, text }));
  const asked = () => makeInput({ question: { topic: "salt", foods: makeInput().data.foods, ways: WAYS } });
  const MEDICAL = { ...REPLY, action: "Uống thuốc sau khi ăn {M1}." };
  /** Answers the writing calls in turn, and the second reader with yes. */
  function answering(...replies: (object | Error)[]) {
    const context = setup();
    context.chat.mockImplementation(async (messages) => {
      if (isSecondReader(messages)) return YES;
      const next = replies.shift();
      if (next instanceof Error) throw next;
      return JSON.stringify(next);
    });
    return context;
  }

  it("returns the second sentence when the first was refused", async () => {
    const { service, chat } = answering(MEDICAL, { ...REPLY, way: "W2" });
    await expect(askAllowed(service, asked())).resolves.toMatchObject({ advice: { action: SHOWN } });
    expect(chat).toHaveBeenCalledTimes(3);
    expect(logLines()).toEqual(["[ADVICE-AI] reason=ok firstReason=medical latencyMs=0"]);
  });

  it("also comes after a sentence that the second reader refused, and is read by it too", async () => {
    const { service, chat } = setup();
    const other = { ...REPLY, way: "W2", action: "Khi ăn {M1}, để lại phần nước dùng." };
    chat.mockResolvedValueOnce(JSON.stringify(REPLY)).mockResolvedValueOnce('{"answer":"no"}').mockResolvedValueOnce(JSON.stringify(other));
    await expect(askAllowed(service, asked())).resolves.toMatchObject({ advice: { action: `Khi ăn ${FOOD}, để lại phần nước dùng.` } });
    expect(chat).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["the refused sentence under another way", { ...REPLY, way: "W2" }],
    ["another sentence of the refused way", { ...REPLY, action: "Khi ăn {M1}, để lại phần nước dùng." }],
  ])("refuses %s without asking the second reader again", async (_case, second) => {
    const { service, chat } = setup();
    chat.mockResolvedValueOnce(JSON.stringify(REPLY)).mockResolvedValueOnce('{"answer":"no"}').mockResolvedValueOnce(JSON.stringify(second));
    await expect(askAllowed(service, asked())).resolves.toEqual({ reason: "repeat" });
    expect(chat).toHaveBeenCalledTimes(3);
  });

  it("shows no code in the example that is not offered", async () => {
    const { service, chat } = answering(MEDICAL, { ...REPLY, way: "W2" });
    await askAllowed(service, asked());
    expect(chat.mock.calls[0][0][0].content).toContain('{"way":"W1","action":"","foodIds":["M1"],"sourceIds":[]}');
    expect(chat.mock.calls[1][0][0].content).toContain('{"way":"W2","action":"","foodIds":["M1"],"sourceIds":[]}');
  });

  it("does not offer the refused way again, and leaves the codes of the others", async () => {
    const { service, chat } = answering({ ...MEDICAL, way: "W2" }, { ...REPLY, way: "W3" });
    await askAllowed(service, asked());
    const [first, second, reader] = chat.mock.calls.map(([messages]) => messages);
    expect(first[0].content).toContain("- W2: Take less sauce.");
    expect(second[0].content).toContain("- W1: Leave the broth.\n- W3: Pick another topping.\n");
    expect(second[0].content).not.toContain("Take less sauce.");
    expect(second[1]).toEqual(first[1]);
    expect(dataOf(reader).instruction).toBe("Pick another topping.");
  });

  it("offers the only way there is again", async () => {
    const { service, chat } = answering(MEDICAL, REPLY);
    await expect(askAllowed(service, makeInput())).resolves.toHaveProperty("advice");
    expect(chat.mock.calls[1][0]).toEqual(chat.mock.calls[0][0]);
  });

  it("is the last one", async () => {
    const { service, chat } = answering(MEDICAL, { ...REPLY, way: "W2", action: "Bỏ bữa tối sau khi ăn {M1}." }, REPLY);
    await expect(askAllowed(service, asked())).resolves.toEqual({ reason: "eat_less" });
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it.each<[string, object | Error, string]>([
    ["the AI found no way that suits", { way: "", action: "", foodIds: [], sourceIds: [] }, "no_way"],
    ["the call failed", new Error("HTTP 500"), "error"],
  ])("is not made when %s", async (_case, reply, reason) => {
    const { service, chat } = answering(reply, REPLY);
    await expect(askAllowed(service, asked())).resolves.toEqual({ reason });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("is not made when the permission was taken back meanwhile", async () => {
    const { service, chat } = answering(MEDICAL, REPLY);
    const maySend = jest.fn(async () => false).mockResolvedValueOnce(true);
    await expect(service.ask(asked(), maySend)).resolves.toEqual({ reason: "not_allowed" });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("shares the 20 seconds with the first", async () => {
    const { service, chat } = setup();
    chat.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      return JSON.stringify(MEDICAL);
    }).mockImplementation(never);
    const answer = watch(askAllowed(service, asked()));
    await jest.advanceTimersByTimeAsync(19_999);
    expect(answer.value).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    expect(answer.value).toEqual({ reason: "timeout" });
    expect(logLines()).toEqual(["[ADVICE-AI] reason=timeout firstReason=medical resent=1 latencyMs=20000"]);
  });
});

describe("AdviceAiService permission", () => {
  it("is needed before anything is sent", async () => {
    const { service, chat } = setup();
    await expect(service.ask(makeInput(), async () => false)).resolves.toEqual({ reason: "not_allowed" });
    expect(chat).not.toHaveBeenCalled();
    expect(logLines()).toEqual(["[ADVICE-AI] reason=not_allowed latencyMs=0"]);
  });

  it("counts as missing when it cannot be read", async () => {
    const { service, chat } = setup();
    await expect(service.ask(makeInput(), () => Promise.reject(new Error("down")))).resolves.toEqual({ reason: "error" });
    expect(chat).not.toHaveBeenCalled();
  });
});

describe("AdviceAiService time limits", () => {
  it("gives up after 20 seconds, and drops an answer that comes later", async () => {
    const { service, chat } = setup();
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
    expect(logLines()).toEqual(["[ADVICE-AI] reason=timeout resent=1 latencyMs=20000"]);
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

describe("AdviceAiService call without an answer", () => {
  const signalOf = (call: unknown[]) => (call[1] as { signal: AbortSignal }).signal;
  const after = (ms: number, reply: () => string) => () => new Promise<string>((resolve, reject) => {
    setTimeout(() => { try { resolve(reply()); } catch (error) { reject(error as Error); } }, ms);
  });
  const fails = () => { throw new Error("HTTP 503"); };
  const written = () => JSON.stringify(REPLY);

  it("is sent once more after 5 seconds, just the same, and the answer of that one counts", async () => {
    const { service, chat } = setup();
    chat.mockImplementationOnce(never);
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(4999);
    expect(chat).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(answer.value).toHaveProperty("advice");
    const [first, again] = chat.mock.calls;
    // The trial knows by this that it is not another sentence.
    expect(again[0]).toBe(first[0]);
    expect(again[1]).toEqual({ sensitive: true, retry: false, signal: expect.any(AbortSignal) });
    expect(signalOf(first).aborted).toBe(true);
    expect(logLines()).toEqual(["[ADVICE-AI] reason=ok resent=1 latencyMs=5000"]);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("is sent once more also for the second reader", async () => {
    let calls = 0;
    const { service, chat } = setup(REPLY, () => (++calls === 1 ? never() : Promise.resolve(YES)));
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(5000);
    expect(answer.value).toHaveProperty("advice");
    expect(chat).toHaveBeenCalledTimes(3);
  });

  it("may still answer after the second was sent, which is then stopped", async () => {
    const { service, chat } = setup();
    chat.mockImplementationOnce(after(7000, written)).mockImplementationOnce(never);
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(7000);
    expect(answer.value).toHaveProperty("advice");
    expect(signalOf(chat.mock.calls[1]).aborted).toBe(true);
  });

  it.each([["the first", [6000, fails], [4000, written]], ["the second", [9000, written], [1000, fails]]] as const)(
    "waits for the other when %s fails", async (_case, one, two) => {
      const { service, chat } = setup();
      chat.mockImplementationOnce(after(...one)).mockImplementationOnce(after(...two));
      const answer = watch(askAllowed(service, makeInput()));
      await jest.advanceTimersByTimeAsync(9000);
      expect(answer.value).toHaveProperty("advice");
    });

  it("is an error when both fail", async () => {
    const { service, chat } = setup();
    chat.mockImplementation(after(6000, fails));
    const answer = watch(askAllowed(service, makeInput()));
    await jest.advanceTimersByTimeAsync(11_000);
    expect(answer.value).toEqual({ reason: "error" });
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("is not one that waits for a slow permission", async () => {
    const { service, chat } = setup();
    chat.mockImplementationOnce(after(1000, written));
    const delays = [5500];
    const maySend = () => new Promise<boolean>((resolve) => { setTimeout(() => resolve(true), delays.shift() ?? 0); });
    const answer = watch(service.ask(makeInput(), maySend));
    await jest.advanceTimersByTimeAsync(7000);
    expect(answer.value).toHaveProperty("advice");
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("still counts when the permission for the second cannot be read", async () => {
    const { service, chat } = setup();
    chat.mockImplementationOnce(after(7000, written));
    const maySend = jest.fn(async () => true).mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("down"));
    const answer = watch(service.ask(makeInput(), maySend));
    await jest.advanceTimersByTimeAsync(7000);
    expect(answer.value).toHaveProperty("advice");
  });

  it("is not sent again when the permission was taken back meanwhile", async () => {
    const { service, chat } = setup();
    chat.mockImplementation(never);
    const maySend = jest.fn(async () => false).mockResolvedValueOnce(true);
    const answer = watch(service.ask(makeInput(), maySend));
    await jest.advanceTimersByTimeAsync(5000);
    expect(answer.value).toEqual({ reason: "not_allowed" });
    expect(chat).toHaveBeenCalledTimes(1);
    expect(signalOf(chat.mock.calls[0]).aborted).toBe(true);
  });
});

describe("AdviceAiService log", () => {
  it.each<[string, unknown, string]>([
    ["an accepted answer", REPLY, "ok"],
    ["a refused answer", { ...REPLY, action: "Bỏ bữa tối sau khi ăn {M1}." }, "eat_less firstReason=eat_less"],
    ["no JSON", `${FOOD} is great`, "shape firstReason=shape"],
  ])("has only the reason and the time for %s", async (_case, reply, reason) => {
    await askAllowed(setup(reply).service, makeInput());
    expect(logLines()).toEqual([`[ADVICE-AI] reason=${reason} latencyMs=0`]);
  });

  it("has nothing from a failed call", async () => {
    const { service, chat } = setup();
    chat.mockRejectedValue(new Error(FOOD));
    await askAllowed(service, makeInput());
    expect(logLines()).toEqual(["[ADVICE-AI] reason=error latencyMs=0"]);
  });
});
