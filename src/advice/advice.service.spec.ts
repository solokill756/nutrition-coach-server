import { NotFoundException } from "@nestjs/common";
import type { AdviceStoreService, NewFixedAdvice } from "./advice-store.service";
import type { AdviceContent, AdviceFeedback, StoredAdvice } from "./advice-view";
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
const RICE: AdviceFood = {
  id: "M2", name: { vi: "Cơm trắng", ja: "白ご飯", en: "White rice" }, calories: 250, saltG: 0, saturatedFatG: 0.2, times: 5, topFor: [],
};

type Row = StoredAdvice & { userId: number };

/** The Advice table: one prepared advice per person, day and language. Every call takes a moment. */
class MemoryStore implements Pick<AdviceStoreService, "recent" | "insertFixed" | "replaceFixed" | "setFeedback"> {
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

  async replaceFixed(old: StoredAdvice, { topic, actionKey, content, profileKey }: NewFixedAdvice) {
    await null;
    const row = this.rows.find(({ id }) => id === old.id);
    if (!row || row.topic !== old.topic || row.actionKey !== old.actionKey || row.feedback !== old.feedback) return false;
    Object.assign(row, { topic, actionKey, content: structuredClone(content), profileKey, feedback: null });
    return true;
  }

  async setFeedback(userId: number, adviceId: number, value: AdviceFeedback) {
    await null;
    const row = this.rows.find(({ id }) => id === adviceId);
    if (this.deleted || row?.userId !== userId) return false;
    row.feedback = value;
    return true;
  }

  add({ userId, dateKey, language, origin, topic, actionKey, content, profileKey, feedback }: Omit<Row, "id">): number {
    const id = this.rows.length + 1;
    this.rows.push({ id, userId, dateKey, language, origin, topic, actionKey, content: structuredClone(content), profileKey, feedback });
    return id;
  }
}

function setup(changes: Partial<AdviceData> = {}) {
  const person = {
    consent: null as boolean | null,
    data: {
      profile: HEALTHY, ageGroup: "30-49", fullDays: 3, facts: ALL_FACTS, foods: [NOODLES, RICE],
      coverage: { salt: 0.85, saturatedFat: 0.4 }, limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
      diaryKey: "diary", profileKey: "profile", ...changes,
    } as AdviceData,
  };
  const store = new MemoryStore();
  const facts = { load: jest.fn(async (_userId: number, _todayKey: string, _tz: number) => person.data) };
  const service = new AdviceService(
    facts as never, { get: async () => person.consent } as never, store as unknown as AdviceStoreService,
  );
  const today = (language: AdviceLanguage = "vi") => service.today(7, language, JAPAN);
  const change = (next: Partial<AdviceData>) => { person.data = { ...person.data, ...next }; };
  return { service, store, person, facts, today, change };
}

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
    ["an unknown age", { age: null }, false],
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
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức nên dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ly.",
      action: "Khi ăn món nước, để lại phần nước dùng.",
      figures: [
        { kind: "salt_avg", text: "ít nhất 11 g muối mỗi ngày" }, { kind: "salt_limit", text: "mức nên dưới 7,5 g muối mỗi ngày" },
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
  const CONTENT: AdviceContent = {
    title: "Nước mì", observation: "Bạn ăn ít nhất 10 g muối mỗi ngày. Nhiều nhất là Mì ly.", action: "Để lại nước dùng.",
    figures: [{ kind: "salt_avg", text: "ít nhất 10 g muối mỗi ngày" }],
    foods: [{ name: "Mì ly", saltG: 5, saturatedFatG: null, calories: 300 }, { name: "Phở", saltG: 4, saturatedFatG: 2, calories: 500 }],
    namedFoods: ["Mì ly"], coverage: 0.7, limitSource: "japan_2025", sources: [{ title: "Less salt", url: "https://www.mhlw.go.jp/" }],
  };

  function withAi(changes: Partial<AdviceData> = {}, row: Partial<Row> = {}, content: Partial<AdviceContent> = {}) {
    const context = setup(changes);
    context.person.consent = true;
    context.store.add({
      userId: 7, dateKey: "2026-12-27", language: "vi", origin: "ai", topic: "salt", actionKey: null, profileKey: "profile",
      feedback: "helpful", ...row, content: { ...CONTENT, ...content },
    });
    return context;
  }

  it("shows it as it was written", async () => {
    const { today, store } = withAi();
    const { namedFoods: _namedFoods, ...shown } = CONTENT;
    expect(await today()).toMatchObject({ ...shown, id: 1, origin: "ai", topic: "salt", consent: true, feedback: "helpful" });
    expect(store.rows).toHaveLength(1);
  });

  it("shows the newest one", async () => {
    const { today, store } = withAi();
    store.add({ ...store.rows[0], content: { ...CONTENT, title: "Mới hơn" } });
    expect((await today()).title).toBe("Mới hơn");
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

  it.each<[string, Partial<AdviceData>, string]>([
    ["an allergy the app does not know", { profile: { ...HEALTHY, allergies: ["dâu tây"] } }, "fixed"],
    ["a condition outside the allowed ones", { profile: { ...HEALTHY, conditions: ["diabetes"] } }, "figures_only"],
  ])("does not show it to a person with %s", async (_case, changes, origin) => {
    expect((await withAi(changes).today()).origin).toBe(origin);
  });

  describe("for a person with an allergy", () => {
    const profile = { ...HEALTHY, allergies: ["Shellfish"] };

    it("shows it while every food it names is still allowed, without the foods that are not", async () => {
      expect(await withAi({ profile }).today()).toMatchObject({ origin: "ai", foods: [CONTENT.foods[0]] });
    });

    it("does not show it once a food it names is no longer among the current ones", async () => {
      expect((await withAi({ profile, foods: [RICE] }).today()).origin).toBe("fixed");
      expect((await withAi({ foods: [RICE] }).today()).origin).toBe("ai");
    });

    it.each(["title", "observation", "action"] as const)("does not show it when the %s mentions the allergen", async (part) => {
      expect((await withAi({ profile }, {}, { [part]: "Bớt hải sản." }).today()).origin).toBe("fixed");
      expect((await withAi({}, {}, { [part]: "Bớt hải sản." }).today()).origin).toBe("ai");
    });
  });
});

