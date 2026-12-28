import { Logger, NotFoundException } from "@nestjs/common";
import { type AdviceAiInput, type AdviceAiOutcome, AdviceAiService } from "./advice-ai.service";
import type { AdviceAiCalls, AdviceAiCallService } from "./advice-ai-call.service";
import type { AdviceStoreService, NewAdvice, NewFixedAdvice } from "./advice-store.service";
import type { AdviceContent, AdviceFeedback, AiAction, StoredAdvice } from "./advice-view";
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

/** The Advice table: one prepared advice per person, day and language. Every call takes a moment. */
class MemoryStore implements Pick<AdviceStoreService, "recent" | "insertFixed" | "insertAi" | "replaceFixed" | "setFeedback"> {
  rows: Row[] = [];
  deleted = false;

  async recent(userId: number, fromKey: string): Promise<StoredAdvice[]> {
    await null;
    return this.rows.filter((row) => row.userId === userId && row.dateKey >= fromKey)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.id - a.id)
      .map(({ userId: _userId, ...row }) => structuredClone(row));
  }

  async insertFixed(userId: number, dateKey: string, language: AdviceLanguage, advice: NewFixedAdvice) {
    await null;
    const exists = this.rows.some((row) =>
      row.userId === userId && row.dateKey === dateKey && row.language === language && row.origin === "fixed");
    return exists || this.deleted ? null : this.add({ userId, dateKey, language, origin: "fixed", feedback: null, ...advice });
  }

  async insertAi(userId: number, dateKey: string, language: AdviceLanguage, advice: NewAdvice) {
    await null;
    if (!this.deleted) this.add({ userId, dateKey, language, origin: "ai", actionKey: null, feedback: null, ...advice });
  }

  async replaceFixed(old: StoredAdvice, { topic, actionKey, content, diaryKey, profileKey }: NewFixedAdvice) {
    await null;
    const row = this.rows.find(({ id }) => id === old.id);
    if (!row || row.topic !== old.topic || row.actionKey !== old.actionKey || row.feedback !== old.feedback) return false;
    Object.assign(row, { topic, actionKey, content: structuredClone(content), diaryKey, profileKey, feedback: null });
    return true;
  }

  async setFeedback(userId: number, adviceId: number, value: AdviceFeedback) {
    await null;
    const row = this.rows.find(({ id }) => id === adviceId);
    if (this.deleted || row?.userId !== userId) return false;
    row.feedback = value;
    return true;
  }

  add(row: NewRow): number {
    const id = this.rows.length + 1;
    this.rows.push({ ...row, content: structuredClone(row.content), id, createdAt: new Date() });
    return id;
  }
}

type CallDay = { count: number; lastAt: Date; lastLanguage: AdviceLanguage; lastDiaryKey: string; runningUntil: Date | null };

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
      last: day ? { at: day.lastAt, language: day.lastLanguage, diaryKey: day.lastDiaryKey, isOver: day.runningUntil === null } : null,
    };
  }

  async claim(_userId: number, dateKey: string, language: AdviceLanguage, diaryKey: string, usedBefore: number) {
    await null;
    const used = this.used(dateKey);
    if (this.isRunning() || used !== usedBefore || used >= 3) return null;
    const lastAt = new Date();
    const runningUntil = new Date(Date.now() + 30_000);
    const count = (this.days.get(dateKey)?.count ?? 0) + 1;
    this.days.set(dateKey, { count, lastAt, lastLanguage: language, lastDiaryKey: diaryKey, runningUntil });
    return runningUntil.toISOString();
  }

  async release(_userId: number, dateKey: string, turn: string) {
    await null;
    const day = this.days.get(dateKey);
    if (!this.dies && day?.runningUntil?.toISOString() === turn) day.runningUntil = null;
  }

  private used(dateKey: string) {
    return [...this.days].filter(([key, { lastAt }]) => key === dateKey || Date.now() - lastAt.getTime() < DAY_MS)
      .reduce((total, [, { count }]) => total + count, 0);
  }

  private isRunning() {
    return [...this.days.values()].some(({ runningUntil }) => runningUntil !== null && runningUntil.getTime() > Date.now());
  }
}

const EMPTY_CONTENT: AdviceContent = {
  title: "", observation: "", action: "", figures: [], foods: [], namedFoods: [], coverage: null, limitSource: null, sources: [],
};
const SOURCES = [{ title: "Less salt", url: "https://www.mhlw.go.jp/" }];
const aiAction = (action: string, food: string): AiAction => ({ topic: "salt", action, namedFoods: [food], sources: SOURCES });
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
      loggedNames: { vi: ["Mì ly", "Dưa muối"], ja: ["カップ麺"], en: ["Cup noodles"] }, weighIns: { fastLoss: false, today: false },
      diaryKey: "diary", profileKey: "profile", ...changes,
    } as AdviceData,
  };
  const store = new MemoryStore();
  const facts = { load: jest.fn(async (_userId: number, _todayKey: string, _tz: number) => person.data) };
  const calls = new MemoryCalls();
  const ask = jest.fn(async (input: AdviceAiInput, _maySend: () => Promise<boolean>): Promise<AdviceAiOutcome> => ({ advice: AI_ACTION[input.language] }));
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
const daysLater = (days: number) => jest.setSystemTime(Date.now() + days * DAY_MS);

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-27T03:00:00Z"), doNotFake: ["nextTick", "queueMicrotask"] }));
afterEach(() => jest.useRealTimers());

describe("AdviceService.today without advice", () => {
  it("asks for more full days first", async () => {
    const { today, store } = setup({ fullDays: 1 });
    await expect(today()).resolves.toEqual({
      id: null, origin: "not_enough_data", language: "vi", dateKey: "2026-12-27", topic: null, title: null, observation: null,
      action: null, figures: [], foods: [], coverage: null, limitSource: null, sources: [], daysNeeded: 2, hasAllergies: false,
      askDoctor: false, consent: null, aiAvailable: false, canGenerate: false, feedback: null,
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

describe("AdviceService.today with prepared advice", () => {
  it("shows the topic with its figures, foods, coverage and limit source", async () => {
    const { today, store } = setup();
    await expect(today()).resolves.toEqual({
      id: 1, origin: "fixed", language: "vi", dateKey: "2026-12-27", topic: "salt", title: "Muối đang cao hơn mức đề ra",
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ly.",
      action: "Khi ăn món nước, để lại phần nước dùng.",
      figures: [
        { kind: "salt_avg", text: "ít nhất 11 g muối mỗi ngày" }, { kind: "salt_limit", text: "mức khuyên là dưới 7,5 g muối mỗi ngày" },
      ],
      foods: [
        { name: "Mì ly", saltG: 5.2, saturatedFatG: null, calories: 350 },
        { name: "Cơm trắng", saltG: 0, saturatedFatG: 0.2, calories: 250 },
      ],
      coverage: 0.85, limitSource: "japan_2025", sources: [], daysNeeded: 0, hasAllergies: false, askDoctor: false, consent: null,
      aiAvailable: false, canGenerate: false, feedback: null,
    });
    expect(store.rows).toHaveLength(1);
  });

  it("uses the person's own calendar day", async () => {
    jest.setSystemTime(new Date("2026-12-27T15:30:00Z"));
    const { today, facts } = setup();
    expect((await today()).dateKey).toBe("2026-12-28");
    expect(facts.load).toHaveBeenCalledWith(7, "2026-12-28", JAPAN);
  });

  it("keeps the action all day and updates the figures", async () => {
    const { today, change, store } = setup();
    const first = await today();
    change({ facts: [{ ...SALT[0], value: 12 }, SALT[1]] });
    const second = await today();
    expect([second.id, second.action]).toEqual([first.id, first.action]);
    expect(second.observation).toContain("12 g");
    expect(second.figures[0].text).toContain("12 g");
    expect(store.rows).toHaveLength(1);
  });

  it("saves one row for requests at the same moment", async () => {
    const { today, store } = setup();
    const views = await Promise.all([today(), today(), today()]);
    expect(store.rows).toHaveLength(1);
    expect(views[1]).toEqual(views[0]);
    expect(views[2]).toEqual(views[0]);
  });

  it("shows the same action in another language", async () => {
    const { today, service } = setup();
    const vi = await today();
    await service.setFeedback(7, vi.id!, "not_for_me");
    const ja = await today("ja");
    expect(ja).toMatchObject({ language: "ja", topic: "salt", action: "汁のある料理は、汁を飲み干さずに残しましょう。" });
    expect(ja.observation).toContain("カップ麺");
    expect(ja.id).not.toBe(vi.id);
    expect((await today()).id).toBe(vi.id);
  });

  it("never uses or shows a figure of a topic that is not allowed", async () => {
    const { today } = setup({ profile: { ...UNDERWEIGHT, conditions: ["hypertension"] }, facts: [...ENERGY, ...REST] });
    expect(await today()).toMatchObject({ origin: "fixed", topic: "habit", figures: [], coverage: null, limitSource: null });
  });

  it("tells a person with an allergy apart, ignoring blank ones", async () => {
    expect((await setup({ profile: { ...HEALTHY, allergies: ["Shellfish"] } }).today()).hasAllergies).toBe(true);
    expect((await setup({ profile: { ...HEALTHY, allergies: [" "] } }).today()).hasAllergies).toBe(false);
  });

  it("changes the topic in the same row once the old one may not be shown", async () => {
    const { today, change, store } = setup();
    const first = await today();
    change({ facts: [] });
    const [second, third] = await Promise.all([today(), today()]);
    expect(second).toMatchObject({ id: first.id, topic: "habit", feedback: null });
    expect(third).toEqual(second);
    expect(await today()).toEqual(second);
    expect(store.rows).toHaveLength(1);
  });

  it("picks again when the stored action no longer exists", async () => {
    const { today, store } = setup();
    await today();
    store.rows[0].actionKey = "salt_removed";
    expect(await today()).toMatchObject({ id: 1, topic: "salt", action: "Khi ăn món nước, để lại phần nước dùng." });
  });

  it("shows advice that suits this request when another one, with an older profile, wrote first", async () => {
    const { today, change, store } = setup();
    const insert = store.insertFixed.bind(store);
    jest.spyOn(store, "insertFixed").mockImplementationOnce(async (userId, dateKey, language, advice) => {
      await insert(userId, dateKey, language, { ...advice, topic: "energy", actionKey: "energy_slow" });
      return null;
    });
    change({ profile: UNDERWEIGHT });
    expect(await today()).toMatchObject({ id: null, topic: "salt" });
    expect(await today()).toMatchObject({ id: 1, topic: "salt" });
  });

  it("answers 404 when the account is deleted meanwhile", async () => {
    const { today, store } = setup();
    store.deleted = true;
    await expect(today()).rejects.toThrow(NotFoundException);
    expect(store.rows).toEqual([]);
  });
});

describe("AdviceService feedback", () => {
  it("keeps a rejected action today and avoids it for the next 28 days", async () => {
    const { today, service } = setup({ facts: SALT });
    const { id, action } = await today();
    await service.setFeedback(7, id!, "not_for_me");
    expect(await today()).toMatchObject({ id, action, feedback: "not_for_me" });
    for (let day = 1; day <= 28; day += 1) {
      daysLater(1);
      expect((await today()).action).not.toBe(action);
    }
  });

  it("still avoids the rejected action after the row changed its topic", async () => {
    const { today, service, change } = setup();
    const { id, action } = await today();
    await service.setFeedback(7, id!, "not_for_me");
    change({ facts: [] });
    expect(await today()).toMatchObject({ topic: "habit", feedback: null });
    change({ facts: SALT });
    const actions: (string | null)[] = [];
    for (let day = 1; day <= 28; day += 1) {
      daysLater(1);
      actions.push((await today()).action);
    }
    expect(actions).not.toContain(action);
  });

  it("answers 404 for advice of another person or a deleted account", async () => {
    const { today, service, store } = setup();
    const { id } = await today();
    await expect(service.setFeedback(8, id!, "helpful")).rejects.toThrow(NotFoundException);
    store.deleted = true;
    await expect(service.setFeedback(7, id!, "helpful")).rejects.toThrow(NotFoundException);
    expect(store.rows[0].feedback).toBeNull();
  });
});

describe("AdviceService.today with stored AI advice", () => {
  // Written this morning. The diary has other figures by now.
  const CONTENT: AdviceContent = {
    title: "Tiêu đề cũ", observation: "Bạn ăn ít nhất 9 g muối mỗi ngày.", action: "Để lại nước dùng của Mì ly.",
    figures: [{ kind: "salt_avg", text: "ít nhất 9 g muối mỗi ngày" }], foods: [{ name: "Phở", saltG: 4, saturatedFatG: 2, calories: 500 }],
    namedFoods: ["Mì ly"], coverage: 0.7, limitSource: "custom", sources: SOURCES,
  };

  function withAi(changes: Partial<AdviceData> = {}, row: Partial<Row> = {}, content: Partial<AdviceContent> = {}) {
    const context = setup(changes);
    context.person.consent = true;
    context.person.aiEnabled = "true";
    context.store.add({
      userId: 7, dateKey: "2026-12-27", language: "vi", origin: "ai", topic: "salt", actionKey: null, diaryKey: "diary",
      profileKey: "profile", feedback: "helpful", ...row, content: { ...CONTENT, ...content },
    });
    return context;
  }

  it("shows its action and sources, and everything else like prepared advice, from the current data", async () => {
    const { today, person, store } = withAi();
    const view = await today();
    person.aiEnabled = "false";
    const prepared = await today();
    expect(view).toEqual({
      ...prepared, id: 1, origin: "ai", action: CONTENT.action, sources: SOURCES, feedback: "helpful", aiAvailable: true,
    });
    expect(view.observation).toContain("11 g");
    expect(store.rows[0].content).toEqual(CONTENT);
  });

  it("shows the newest one", async () => {
    const { today, store } = withAi();
    store.add({ ...store.rows[0], content: { ...CONTENT, action: "Mới hơn." } });
    expect((await today()).action).toBe("Mới hơn.");
  });

  it("hides it when its topic is no longer one for today, and shows it again when it is", async () => {
    const { today, change } = withAi();
    change({ facts: [{ ...SALT[0], over: false }, ...REST] });
    expect((await today()).origin).toBe("fixed");
    change({ facts: SALT });
    expect((await today()).origin).toBe("ai");
  });

  it("hides it when its food is no longer in the diary", async () => {
    const { today, change } = withAi();
    change({ loggedNames: { vi: ["Dưa muối"], ja: [], en: [] } });
    expect((await today()).origin).toBe("fixed");
  });

  it.each<[string, Partial<Row>]>([
    ["another day", { dateKey: "2026-12-26" }],
    ["another language", { language: "ja" }],
    ["another profile", { profileKey: "old profile" }],
  ])("does not show the one of %s", async (_case, row) => {
    expect((await withAi({}, row).today()).origin).toBe("fixed");
  });

  it.each([null, false])("does not show it when the consent is %s", async (consent) => {
    const { today, person } = withAi();
    person.consent = consent;
    expect(await today()).toMatchObject({ origin: "fixed", consent });
    person.consent = true;
    expect((await today()).origin).toBe("ai");
  });

  it("hides it while ADVICE_AI_ENABLED is off", async () => {
    const { today, person } = withAi();
    person.aiEnabled = "false";
    expect(await today()).toMatchObject({ origin: "fixed", action: "Khi ăn món nước, để lại phần nước dùng.", aiAvailable: false });
    person.aiEnabled = "true";
    expect((await today()).origin).toBe("ai");
  });

  it.each<[string, Partial<AdviceData>, string]>([
    ["an allergy the app does not know", { profile: { ...HEALTHY, allergies: ["dâu tây"] } }, "fixed"],
    ["a condition outside the allowed ones", { profile: { ...HEALTHY, conditions: ["diabetes"] } }, "figures_only"],
  ])("does not show it to a person with %s", async (_case, changes, origin) => {
    expect((await withAi(changes).today()).origin).toBe(origin);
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

    it("does not show it once its food is no longer among the current ones", async () => {
      expect((await withAi({ profile, foods: [RICE] }, {}, safe).today()).origin).toBe("fixed");
      // For others it is enough that the diary still has the food.
      expect((await withAi({ foods: [RICE] }, {}, safe).today()).origin).toBe("ai");
    });

    it("does not show it when the action or the name of the food mentions the allergen", async () => {
      const shrimp = "Tôm rang";
      const named = { ...PICKLES, name: { vi: shrimp, ja: shrimp, en: shrimp } };
      const loggedNames = { vi: [shrimp, "Dưa muối"], ja: [], en: [] };
      for (const content of [{ ...safe, action: "Bớt hải sản." }, { ...safe, namedFoods: [shrimp] }]) {
        expect((await withAi({ profile, foods: [...foods, named], loggedNames }, {}, content).today()).origin).toBe("fixed");
        expect((await withAi({ loggedNames }, {}, content).today()).origin).toBe("ai");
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
    expect(await context.today()).toMatchObject({ origin: "fixed", aiAvailable: true, canGenerate: true });
    const view = await context.generate();
    expect(view).toMatchObject({
      id: 2, origin: "ai", language: "vi", topic: "salt", title: "Muối đang cao hơn mức đề ra", action: "Để lại nước dùng của Mì ly.",
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ly.",
      sources: SOURCES, coverage: 0.85, consent: true,
      aiAvailable: true, canGenerate: false,
    });
    expect(await context.today()).toEqual(view);
    expect(context.store.rows[1]).toMatchObject({ origin: "ai", actionKey: null, diaryKey: "diary", profileKey: "profile" });
    expect(context.store.rows[1].content.namedFoods).toEqual(["Mì ly"]);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
  });

  it.each([undefined, "", "false", "0"])("asks nothing while ADVICE_AI_ENABLED is %p", async (aiEnabled) => {
    const context = ready();
    context.person.aiEnabled = aiEnabled;
    expect(await context.generate()).toMatchObject({ origin: "fixed", aiAvailable: false, canGenerate: false });
    expect(await context.today()).toMatchObject({ aiAvailable: false, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
    expect(context.calls.days.size).toBe(0);
  });

  it.each([null, false])("asks nothing when the consent is %s, but says that AI is available", async (consent) => {
    const context = ready();
    context.person.consent = consent;
    expect(await context.generate()).toMatchObject({ origin: "fixed", consent, aiAvailable: true, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
  });

  it.each<[string, Partial<AdviceData>, string, boolean]>([
    ["figures only", { profile: { ...HEALTHY, conditions: ["diabetes"] } }, "figures_only", false],
    ["an allergy the app does not know", { profile: { ...HEALTHY, allergies: ["dâu tây"] } }, "fixed", false],
    ["fewer than three full days", { fullDays: 2 }, "not_enough_data", true],
  ])("asks nothing for a person with %s", async (_case, changes, origin, aiAvailable) => {
    const context = ready(changes);
    expect(await context.generate()).toMatchObject({ origin, aiAvailable, canGenerate: false });
    expect(calledTimes(context)).toBe(0);
  });

  it("shows prepared advice after a failed call, which counts and is not repeated at once", async () => {
    const context = ready();
    context.ask.mockResolvedValue({ reason: "medical" });
    expect(await context.generate()).toMatchObject({ origin: "fixed", canGenerate: false });
    await context.generate();
    expect(calledTimes(context)).toBe(1);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    minutesLater(181);
    context.change({ diaryKey: "changed" });
    expect(await context.today()).toMatchObject({ canGenerate: true });
  });

  it("keeps the earlier AI advice when a later call fails", async () => {
    const context = ready();
    const { id } = await context.generate();
    minutesLater(181);
    context.change({ diaryKey: "changed" });
    context.ask.mockResolvedValue({ reason: "timeout" });
    expect(await context.generate()).toMatchObject({ id, origin: "ai", canGenerate: false });
    expect(calledTimes(context)).toBe(2);
  });

  it.each([
    [120, "changed", 1],
    [179, "changed", 1],
    [180, "diary", 1],
    [180, "changed", 2],
  ])("after %i minutes with the diary %s has asked %i time(s)", async (minutes, diaryKey, times) => {
    const context = ready();
    await context.generate();
    minutesLater(minutes);
    context.change({ diaryKey });
    expect((await context.today()).canGenerate).toBe(times === 2);
    await context.generate();
    expect(calledTimes(context)).toBe(times);
  });

  it("asks at once for another language and reuses the advice of the first one", async () => {
    const context = ready();
    const vi = await context.generate("vi");
    expect((await context.today("ja")).canGenerate).toBe(true);
    expect(await context.generate("ja")).toMatchObject({ origin: "ai", language: "ja", action: "「カップ麺」の汁を残しましょう。" });
    expect(await context.generate("vi")).toEqual(vi);
    expect(calledTimes(context)).toBe(2);
    // Each language waits for its own three hours and for a changed diary.
    minutesLater(181);
    expect((await context.today("vi")).canGenerate).toBe(false);
    context.change({ diaryKey: "changed" });
    expect((await context.today("vi")).canGenerate).toBe(true);
  });

  it("asks at most three times a day, failed calls included, and again the next day", async () => {
    const context = ready();
    context.ask.mockResolvedValueOnce({ reason: "error" });
    for (const language of ["vi", "ja", "en"] as const) await context.generate(language);
    minutesLater(181);
    context.change({ diaryKey: "changed" });
    expect(await context.generate("vi")).toMatchObject({ origin: "fixed", canGenerate: false });
    expect(calledTimes(context)).toBe(3);
    daysLater(1);
    expect((await context.generate("vi")).origin).toBe("ai");
    expect(calledTimes(context)).toBe(4);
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
    expect(await Promise.race([first, second])).toMatchObject({ origin: "fixed", canGenerate: false });
    expect(await context.today()).toMatchObject({ origin: "fixed", canGenerate: false });
    answer();
    expect((await Promise.all([first, second])).map(({ origin }) => origin).sort()).toEqual(["ai", "fixed"]);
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
      expect(await elsewhere(context)).toMatchObject({ dateKey: "2026-12-26", canGenerate: false });
      answer();
      await first;
      expect(calledTimes(context)).toBe(1);
    });

    it("counts the calls of the last 24 hours together", async () => {
      const context = ready();
      context.ask.mockResolvedValue({ reason: "error" });
      await context.generate("vi");
      await context.generate("ja");
      expect((await elsewhere(context)).canGenerate).toBe(false);
      expect(calledTimes(context)).toBe(3);
      expect(await context.generate("en")).toMatchObject({ canGenerate: false });
      expect(calledTimes(context)).toBe(3);
      minutesLater(24 * 60);
      expect((await context.today("en")).canGenerate).toBe(true);
    });
  });

  it("may ask again 30 seconds after the process stopped in the middle", async () => {
    const context = ready();
    context.calls.dies = true;
    context.ask.mockResolvedValueOnce({ reason: "error" });
    await context.generate();
    context.calls.dies = false;
    minutesLater(29 / 60);
    expect((await context.generate()).canGenerate).toBe(false);
    expect(calledTimes(context)).toBe(1);
    minutesLater(1 / 60);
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
    ["the consent is withdrawn", ({ person }) => { person.consent = false; }, "fixed"],
    ["an unknown allergy is added", ({ change }) => change({ profile: { ...HEALTHY, allergies: ["dâu tây"] } }), "fixed"],
    ["a condition is added", ({ change }) => change({ profile: { ...HEALTHY, conditions: ["diabetes"] } }), "figures_only"],
    ["the profile changes", ({ change }) => change({ profileKey: "new profile" }), "fixed"],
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
    ["the consent is withdrawn", ({ person }) => { person.consent = false; }, "fixed"],
    ["the switch is turned off", ({ person }) => { person.aiEnabled = "false"; }, "fixed"],
    ["a condition is added", ({ change }) => change({ profile: { ...HEALTHY, conditions: ["diabetes"] } }), "figures_only"],
    ["the profile changes", ({ change }) => change({ profileKey: "new profile" }), "fixed"],
  ])("sends nothing when %s while the search runs", async (_case, happen, origin) => {
    const context = ready();
    const chat = jest.fn(async () => "{}");
    let found: (chunks: unknown[]) => void = () => undefined;
    const retrieve = () => new Promise((resolve) => { found = resolve; });
    const ai = new AdviceAiService({ chat } as never, { retrieve } as never);
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    context.ask.mockImplementation((input, maySend) => ai.ask(input, maySend));
    const view = context.generate();
    await settle();
    happen(context);
    found([]);
    expect((await view).origin).toBe(origin);
    expect(chat).not.toHaveBeenCalled();
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    log.mockRestore();
  });

  it("counts an advice once, though the AI is called twice for it", async () => {
    const context = ready();
    const chat = jest.fn(async (messages: { content: string }[]) => {
      const data = JSON.parse(/<data>\n(.*)\n<\/data>/.exec(messages[1].content)![1]);
      if ("sentence" in data) return '{"answer":"yes"}';
      const way = /^- (W\d+): Pickles and pickled plums/m.exec(messages[0].content)![1];
      return JSON.stringify({ way, action: "Lần tới, hãy chọn {M1} có dòng 食塩相当量 thấp hơn.", foodIds: ["M1"], sourceIds: [] });
    });
    const ai = new AdviceAiService({ chat } as never, { retrieve: async () => [] } as never);
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    context.ask.mockImplementation((input, maySend) => ai.ask(input, maySend));
    expect((await context.generate()).origin).toBe("ai");
    expect(chat).toHaveBeenCalledTimes(2);
    expect(context.calls.days.get("2026-12-27")).toMatchObject({ count: 1, runningUntil: null });
    log.mockRestore();
  });

  describe("after AI advice of today may no longer be shown", () => {
    const allergic = { profile: { ...HEALTHY, allergies: ["Shellfish"] }, profileKey: "with allergy", foods: [PICKLES, RICE] };
    const writeAboutPickles = ({ ask }: ReturnType<typeof setup>) =>
      ask.mockResolvedValue({ advice: aiAction("Chọn Dưa muối ít mặn hơn.", "Dưa muối") });

    it("may ask at once when an allergy was added, but waits after that call", async () => {
      const context = ready();
      await context.generate();
      minutesLater(5);
      context.change(allergic);
      expect(await context.today()).toMatchObject({ origin: "fixed", canGenerate: true });
      writeAboutPickles(context);
      expect(await context.generate()).toMatchObject({ origin: "ai", canGenerate: false });
      await context.generate();
      expect(calledTimes(context)).toBe(2);
    });

    it("may ask at once when a food it names is no longer allowed", async () => {
      const context = ready(allergic);
      writeAboutPickles(context);
      expect((await context.generate()).origin).toBe("ai");
      context.change({ foods: [{ ...RICE, saltG: 1 }] });
      expect(await context.today()).toMatchObject({ origin: "fixed", canGenerate: true });
    });

    it("waits after a failed call with the new profile", async () => {
      const context = ready();
      await context.generate();
      minutesLater(5);
      context.change(allergic);
      context.ask.mockResolvedValue({ reason: "allergy" });
      expect(await context.generate()).toMatchObject({ origin: "fixed", canGenerate: false });
    });

    it("still asks at most three times a day", async () => {
      const context = ready();
      for (const profileKey of ["a", "b", "c", "d"]) {
        context.change({ profileKey });
        await context.generate();
        minutesLater(1);
      }
      expect(await context.today()).toMatchObject({ origin: "fixed", canGenerate: false });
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

    it("shows prepared advice and gives the turn back when the advice cannot be saved", async () => {
      const context = ready();
      jest.spyOn(context.store, "insertAi").mockRejectedValue(new Error("private text"));
      expect(await context.generate()).toMatchObject({ origin: "fixed", canGenerate: false });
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
      expect(await context.today()).toMatchObject({ origin: "fixed", aiAvailable: true, canGenerate: false });
      expect(await context.generate()).toMatchObject({ origin: "fixed", topic: "salt", canGenerate: false });
      expect(calledTimes(context)).toBe(0);
      expect(context.calls.days.size).toBe(0);
    });

    it("gets the actions of the last seven days and those rejected in the last 28", async () => {
      const context = ready();
      const add = (daysAgo: number, action: string, feedback: AdviceFeedback | null) => context.store.add({
        userId: 7, dateKey: new Date(Date.parse("2026-12-27") - daysAgo * DAY_MS).toISOString().slice(0, 10), language: "vi", origin: "ai",
        topic: "salt", actionKey: null, content: { ...EMPTY_CONTENT, action }, diaryKey: "old", profileKey: "old", feedback,
      });
      add(0, "today", null);
      add(0, "today, rejected", "not_for_me");
      add(1, "yesterday", "helpful");
      add(7, "a week ago", null);
      add(8, "eight days ago", null);
      add(28, "rejected long ago", "not_for_me");
      await context.generate();
      expect(input(context).recent.map(({ action }) => action).sort())
        .toEqual(["a week ago", "rejected long ago", "today, rejected", "yesterday"]);
    });
  });
});
