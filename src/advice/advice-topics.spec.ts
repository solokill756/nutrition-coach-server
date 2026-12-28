import { ADVICE_TOPICS } from "./advice-gate";
import { type RecentAdvice, topicText, usableTopics } from "./advice-topics";
import type { AdviceData, AdviceFact, AdviceFood, AdviceGate, AdviceTopic } from "./types";
import { TOPIC_COPY } from "./topic-copy";

const TODAY = "2026-12-27";
const DAY_MS = 86_400_000;
const dayKey = (daysAgo: number, from = TODAY) => new Date(Date.parse(from) - daysAgo * DAY_MS).toISOString().slice(0, 10);

const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number, over = false, days?: number): AdviceFact =>
  ({ id, kind, topic, value, over, ...(days ? { days } : {}) });
const SALT_OVER = [fact("F1", "salt_avg", "salt", 11, true), fact("F2", "salt_limit", "salt", 7.5)];
const FAT_OVER = [fact("F3", "sat_fat_avg", "saturated_fat", 20, true), fact("F4", "sat_fat_limit", "saturated_fat", 15)];
const ENERGY_OVER = [fact("F5", "energy_avg", "energy", 2400, true), fact("F6", "energy_target", "energy", 1850)];
const WEIGHT = [fact("F7", "weight_change", "weight", -0.8, false, 21)];
const WATER = [fact("F8", "water_avg", "water", 1200), fact("F9", "water_target", "water", 2000)];

const food = (id: string, name: string, changes: Partial<AdviceFood> = {}): AdviceFood => ({
  id, name: { vi: `${name} vi`, ja: `${name} ja`, en: `${name} en` }, calories: 100, saltG: null, saturatedFatG: null, times: 1, topFor: [], ...changes,
});

const data = (facts: AdviceFact[] = [], foods: AdviceFood[] = []): AdviceData => ({
  profile: { age: 30, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] },
  ageGroup: "30-49",
  fullDays: 3,
  facts,
  foods,
  safeNames: { vi: [], ja: [], en: [] },
  weighIns: { fastLoss: false, today: false },
  coverage: { salt: 0.9, saturatedFat: 0.9 },
  limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
  diaryKey: "diary",
  profileKey: "profile",
});

const gate = (topics: readonly AdviceTopic[] = ADVICE_TOPICS): AdviceGate =>
  ({ mode: "advice", aiAllowed: true, topics: [...topics], blockEatLess: false });

const shown = (daysAgo: number, topic: AdviceTopic): RecentAdvice => ({ dateKey: dayKey(daysAgo), topic, action: "Written by AI." });

/** The topics of consecutive days on which advice was written. */
function live(days: number, input: AdviceData, allowed = gate()): AdviceTopic[] {
  const history: RecentAdvice[] = [];
  for (let day = 0; day < days; day += 1) {
    const todayKey = dayKey(-day);
    const [topic] = usableTopics(allowed, input, history, todayKey);
    history.push({ dateKey: todayKey, topic, action: "Written by AI." });
  }
  return history.map(({ topic }) => topic);
}

describe("usableTopics", () => {
  it.each<[string, AdviceFact[], AdviceTopic]>([
    ["salt over its limit", [...SALT_OVER, ...FAT_OVER, ...ENERGY_OVER], "salt"],
    ["only saturated fat and energy over", [...FAT_OVER, ...ENERGY_OVER], "saturated_fat"],
    ["only energy over", ENERGY_OVER, "energy"],
    ["nothing over", [], "habit"],
  ])("puts the main topic first with %s", (_case, facts, expected) => {
    expect(usableTopics(gate(), data([...facts, ...WEIGHT, ...WATER]), [], TODAY)[0]).toBe(expected);
  });

  it("drops salt, saturated fat and energy that are not over", () => {
    const facts = [
      fact("F1", "salt_avg", "salt", 3), fact("F2", "sat_fat_avg", "saturated_fat", 5),
      fact("F3", "energy_avg", "energy", 1500), fact("F4", "energy_target", "energy", 1850),
      fact("F5", "salt_today", "salt", 9, true),
    ];
    expect(usableTopics(gate(), data(facts), [], TODAY)).toEqual(["habit"]);
  });

  it("says nothing about weight to a person who lost weight fast", () => {
    const input = { ...data(WEIGHT), weighIns: { fastLoss: true, today: false } };
    expect(usableTopics(gate(), input, [], TODAY)).toEqual(["habit"]);
    expect(usableTopics(gate(["weight", "habit"]), data(WEIGHT), [], TODAY)).toEqual(["habit", "weight"]);
  });

  it("drops a topic without the figures its sentence needs", () => {
    expect(usableTopics(gate(), data([SALT_OVER[0], WATER[1]]), [], TODAY)).toEqual(["habit"]);
    expect(usableTopics(gate(), data([...WEIGHT, ...WATER]), [], TODAY)).toEqual(["habit", "water", "weight"]);
  });

  it("offers only what the gate allows", () => {
    const everything = data([...SALT_OVER, ...FAT_OVER, ...ENERGY_OVER, ...WEIGHT, ...WATER]);
    expect(usableTopics(gate(["salt", "saturated_fat", "habit"]), everything, [], TODAY)).toEqual(["salt", "saturated_fat", "habit"]);
    expect(usableTopics({ ...gate([]), mode: "figures_only" }, everything, [], TODAY)).toEqual([]);
  });

  it("takes turns between habit, water and weight when nothing is over", () => {
    const input = data([...WEIGHT, ...WATER]);
    expect(live(6, input)).toEqual(["habit", "water", "weight", "habit", "water", "weight"]);
  });

  it("drops a topic shown on each of the three days before", () => {
    const streak = [1, 2, 3].map((daysAgo) => shown(daysAgo, "salt"));
    expect(usableTopics(gate(), data(SALT_OVER), streak, TODAY)).toEqual(["habit"]);
    expect(live(8, data(SALT_OVER))).toEqual(["salt", "salt", "salt", "habit", "salt", "salt", "salt", "habit"]);
  });

  it("stays with the only usable topic", () => {
    expect(live(5, data(SALT_OVER), gate(["salt"]))).toEqual(Array(5).fill("salt"));
  });

  it("keeps a topic shown on three days with a gap, or only twice before today", () => {
    const gap = [1, 2, 4].map((daysAgo) => shown(daysAgo, "salt"));
    const today = [0, 1, 2].map((daysAgo) => shown(daysAgo, "salt"));
    expect(usableTopics(gate(), data(SALT_OVER), gap, TODAY)[0]).toBe("salt");
    expect(usableTopics(gate(), data(SALT_OVER), today, TODAY)[0]).toBe("salt");
  });

  it("gives the same answer again once today's advice is saved", () => {
    const input = data([...SALT_OVER, ...WATER]);
    const before = [1, 2, 3].map((daysAgo) => shown(daysAgo, "salt"));
    expect(usableTopics(gate(), input, [shown(0, "habit"), ...before], TODAY)).toEqual(usableTopics(gate(), input, before, TODAY));
  });
});

describe("topicText", () => {
  const foods = [
    food("M1", "rice", { calories: 900, saltG: 0, saturatedFatG: 1, times: 9, topFor: ["energy"] }),
    food("M2", "noodles", { calories: 400, saltG: 5.2, saturatedFatG: 3, times: 2, topFor: ["salt"] }),
    food("M3", "steak", { calories: 700, saltG: 1, saturatedFatG: 12, times: 3, topFor: ["saturated_fat"] }),
  ];
  const observe = (topic: AdviceTopic, input: AdviceData, language: "vi" | "ja" | "en") =>
    topicText(topic, input, language);

  it("fills in the figures and the food that added the most salt", () => {
    const input = data(SALT_OVER, foods);
    expect(observe("salt", input, "vi")).toEqual({
      title: TOPIC_COPY.salt.title.vi,
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là noodles vi.",
      factIds: ["F1", "F2"],
    });
    expect(observe("salt", input, "ja").observation)
      .toBe("1日あたり少なくとも11gの食塩をとっています。1日7.5g未満が目安です。最も多くとっているのは「noodles ja」からです。");
    expect(observe("salt", input, "en").observation)
      .toBe("You eat at least 11 g of salt a day, while the advised level is under 7.5 g of salt a day. The largest amount comes from noodles en.");
  });

  it("names the food marked as the top one for the topic", () => {
    const facts = [...SALT_OVER, ...FAT_OVER, ...ENERGY_OVER];
    const named = (topic: AdviceTopic) => observe(topic, data(facts, foods), "en").observation;
    expect(named("salt")).toContain("noodles en");
    expect(named("saturated_fat")).toContain("steak en");
    expect(named("energy")).toContain("rice en");
    expect(named("habit")).toContain("rice en");
  });

  it("names no food when none is marked as the top one, however salty", () => {
    for (const none of [[], [food("M1", "pickles", { saltG: 9, topFor: ["energy"] }), food("M2", "stew", { saltG: 3 })]]) {
      expect(observe("salt", data(SALT_OVER, none), "vi")).toMatchObject({
        observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày.",
      });
    }
  });

  it("says who set the limit", () => {
    const input = data([...SALT_OVER, ...FAT_OVER]);
    input.limitSource = { salt: "custom", saturatedFat: "japan_2025" };
    expect(observe("salt", input, "en").observation).toContain("your own limit is under 7.5 g");
    expect(observe("saturated_fat", input, "en").observation).toContain("the advised level is at most 15 g");
    input.limitSource = { salt: "japan_2025", saturatedFat: "custom" };
    expect(observe("salt", input, "en").observation).toContain("the advised level is under 7.5 g");
    expect(observe("saturated_fat", input, "en").observation).toContain("your own limit is at most 15 g");
  });

  it("says in Japanese that a weight went up or stayed", () => {
    const weight = (value: number) => observe("weight", data([fact("F7", "weight_change", "weight", value, false, 25)]), "ja").observation;
    expect([weight(-5), weight(5), weight(0)]).toEqual([
      "体重は25日間で5kg減っています。", "体重は25日間で5kg増えています。", "体重は25日間で変わっていません。",
    ]);
  });

  it("states energy against the person's target", () => {
    const input = data(ENERGY_OVER);
    expect(observe("energy", input, "vi").observation).toBe("Bạn đang ăn ít nhất 2.400 kcal mỗi ngày, mục tiêu 1.850 kcal mỗi ngày.");
    expect(observe("energy", input, "ja").observation).toBe("1日あたり少なくとも2,400kcalをとっています。目標は1日1,850kcalです。");
    expect(observe("energy", input, "en").observation).toBe("You eat at least 2,400 kcal a day, compared with your target of 1,850 kcal a day.");
  });

  it("states only the figure for weight and water, and names no food", () => {
    const input = data([...WEIGHT, ...WATER], foods);
    expect(observe("weight", input, "vi")).toMatchObject({
      observation: "Cân nặng của bạn giảm 0,8 kg trong 21 ngày.", factIds: ["F7"],
    });
    expect(observe("weight", input, "ja").observation).toBe("体重は21日間で0.8kg減っています。");
    expect(observe("weight", input, "en").observation).toBe("Your weight is down 0.8 kg in 21 days.");
    expect(observe("water", input, "vi")).toMatchObject({
      observation: "Mấy ngày qua, bạn đã ghi 1.200 ml nước mỗi ngày.", factIds: ["F8"],
    });
    expect(observe("water", input, "ja").observation).toBe("ここ数日、1日あたり1,200mlの水分を記録しています。");
    expect(observe("water", input, "en").observation).toBe("Over the past few days, your diary shows 1,200 ml of water logged a day.");
  });

  it("names the usual food for habit only when it was logged more than once", () => {
    expect(observe("habit", data([], foods), "vi").observation).toBe("Dạo này bạn hay ghi rice vi.");
    expect(observe("habit", data([], [food("M1", "rice")]), "vi")).toMatchObject({
      observation: "Tuần qua bạn có ghi nhật ký ăn uống.", factIds: [],
    });
  });

  it("keeps a food name with special characters as it is", () => {
    const odd = food("M1", "x", { topFor: ["salt"], name: { vi: "{avg} $& $1", ja: "x", en: "x" } });
    expect(observe("salt", data(SALT_OVER, [odd]), "vi").observation).toMatch(/Món góp nhiều nhất là \{avg\} \$& \$1\.$/);
  });

  it("names no food when its name is blank", () => {
    const blank = food("M1", "x", { topFor: ["salt"], name: { vi: " ", ja: "x", en: "x" } });
    expect(observe("salt", data(SALT_OVER, [blank]), "vi").observation).not.toContain("Món góp nhiều nhất");
  });

  it("takes the first food on a tie", () => {
    const tied = [food("M1", "a", { times: 2 }), food("M2", "b", { times: 2 })];
    expect(observe("habit", data([], tied), "en").observation).toContain("a en");
  });

  it("throws instead of leaving a gap when a figure is missing", () => {
    expect(() => observe("salt", data([SALT_OVER[1]]), "vi")).toThrow("salt_avg");
    expect(() => observe("salt", data([SALT_OVER[0]]), "vi")).toThrow("salt_limit");
    expect(() => observe("water", data(), "vi")).toThrow("water_avg");
  });
});
