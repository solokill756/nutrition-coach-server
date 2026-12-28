import { Logger } from "@nestjs/common";
import { type AdviceAiOutcome, AdviceAiService } from "./advice-ai.service";
import type { AdviceAiCalls, AdviceAiCallService } from "./advice-ai-call.service";
import type { AdvicePromptInput } from "./advice-prompt";
import type { AdviceStoreService, NewAdvice } from "./advice-store.service";
import type { AdviceContent, AiAction, StoredAdvice } from "./advice-view";
import { AdviceService } from "./advice.service";
import type { AdviceData, AdviceFact, AdviceFood, AdviceLanguage, AdviceProfile, AdviceTopic } from "./types";

const JAPAN = 540;
const DAY_MS = 86_400_000;
const HEALTHY: AdviceProfile = { age: 30, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] };
const UNDERWEIGHT = { ...HEALTHY, weightKg: 40 };

const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number, over = false, days?: number): AdviceFact =>
  ({ id, kind, topic, value, over, ...(days ? { days } : {}) });
const SALT = [fact("F1", "salt_avg", "salt", 11, true, 3), fact("F2", "salt_limit", "salt", 7.5)];
const ENERGY = [
  fact("F3", "energy_avg", "energy", 2400, true, 3), fact("F4", "energy_target", "energy", 1850), fact("F5", "energy_left", "energy", 300),
];
const REST = [
  fact("F6", "weight_change", "weight", -1, false, 21), fact("F7", "water_avg", "water", 1200), fact("F8", "water_target", "water", 2000),
];
const ALL_FACTS = [...SALT, ...ENERGY, ...REST];

const NOODLES: AdviceFood = {
  id: "M1", name: { vi: "Mì ly", ja: "カップ麺", en: "Cup noodles" }, calories: 350, saltG: 5.2, saturatedFatG: null, times: 3,
  topFor: ["salt"],
};
// Free of every allergen the app knows, unlike instant noodles.
const PICKLES: AdviceFood = { ...NOODLES, name: { vi: "Dưa muối", ja: "漬物", en: "Pickles" } };
const RICE: AdviceFood = {
  id: "M2", name: { vi: "Cơm trắng", ja: "白ご飯", en: "White rice" }, calories: 250, saltG: 0, saturatedFatG: 0.2, times: 5, topFor: [],
};

type Row = StoredAdvice & { userId: number };
type NewRow = Omit<Row, "id" | "createdAt">;

/** The Advice table. Every call takes a moment. */
class MemoryStore implements Pick<AdviceStoreService, "recent" | "insertAi"> {
  rows: Row[] = [];
  deleted = false;

  async recent(userId: number, fromKey: string): Promise<StoredAdvice[]> {
    await null;
    return this.rows.filter((row) => row.userId === userId && row.dateKey >= fromKey)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.id - a.id)
      .map(({ userId: _userId, ...row }) => structuredClone(row));
  }

  async insertAi(userId: number, dateKey: string, language: AdviceLanguage, { topic, content, profileKey }: NewAdvice) {
    await null;
    if (!this.deleted) this.add({ userId, dateKey, language, origin: "ai", topic, content, profileKey });
  }

  add(row: NewRow): number {
    const id = this.rows.length + 1;
    this.rows.push({ ...row, content: structuredClone(row.content), id, createdAt: new Date() });
    return id;
  }
}

type CallDay = { count: number; lastAt: Date; lastLanguage: AdviceLanguage; runningUntil: Date | null };

/** The AdviceAiCall table for one person. Follows the conditions of its SQL. */
class MemoryCalls implements Pick<AdviceAiCallService, "get" | "claim" | "release"> {
  days = new Map<string, CallDay>();
  /** The process stopped before it could give the turn back. */
  dies = false;

  async get(_userId: number, dateKey: string): Promise<AdviceAiCalls> {
    await null;
    const day = this.days.get(dateKey);
    return {
      used: this.used(dateKey),
      isRunning: this.isRunning(),
      last: day ? { at: day.lastAt, language: day.lastLanguage, isOver: day.runningUntil === null } : null,
    };
  }

  async claim(_userId: number, dateKey: string, language: AdviceLanguage, _diaryKey: string, usedBefore: number) {
    await null;
    const used = this.used(dateKey);
    if (this.isRunning() || used !== usedBefore || used >= 3) return null;
    const lastAt = new Date();
    const runningUntil = new Date(Date.now() + 30_000);
    const count = (this.days.get(dateKey)?.count ?? 0) + 1;
    this.days.set(dateKey, { count, lastAt, lastLanguage: language, runningUntil });
    return runningUntil.toISOString();
  }

  async release(_userId: number, dateKey: string, turn: string) {
    await null;
    const day = this.days.get(dateKey);
    if (!this.dies && day?.runningUntil?.toISOString() === turn) day.runningUntil = null;
  }

  private used(dateKey: string) {
    return [...this.days].filter(([key]) => key >= dateKey)
      .reduce((total, [, { count }]) => total + count, 0);
  }

  private isRunning() {
    return [...this.days.values()].some(({ runningUntil }) => runningUntil !== null && runningUntil.getTime() > Date.now());
  }
}

const EMPTY_CONTENT: AdviceContent = {
  title: "", observation: "", action: "", figures: [], foods: [], namedFoods: [], coverage: null, limitSource: null,
};
const aiAction = (action: string, food: string): AiAction => ({ topic: "salt", action, namedFoods: [food] });
const AI_ACTION: Record<AdviceLanguage, AiAction> = {
  vi: aiAction("Để lại nước dùng của Mì ly.", "Mì ly"), ja: aiAction("「カップ麺」の汁を残しましょう。", "カップ麺"),
  en: aiAction("Leave the broth of Cup noodles.", "Cup noodles"),
};

function setup(changes: Partial<AdviceData> = {}) {
  const person = {
    consent: null as boolean | null,
    aiEnabled: undefined as string | undefined,
    data: {
      profile: HEALTHY, ageGroup: "30-49", fullDays: 3, facts: ALL_FACTS, foods: [NOODLES, RICE],
      coverage: { salt: 0.85, saturatedFat: 0.4 }, limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
      safeNames: { vi: ["Mì ly", "Dưa muối"], ja: ["カップ麺"], en: ["Cup noodles"] }, weighIns: { fastLoss: false, today: false },
      diaryKey: "diary", profileKey: "profile", ...changes,
    } as AdviceData,
  };
  const store = new MemoryStore();
  const facts = { load: jest.fn(async (_userId: number, _todayKey: string, _tz: number) => person.data) };
  const calls = new MemoryCalls();
  const ask = jest.fn(async (input: AdvicePromptInput, _maySend: () => Promise<boolean>): Promise<AdviceAiOutcome> => ({ advice: AI_ACTION[input.language] }));
  const service = new AdviceService(
    facts as never, { get: async () => person.consent } as never, store as unknown as AdviceStoreService,
    calls as unknown as AdviceAiCallService, { ask } as never,
    { get: (key: string) => (key === "ADVICE_AI_ENABLED" ? person.aiEnabled : undefined) } as never,
  );
  const today = (language: AdviceLanguage = "vi") => service.today(7, language, JAPAN);
  const change = (next: Partial<AdviceData>) => { person.data = { ...person.data, ...next }; };
  const generate = (language: AdviceLanguage = "vi") => service.generate(7, language, JAPAN);
  return { service, store, person, facts, today, change, calls, ask, generate };
}

const minutesLater = (minutes: number) => jest.setSystemTime(Date.now() + minutes * 60_000);

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-27T03:00:00Z"), doNotFake: ["nextTick", "queueMicrotask"] }));
afterEach(() => jest.useRealTimers());

describe("AdviceService.today without advice", () => {
  it("asks for more full days first", async () => {
    const { today, store } = setup({ fullDays: 1 });
    await expect(today()).resolves.toEqual({
      id: null, origin: "not_enough_data", language: "vi", dateKey: "2026-12-27", topic: null, title: null, observation: null,
      action: null, figures: [], foods: [], coverage: null, limitSource: null, sources: [], daysNeeded: 2, hasAllergies: false,
      askDoctor: false, consent: null, aiAvailable: false, aiState: null, canGenerate: false,
    });
    expect(store.rows).toEqual([]);
  });

  it.each<[string, Partial<AdviceProfile>, boolean]>([
    ["a condition outside the allowed ones", { conditions: ["kidney_disease"] }, true],
    ["such a condition besides an allowed one", { conditions: ["hypertension", "gout"] }, true],
    ["being under 18", { age: 17 }, false],
    ["an unknown age", { age: null, weightKg: 60 }, false],
    ["being under 18 with hypertension", { age: 17, conditions: ["hypertension"] }, false],
    ["being under 18 with diabetes", { age: 17, conditions: ["diabetes"] }, true],
  ])("shows plain figures only, for %s", async (_case, profile, askDoctor) => {
    for (const fullDays of [1, 3]) {
      const { today, store } = setup({ fullDays, profile: { ...HEALTHY, ...profile } });
      const view = await today();
      expect(view).toMatchObject({
        id: null, origin: "figures_only", topic: null, title: null, observation: null, action: null, limitSource: null,
        daysNeeded: 0, askDoctor, canGenerate: false,
      });
      // The limits are left out even if the facts had them.
      expect(view.figures).toEqual([
        { kind: "salt_avg", text: "ít nhất 11 g muối mỗi ngày" },
        { kind: "energy_avg", text: "ít nhất 2.400 kcal mỗi ngày" },
        { kind: "weight_change", text: "giảm 1 kg trong 21 ngày" },
        { kind: "water_avg", text: "đã ghi 1.200 ml nước mỗi ngày" },
      ]);
      expect(store.rows).toEqual([]);
    }
  });

  it("shows no energy or weight figures to an underweight person", async () => {
    const { today } = setup({ profile: { ...UNDERWEIGHT, conditions: ["diabetes"] } });
    expect((await today()).figures.map(({ kind }) => kind)).toEqual(["salt_avg", "water_avg"]);
  });
});

describe("AdviceService.today before the AI wrote", () => {
  it("shows the figures with their limits, and no sentence", async () => {
    const { today, store } = setup();
    await expect(today()).resolves.toEqual({
      id: null, origin: "figures_only", language: "vi", dateKey: "2026-12-27", topic: null, title: null, observation: null, action: null,
      figures: [
        { kind: "salt_avg", text: "ít nhất 11 g muối mỗi ngày" }, { kind: "salt_limit", text: "mức khuyên là dưới 7,5 g muối mỗi ngày" },
        { kind: "energy_avg", text: "ít nhất 2.400 kcal mỗi ngày" }, { kind: "energy_target", text: "mục tiêu 1.850 kcal mỗi ngày" },
        { kind: "energy_left", text: "còn nhiều nhất 300 kcal hôm nay" },
        { kind: "weight_change", text: "giảm 1 kg trong 21 ngày" },
        { kind: "water_avg", text: "đã ghi 1.200 ml nước mỗi ngày" }, { kind: "water_target", text: "mục tiêu 2.000 ml nước mỗi ngày" },
      ],
      foods: [], coverage: null, limitSource: null, sources: [], daysNeeded: 0, hasAllergies: false, askDoctor: false, consent: null,
      aiAvailable: false, aiState: null, canGenerate: false,
    });
    expect(store.rows).toEqual([]);
  });

  it("uses the person's own calendar day", async () => {
    jest.setSystemTime(new Date("2026-12-27T15:30:00Z"));
    const { today, facts } = setup();
    expect((await today()).dateKey).toBe("2026-12-28");
    expect(facts.load).toHaveBeenCalledWith(7, "2026-12-28", JAPAN);
  });

  it("never shows a figure of a topic that is not allowed", async () => {
    const { today } = setup({ profile: { ...UNDERWEIGHT, conditions: ["hypertension"] }, facts: ALL_FACTS });
    expect((await today()).figures.map(({ kind }) => kind)).toEqual(["salt_avg", "salt_limit"]);
  });

  it("says nothing about weight to a person who lost weight fast", async () => {
    const { today } = setup({ weighIns: { fastLoss: true, today: false } });
    expect((await today()).figures.map(({ kind }) => kind)).not.toContain("weight_change");
  });

  it("tells a person with an allergy apart, ignoring blank ones", async () => {
    expect((await setup({ profile: { ...HEALTHY, allergies: ["Shellfish"] } }).today()).hasAllergies).toBe(true);
    expect((await setup({ profile: { ...HEALTHY, allergies: [" "] } }).today()).hasAllergies).toBe(false);
  });

  // Left in the database from when the app wrote the advice of a day without AI.
  it.each<[string, boolean | null, string]>([
    ["with AI on", true, "true"], ["without consent", null, "true"], ["with AI off", true, "false"],
  ])("never shows a prepared sentence of an earlier version, %s", async (_case, consent, aiEnabled) => {
    const { today, generate, ask, person, store } = setup();
    Object.assign(person, { consent, aiEnabled });
    ask.mockResolvedValue({ reason: "medical" });
    store.add({
      userId: 7, dateKey: "2026-12-27", language: "vi", origin: "fixed", topic: "salt", profileKey: "profile",
      content: { ...EMPTY_CONTENT, title: "Câu cũ", observation: "Câu cũ", action: "Câu cũ", namedFoods: ["Mì ly"] },
    });
    for (const view of [await today(), await generate(), await today()]) {
      expect(view).toMatchObject({ id: null, origin: "figures_only", action: null });
      expect(JSON.stringify(view)).not.toContain("Câu cũ");
    }
    expect(store.rows).toHaveLength(1);
  });
});

describe("AdviceService.today with stored AI advice", () => {
  // Written this morning. The diary has other figures by now.
  const CONTENT: AdviceContent = {
    title: "Tiêu đề cũ", observation: "Bạn ăn ít nhất 9 g muối mỗi ngày.", action: "Để lại nước dùng của Mì ly.",
    figures: [{ kind: "salt_avg", text: "ít nhất 9 g muối mỗi ngày" }], foods: [{ name: "Phở", saltG: 4, saturatedFatG: 2, calories: 500 }],
    namedFoods: ["Mì ly"], coverage: 0.7, limitSource: "custom",
  };

  function withAi(changes: Partial<AdviceData> = {}, row: Partial<Row> = {}, content: Partial<AdviceContent> = {}) {
    const context = setup(changes);
    context.person.consent = true;
    context.person.aiEnabled = "true";
    context.store.add({
      userId: 7, dateKey: "2026-12-27", language: "vi", origin: "ai", topic: "salt",
      profileKey: "profile", ...row, content: { ...CONTENT, ...content },
    });
    return context;
  }

  it("shows its action, and everything else from the current data", async () => {
    const { today, store } = withAi();
    await expect(today()).resolves.toEqual({
      id: 1, origin: "ai", language: "vi", dateKey: "2026-12-27", topic: "salt", title: "Muối đang cao hơn mức đề ra",
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ly.",
      action: CONTENT.action,
      figures: [
        { kind: "salt_avg", text: "ít nhất 11 g muối mỗi ngày" }, { kind: "salt_limit", text: "mức khuyên là dưới 7,5 g muối mỗi ngày" },
      ],
      foods: [
        { name: "Mì ly", saltG: 5.2, saturatedFatG: null, calories: 350 },
        { name: "Cơm trắng", saltG: 0, saturatedFatG: 0.2, calories: 250 },
      ],
      coverage: 0.85, limitSource: "japan_2025", sources: [], daysNeeded: 0, hasAllergies: false, askDoctor: false, consent: true,
      aiAvailable: true, aiState: null, canGenerate: false,
    });
    expect(store.rows[0].content).toEqual(CONTENT);
  });

  it("still shows one stored with a list of documents, without the list", async () => {
    const old = { sources: [{ title: "Less salt", url: "https://www.mhlw.go.jp/" }] };
    expect(await withAi({}, {}, old as Partial<AdviceContent>).today()).toMatchObject({ origin: "ai", action: CONTENT.action, sources: [] });
  });

  it("shows the newest one", async () => {
    const { today, store } = withAi();
    store.add({ ...store.rows[0], content: { ...CONTENT, action: "Mới hơn." } });
    expect((await today()).action).toBe("Mới hơn.");
  });

  it("hides it when its topic is no longer one for today, and shows it again when it is", async () => {
    const { today, change } = withAi();
    change({ facts: [{ ...SALT[0], over: false }, ...REST] });
    expect((await today()).origin).toBe("figures_only");
    change({ facts: SALT });
    expect((await today()).origin).toBe("ai");
  });

  it("hides it when its food is no longer in the diary", async () => {
    const { today, change } = withAi();
    change({ safeNames: { vi: ["Dưa muối"], ja: [], en: [] } });
    expect((await today()).origin).toBe("figures_only");
  });

  it.each<[string, Partial<Row>]>([
    ["another day", { dateKey: "2026-12-26" }],
    ["another language", { language: "ja" }],
    ["another profile", { profileKey: "old profile" }],
  ])("does not show the one of %s", async (_case, row) => {
    expect((await withAi({}, row).today()).origin).toBe("figures_only");
  });

  it.each([null, false])("does not show it when the consent is %s", async (consent) => {
    const { today, person } = withAi();
    person.consent = consent;
    expect(await today()).toMatchObject({ origin: "figures_only", consent });
    person.consent = true;
    expect((await today()).origin).toBe("ai");
  });

  it("hides it while ADVICE_AI_ENABLED is off", async () => {
    const { today, person } = withAi();
    person.aiEnabled = "false";
    expect(await today()).toMatchObject({ origin: "figures_only", action: null, aiAvailable: false });
    person.aiEnabled = "true";
    expect((await today()).origin).toBe("ai");
  });

  it.each<[string, Partial<AdviceData>]>([
    ["an allergy the app does not know", { profile: { ...HEALTHY, allergies: ["dâu tây"] } }],
    ["a condition outside the allowed ones", { profile: { ...HEALTHY, conditions: ["diabetes"] } }],
  ])("does not show it to a person with %s", async (_case, changes) => {
    expect(await withAi(changes).today()).toMatchObject({ origin: "figures_only", aiAvailable: false, aiState: null });
  });

  describe("for a person with an allergy", () => {
    const profile = { ...HEALTHY, allergies: ["Shellfish"] };
    const foods = [PICKLES, RICE];
    const safe: Partial<AdviceContent> = { action: "Chọn Dưa muối ít mặn hơn.", namedFoods: ["Dưa muối"] };

    it("shows it while its food is still allowed, with the foods that are", async () => {
      const view = await withAi({ profile, foods }, {}, safe).today();
      expect(view.origin).toBe("ai");
      expect(view.foods.map(({ name }) => name)).toEqual(["Dưa muối", "Cơm trắng"]);
    });

    it("does not show it once its food may not be named any more", async () => {
      expect((await withAi({ profile, foods, safeNames: { vi: ["Cơm trắng"], ja: [], en: [] } }, {}, safe).today()).origin).toBe("figures_only");
    });

    it("keeps it when other foods logged today take the place of its food in the list", async () => {
      expect((await withAi({ profile, foods: [RICE] }, {}, safe).today()).origin).toBe("ai");
    });

    it("does not show it when the action or the name of the food mentions the allergen", async () => {
      const shrimp = "Tôm rang";
      const named = { ...PICKLES, name: { vi: shrimp, ja: shrimp, en: shrimp } };
      const safeNames = { vi: [shrimp, "Dưa muối"], ja: [], en: [] };
      for (const content of [{ ...safe, action: "Bớt hải sản." }, { ...safe, namedFoods: [shrimp] }]) {
        expect((await withAi({ profile, foods: [...foods, named], safeNames }, {}, content).today()).origin).toBe("figures_only");
        expect((await withAi({ safeNames }, {}, content).today()).origin).toBe("ai");
      }
    });
  });
});

describe("AdviceService.generate", () => {
  /** A person for whom AI may write now. */
  function ready(changes: Partial<AdviceData> = {}) {
    const context = setup(changes);
    context.person.consent = true;
    context.person.aiEnabled = "true";
    return context;
  }
  const calledTimes = ({ ask }: ReturnType<typeof setup>) => ask.mock.calls.length;

  it("saves the first AI advice of the day and shows it from then on", async () => {
    const context = ready();
    expect(await context.today()).toMatchObject({ origin: "figures_only", aiAvailable: true, aiState: "due", canGenerate: true });
    const view = await context.generate();
    expect(view).toMatchObject({
      id: 1, origin: "ai", language: "vi", topic: "salt", title: "Muối đang cao hơn mức đề ra", action: "Để lại nước dùng của Mì ly.",
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ly.",
      sources: [], coverage: 0.85, consent: true,
      aiAvailable: true, aiState: null, canGenerate: false,
    });
    expect(await context.today()).toEqual(view);
    expect(context.store.rows[0]).toMatchObject({ origin: "ai", profileKey: "profile" });
    expect(context.store.rows[0].content.namedFoods).toEqual(["Mì ly"]);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
  });

  it.each([undefined, "", "false", "0"])("asks nothing while ADVICE_AI_ENABLED is %p", async (aiEnabled) => {
    const context = ready();
    context.person.aiEnabled = aiEnabled;
    expect(await context.generate()).toMatchObject({ origin: "figures_only", aiAvailable: false, canGenerate: false });
    expect(await context.today()).toMatchObject({ aiAvailable: false, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
    expect(context.calls.days.size).toBe(0);
  });

  it.each([null, false])("asks nothing when the consent is %s, but says that AI is available", async (consent) => {
    const context = ready();
    context.person.consent = consent;
    expect(await context.generate()).toMatchObject({ origin: "figures_only", consent, aiAvailable: true, aiState: null, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
  });

  it.each<[string, Partial<AdviceData>, string, boolean]>([
    ["figures only", { profile: { ...HEALTHY, conditions: ["diabetes"] } }, "figures_only", false],
    ["an allergy the app does not know", { profile: { ...HEALTHY, allergies: ["dâu tây"] } }, "figures_only", false],
    ["fewer than three full days", { fullDays: 2 }, "not_enough_data", true],
  ])("asks nothing for a person with %s", async (_case, changes, origin, aiAvailable) => {
    const context = ready(changes);
    expect(await context.generate()).toMatchObject({ origin, aiAvailable, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
  });

  it("keeps the advice all day, whatever is logged, and asks once", async () => {
    const context = ready();
    const { id, action } = await context.generate();
    for (const hours of [1, 4, 5]) {
      minutesLater(hours * 60);
      context.change({ diaryKey: `logged ${hours} hours later`, foods: [NOODLES, RICE, PICKLES] });
      expect(await context.today()).toMatchObject({ id, action, origin: "ai", aiState: null, canGenerate: false });
      expect(await context.generate()).toMatchObject({ id, action });
    }
    expect(calledTimes(context)).toBe(1);
  });

  it("writes new advice on a new day, also when the app stayed open", async () => {
    const context = ready();
    await context.generate();
    // 23:59 in Japan, then midnight.
    jest.setSystemTime(new Date("2026-12-27T14:59:00Z"));
    expect(await context.today()).toMatchObject({ dateKey: "2026-12-27", origin: "ai" });
    minutesLater(1);
    expect(await context.today()).toMatchObject({ dateKey: "2026-12-28", origin: "figures_only", aiState: "due" });
    expect(await context.generate()).toMatchObject({ dateKey: "2026-12-28", origin: "ai" });
    expect(calledTimes(context)).toBe(2);
  });

  it("shows only figures after a failed turn, and asks again only when the person wants it", async () => {
    const context = ready();
    context.ask.mockResolvedValueOnce({ reason: "medical" });
    const failed = { id: null, origin: "figures_only", action: null, aiState: "failed", canGenerate: false };
    expect(await context.generate()).toMatchObject(failed);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    // Opening the app again or logging food is no such wish.
    minutesLater(181);
    context.change({ diaryKey: "changed" });
    expect(await context.today()).toMatchObject(failed);
    expect(calledTimes(context)).toBe(1);
    expect(await context.generate()).toMatchObject({ origin: "ai", aiState: null });
    expect(calledTimes(context)).toBe(2);
  });

  it("asks at most three times a day, and again the next morning", async () => {
    const context = ready();
    // In the evening, less than 24 hours before the next morning.
    jest.setSystemTime(new Date("2026-12-27T13:00:00Z"));
    context.ask.mockResolvedValue({ reason: "error" });
    const states = [];
    for (let turn = 1; turn <= 5; turn += 1) states.push((await context.generate()).aiState);
    expect(states).toEqual(["failed", "failed", "used_up", "used_up", "used_up"]);
    expect(await context.today()).toMatchObject({ origin: "figures_only", aiState: "used_up", canGenerate: false });
    expect(calledTimes(context)).toBe(3);
    jest.setSystemTime(new Date("2026-12-27T22:00:00Z"));
    expect(await context.today()).toMatchObject({ dateKey: "2026-12-28", aiState: "due" });
    context.ask.mockResolvedValue({ advice: AI_ACTION.vi });
    expect((await context.generate()).origin).toBe("ai");
  });

  it("asks for another language and keeps the advice of the first one", async () => {
    const context = ready();
    const vi = await context.generate("vi");
    expect((await context.today("ja")).aiState).toBe("due");
    expect(await context.generate("ja")).toMatchObject({ origin: "ai", language: "ja", action: "「カップ麺」の汁を残しましょう。" });
    expect(await context.generate("vi")).toEqual(vi);
    expect(calledTimes(context)).toBe(2);
  });

  it("asks by itself in another language after a failed turn in the first", async () => {
    const context = ready();
    context.ask.mockResolvedValueOnce({ reason: "error" });
    await context.generate("vi");
    expect((await context.today("vi")).aiState).toBe("failed");
    expect((await context.today("ja")).aiState).toBe("due");
  });

  /** Lets the test decide when the AI answers. */
  function slowAi({ ask }: ReturnType<typeof setup>) {
    let answer: () => void = () => undefined;
    ask.mockImplementationOnce((input) => new Promise((resolve) => {
      answer = () => resolve({ advice: AI_ACTION[input.language] });
    }));
    return () => answer();
  }
  const settle = async () => { for (let turn = 0; turn < 50; turn += 1) await null; };

  it("asks once for requests at the same moment; the others show what there is", async () => {
    const context = ready();
    const answer = slowAi(context);
    const first = context.generate();
    const second = context.generate();
    await settle();
    const running = { origin: "figures_only", aiState: "running", canGenerate: false };
    expect(await Promise.race([first, second])).toMatchObject(running);
    expect(await context.today()).toMatchObject(running);
    answer();
    expect((await Promise.all([first, second])).map(({ origin }) => origin).sort()).toEqual(["ai", "figures_only"]);
    expect(calledTimes(context)).toBe(1);
  });

  it("asks once when a second request read the state before the first one was done", async () => {
    const context = ready();
    const get = context.calls.get.bind(context.calls);
    // A whole other request runs between reading the calls and claiming a turn.
    jest.spyOn(context.calls, "get").mockImplementationOnce(async (...values) => {
      const before = await get(...values);
      await context.generate();
      return before;
    });
    expect((await context.generate()).origin).toBe("ai");
    expect(calledTimes(context)).toBe(1);
  });

  describe("when the app names another day", () => {
    const JUST_BEFORE = 540 - 24 * 60;
    const elsewhere = ({ service }: ReturnType<typeof setup>) => service.generate(7, "vi", JUST_BEFORE);

    it("does not ask while a call for the other day runs", async () => {
      const context = ready();
      const answer = slowAi(context);
      const first = context.generate();
      await settle();
      expect(await elsewhere(context)).toMatchObject({ dateKey: "2026-12-26", aiState: "running" });
      answer();
      await first;
      expect(calledTimes(context)).toBe(1);
    });

    it("counts the calls of a later day too, so that going back a day gives no more of them", async () => {
      const context = ready();
      context.ask.mockResolvedValue({ reason: "error" });
      await context.generate();
      await context.generate();
      expect((await elsewhere(context)).aiState).toBe("used_up");
      expect(await elsewhere(context)).toMatchObject({ dateKey: "2026-12-26", aiState: "used_up" });
      expect(calledTimes(context)).toBe(3);
    });
  });

  it("may ask again 30 seconds after the process stopped in the middle", async () => {
    const context = ready();
    context.calls.dies = true;
    context.ask.mockResolvedValueOnce({ reason: "error" });
    await context.generate();
    context.calls.dies = false;
    minutesLater(29 / 60);
    expect((await context.generate()).aiState).toBe("running");
    expect(calledTimes(context)).toBe(1);
    minutesLater(1 / 60);
    expect((await context.today()).aiState).toBe("due");
    expect((await context.generate()).origin).toBe("ai");
    expect(context.calls.days.get("2026-12-27")!.count).toBe(2);
  });

  it("saves the answer although nobody waits for it any more", async () => {
    const context = ready();
    const answer = slowAi(context);
    void context.generate();
    await settle();
    answer();
    await settle();
    expect(await context.today()).toMatchObject({ origin: "ai", canGenerate: false });
    await context.generate();
    expect(context.calls.days.get("2026-12-27")!.count).toBe(1);
  });

  it.each<[string, (context: ReturnType<typeof setup>) => void, string]>([
    ["the consent is withdrawn", ({ person }) => { person.consent = false; }, "figures_only"],
    ["an unknown allergy is added", ({ change }) => change({ profile: { ...HEALTHY, allergies: ["dâu tây"] } }), "figures_only"],
    ["a condition is added", ({ change }) => change({ profile: { ...HEALTHY, conditions: ["diabetes"] } }), "figures_only"],
    ["the profile changes", ({ change }) => change({ profileKey: "new profile" }), "figures_only"],
  ])("does not save the answer when %s while the AI writes", async (_case, happen, origin) => {
    const context = ready();
    const answer = slowAi(context);
    const view = context.generate();
    await settle();
    happen(context);
    answer();
    expect((await view).origin).toBe(origin);
    expect(context.store.rows.filter((row) => row.origin === "ai")).toEqual([]);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
  });

  it.each<[string, (context: ReturnType<typeof setup>) => void, string]>([
    ["the consent is withdrawn", ({ person }) => { person.consent = false; }, "figures_only"],
    ["the switch is turned off", ({ person }) => { person.aiEnabled = "false"; }, "figures_only"],
    ["a condition is added", ({ change }) => change({ profile: { ...HEALTHY, conditions: ["diabetes"] } }), "figures_only"],
    ["the profile changes", ({ change }) => change({ profileKey: "new profile" }), "figures_only"],
  ])("sends nothing when %s before the AI is called", async (_case, happen, origin) => {
    const context = ready();
    const chat = jest.fn(async () => "{}");
    const ai = new AdviceAiService({ chat } as never);
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    context.ask.mockImplementation((input, maySend) => {
      happen(context);
      return ai.ask(input, maySend);
    });
    expect((await context.generate()).origin).toBe(origin);
    expect(chat).not.toHaveBeenCalled();
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    log.mockRestore();
  });

  it.each([
    ["accepted", ["yes"], 2, "ai"],
    ["refused and then accepted", ["no", "yes"], 4, "ai"],
    ["refused twice", ["no", "no"], 4, "figures_only"],
  ])("counts one turn for a sentence that was %s", async (_case, verdicts, calls, origin) => {
    const context = ready();
    const chat = jest.fn(async (messages: { content: string }[]) => {
      const data = JSON.parse(/<data>\n(.*)\n<\/data>/.exec(messages[1].content)![1]);
      if ("sentence" in data) return JSON.stringify({ answer: verdicts.shift() });
      const wayOf = (start: string) => new RegExp(`^- (W\\d+): ${start}`, "m").exec(messages[0].content)?.[1];
      const pickles = wayOf("Pickles and pickled plums");
      const action = pickles
        ? "Lần tới, hãy chọn {M1} có dòng 食塩相当量 thấp hơn."
        : "Lần tới, hãy so dòng 食塩相当量 của {M1} với món tương tự và chọn loại thấp hơn.";
      return JSON.stringify({ way: pickles ?? wayOf("Packaged food"), action, foodIds: ["M1"], sourceIds: [] });
    });
    const ai = new AdviceAiService({ chat } as never);
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    context.ask.mockImplementation((input, maySend) => ai.ask(input, maySend));
    expect((await context.generate()).origin).toBe(origin);
    expect(chat).toHaveBeenCalledTimes(calls);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    log.mockRestore();
  });

  describe("after AI advice of today may no longer be shown", () => {
    const allergic = { profile: { ...HEALTHY, allergies: ["Shellfish"] }, profileKey: "with allergy", foods: [PICKLES, RICE] };
    const writeAboutPickles = ({ ask }: ReturnType<typeof setup>) =>
      ask.mockResolvedValue({ advice: aiAction("Chọn Dưa muối ít mặn hơn.", "Dưa muối") });

    it("hides it at once when an allergy was added, and writes another", async () => {
      const context = ready();
      await context.generate();
      minutesLater(5);
      context.change(allergic);
      expect(await context.today()).toMatchObject({ origin: "figures_only", action: null, aiState: "due" });
      writeAboutPickles(context);
      expect(await context.generate()).toMatchObject({ origin: "ai", action: "Chọn Dưa muối ít mặn hơn.", aiState: null });
      await context.generate();
      expect(calledTimes(context)).toBe(2);
    });

    it.each<[string, Partial<AdviceData>]>([
      ["the food it names left the diary", { safeNames: { vi: ["Dưa muối"], ja: [], en: [] }, foods: [PICKLES, RICE] }],
      ["its topic is no longer one for today", { facts: [{ ...SALT[0], over: false }, ...REST] }],
    ])("writes another when %s", async (_case, changes) => {
      const context = ready();
      await context.generate();
      minutesLater(5);
      context.change(changes);
      expect(await context.today()).toMatchObject({ origin: "figures_only", aiState: "due" });
    });

    it("waits for the person after a failed turn with the new profile", async () => {
      const context = ready();
      await context.generate();
      minutesLater(5);
      context.change(allergic);
      context.ask.mockResolvedValue({ reason: "allergy" });
      expect(await context.generate()).toMatchObject({ origin: "figures_only", aiState: "failed", canGenerate: false });
    });

    it("still asks at most three times a day", async () => {
      const context = ready();
      for (const profileKey of ["a", "b", "c", "d"]) {
        context.change({ profileKey });
        await context.generate();
        minutesLater(1);
      }
      expect(await context.today()).toMatchObject({ origin: "figures_only", aiState: "used_up" });
      expect(calledTimes(context)).toBe(3);
    });
  });

  it("answers for the day of the request when the AI finishes after midnight", async () => {
    jest.setSystemTime(new Date("2026-12-27T14:59:55Z"));
    const context = ready();
    const answer = slowAi(context);
    const view = context.generate();
    await settle();
    minutesLater(0.25);
    answer();
    expect(await view).toMatchObject({ origin: "ai", dateKey: "2026-12-27" });
    expect((await context.today()).dateKey).toBe("2026-12-28");
  });

  describe("when the database fails after the AI answered", () => {
    let logged: jest.SpyInstance[];
    beforeEach(() => {
      logged = (["log", "warn", "error"] as const).map((level) => jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined));
    });
    afterEach(() => logged.forEach((spy) => spy.mockRestore()));
    const logLines = () => logged.flatMap((spy) => spy.mock.calls);

    it("shows figures and gives the turn back when the advice cannot be saved", async () => {
      const context = ready();
      jest.spyOn(context.store, "insertAi").mockRejectedValue(new Error("private text"));
      expect(await context.generate()).toMatchObject({ origin: "figures_only", aiState: "failed" });
      expect(context.calls.days.get("2026-12-27")!.runningUntil).toBeNull();
      expect(logLines()).toEqual([["[ADVICE-AI] reason=save_failed"]]);
    });

    it("shows the saved advice when the turn cannot be given back", async () => {
      const context = ready();
      jest.spyOn(context.calls, "release").mockRejectedValue(new Error("private text"));
      expect(await context.generate()).toMatchObject({ origin: "ai", canGenerate: false });
      expect(logLines()).toEqual([["[ADVICE-AI] reason=save_failed"]]);
      // The turn runs out, but the advice is there.
      minutesLater(1);
      expect((await context.today()).canGenerate).toBe(false);
    });
  });

  describe("what the AI is given", () => {
    const input = ({ ask }: ReturnType<typeof setup>) => ask.mock.calls[0][0];

    it("gets the topic of the day with the foods and ways for it", async () => {
      const context = ready();
      await context.generate();
      expect(input(context).question).toMatchObject({ topic: "salt", foods: [NOODLES] });
      expect(input(context).question.ways.length).toBeGreaterThan(5);
      const habit = ready({ facts: [] });
      await habit.generate();
      expect(input(habit).question).toMatchObject({ topic: "habit", foods: [NOODLES, RICE] });
    });

    it("is not asked, and no call is counted, when no food matters for the topic", async () => {
      const context = ready({ foods: [RICE] });
      expect(await context.today()).toMatchObject({ origin: "figures_only", aiAvailable: true, aiState: null, canGenerate: false });
      expect(await context.generate()).toMatchObject({ origin: "figures_only", aiState: null });
      expect(calledTimes(context)).toBe(0);
      expect(context.calls.days.size).toBe(0);
    });

    it("gets what was shown in the last seven days, also what the app wrote then", async () => {
      const context = ready();
      const add = (daysAgo: number, action: string, origin: Row["origin"] = "ai") => context.store.add({
        userId: 7, dateKey: new Date(Date.parse("2026-12-27") - daysAgo * DAY_MS).toISOString().slice(0, 10), language: "vi", origin,
        topic: "salt", content: { ...EMPTY_CONTENT, action }, profileKey: "old",
      });
      add(0, "today");
      add(1, "yesterday");
      add(3, "prepared", "fixed");
      add(7, "a week ago");
      add(8, "eight days ago");
      await context.generate();
      expect(input(context).recent.map(({ action }) => action)).toEqual(["yesterday", "prepared", "a week ago"]);
    });
  });
});
