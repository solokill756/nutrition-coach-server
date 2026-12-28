import { ADVICE_TOPICS } from "./advice-gate";
import { buildFixedAdvice, pickFixedAdvice, RecentAdvice, usableTopics } from "./fixed-advice";
import { FIXED_COPY } from "./fixed-copy";
import type { AdviceData, AdviceFact, AdviceFood, AdviceGate, AdviceTopic } from "./types";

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
  loggedNames: { vi: [], ja: [], en: [] },
  weighIns: { fastLoss: false, today: false },
  coverage: { salt: 0.9, saturatedFat: 0.9 },
  limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
  diaryKey: "diary",
  profileKey: "profile",
});

const gate = (topics: readonly AdviceTopic[] = ADVICE_TOPICS): AdviceGate =>
  ({ mode: "advice", aiAllowed: true, topics: [...topics], blockEatLess: false });

const shown = (daysAgo: number, topic: AdviceTopic, actionKey: string | null, feedback: RecentAdvice["feedback"] = null): RecentAdvice =>
  ({ dateKey: dayKey(daysAgo), topic, actionKey, action: actionKey ?? "written by AI", feedback });

const advise = (input: AdviceData, recent: RecentAdvice[] = [], allowed = gate(), todayKey = TODAY) =>
  pickFixedAdvice(usableTopics(allowed, input, recent, todayKey), input, recent, "en", todayKey);

/** Lives through consecutive days and returns what was shown on each. */
function live(days: number, input: AdviceData, allowed = gate()): RecentAdvice[] {
  const history: RecentAdvice[] = [];
  for (let day = 0; day < days; day += 1) {
    const todayKey = dayKey(-day);
    const { topic, actionKey, action } = advise(input, history, allowed, todayKey);
    history.push({ dateKey: todayKey, topic, actionKey, action, feedback: null });
  }
  return history;
}

const actionKeys = (topic: AdviceTopic) => Object.keys(FIXED_COPY[topic].actions);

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
    expect(live(6, input).map(({ topic }) => topic)).toEqual(["habit", "water", "weight", "habit", "water", "weight"]);
  });

  it("drops a topic shown on each of the three days before, also when AI wrote it", () => {
    const streak = [shown(1, "salt", null), shown(2, "salt", "salt_dip"), shown(3, "salt", "salt_broth")];
    expect(usableTopics(gate(), data(SALT_OVER), streak, TODAY)).toEqual(["habit"]);
    expect(usableTopics(gate(["salt"]), data(SALT_OVER), streak, TODAY)).toEqual(["salt"]);
  });

  it("keeps a topic shown on three days with a gap, or only twice before today", () => {
    const gap = [shown(1, "salt", null), shown(2, "salt", null), shown(4, "salt", null)];
    const today = [shown(0, "salt", null), shown(1, "salt", null), shown(2, "salt", null)];
    expect(usableTopics(gate(), data(SALT_OVER), gap, TODAY)[0]).toBe("salt");
    expect(usableTopics(gate(), data(SALT_OVER), today, TODAY)[0]).toBe("salt");
  });

  it("keeps a repeated topic when the person rejected everything else", () => {
    const recent = [
      shown(1, "salt", null), shown(2, "salt", null), shown(3, "salt", null),
      ...actionKeys("habit").map((key, index) => shown(10 + index, "habit", key, "not_for_me")),
    ];
    expect(usableTopics(gate(), data(SALT_OVER), recent, TODAY)).toContain("salt");
    expect(advise(data(SALT_OVER), recent).topic).toBe("salt");
  });
});

describe("pickFixedAdvice", () => {
  it("changes topic after three days of salt", () => {
    expect(live(4, data(SALT_OVER)).map(({ topic }) => topic)).toEqual(["salt", "salt", "salt", "habit"]);
  });

  it("stays with the only usable topic", () => {
    expect(live(5, data(SALT_OVER), gate(["salt"])).map(({ topic }) => topic)).toEqual(Array(5).fill("salt"));
  });

  it.each<[string, number, AdviceFact[], AdviceTopic[]]>([
    ["only habit", 14, [], ["habit"]],
    ["salt over, and habit", 21, SALT_OVER, ["salt", "habit"]],
    ["saturated fat over, and habit", 21, FAT_OVER, ["saturated_fat", "habit"]],
    ["everything", 30, [...SALT_OVER, ...FAT_OVER, ...ENERGY_OVER, ...WEIGHT, ...WATER], [...ADVICE_TOPICS]],
  ])("gives seven different actions in every seven days with %s", (_case, days, facts, topics) => {
    const keys = live(days, data(facts), gate(topics)).map(({ actionKey }) => actionKey);
    for (let start = 0; start + 7 <= keys.length; start += 1) {
      expect(new Set(keys.slice(start, start + 7)).size).toBe(7);
    }
  });

  it("moves to another topic once every action of the first was used this week", () => {
    const used = [shown(2, "salt", "salt_broth"), shown(4, "salt", "salt_dip"), shown(6, "salt", "salt_label")];
    expect(advise(data(SALT_OVER), used).topic).toBe("habit");
    const older = [used[0], used[1], shown(7, "salt", "salt_label")];
    expect(advise(data(SALT_OVER), older).actionKey).toBe("salt_label");
  });

  it("keeps a topic for a fourth day when the others have no free action", () => {
    expect(live(8, data(SALT_OVER)).map(({ topic }) => topic))
      .toEqual(["salt", "salt", "salt", "habit", "habit", "habit", "habit", "salt"]);
  });

  it("does not offer a rejected action for 28 days", () => {
    const rejected = (daysAgo: number) => [
      shown(daysAgo, "salt", "salt_broth", "not_for_me"), shown(8, "salt", "salt_dip"), shown(7, "salt", "salt_label"),
    ];
    expect(advise(data(SALT_OVER), rejected(28)).actionKey).toBe("salt_dip");
    expect(advise(data(SALT_OVER), rejected(29)).actionKey).toBe("salt_broth");
    expect(advise(data(SALT_OVER), [shown(0, "salt", "salt_broth", "not_for_me")]).actionKey).toBe("salt_dip");
  });

  it("takes the least recently used action when all were used, never a rejected one", () => {
    const recent = [shown(1, "salt", "salt_dip"), shown(2, "salt", "salt_label"), shown(3, "salt", "salt_broth", "not_for_me")];
    expect(advise(data(SALT_OVER), recent, gate(["salt"])).actionKey).toBe("salt_label");
  });

  it("takes the least recently used action when all were rejected", () => {
    const recent = [
      shown(9, "salt", "salt_dip", "not_for_me"), shown(12, "salt", "salt_label", "not_for_me"), shown(10, "salt", "salt_broth", "not_for_me"),
    ];
    expect(advise(data(SALT_OVER), recent, gate(["salt"])).actionKey).toBe("salt_label");
  });

  it("gives the same answer again once today's advice is saved", () => {
    const input = data([...SALT_OVER, ...WATER]);
    const history = live(5, input);
    const today = history[4];
    expect(advise(input, history, gate(), today.dateKey)).toEqual(advise(input, history.slice(0, 4), gate(), today.dateKey));
    expect(advise(input, [...history].reverse(), gate(), today.dateKey).actionKey).toBe(today.actionKey);
  });

  it("never gives a topic the gate left out", () => {
    const everything = data([...SALT_OVER, ...FAT_OVER, ...ENERGY_OVER, ...WEIGHT, ...WATER]);
    const topics = live(30, everything, gate(["salt", "saturated_fat", "habit"])).map(({ topic }) => topic);
    expect([...new Set(topics)].sort()).toEqual(["habit", "salt", "saturated_fat"]);
  });

  it("refuses to choose from no topics", () => {
    expect(() => pickFixedAdvice([], data(), [], "en", TODAY)).toThrow("No advice topic");
  });
});

describe("pickFixedAdvice sentences", () => {
  const foods = [
    food("M1", "rice", { calories: 900, saltG: 0, saturatedFatG: 1, times: 9, topFor: ["energy"] }),
    food("M2", "noodles", { calories: 400, saltG: 5.2, saturatedFatG: 3, times: 2, topFor: ["salt"] }),
    food("M3", "steak", { calories: 700, saltG: 1, saturatedFatG: 12, times: 3, topFor: ["saturated_fat"] }),
  ];
  const observe = (topic: AdviceTopic, input: AdviceData, language: "vi" | "ja" | "en") =>
    pickFixedAdvice([topic], input, [], language, TODAY);

  it("fills in the figures and the food that added the most salt", () => {
    const input = data(SALT_OVER, foods);
    expect(observe("salt", input, "vi")).toEqual({
      topic: "salt",
      actionKey: "salt_broth",
      title: FIXED_COPY.salt.title.vi,
      observation: "Bạn đang ăn ít nhất 11 g muối mỗi ngày, mức khuyên là dưới 7,5 g muối mỗi ngày. Món góp nhiều nhất là noodles vi.",
      action: "Khi ăn món nước, để lại phần nước dùng.",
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
});

describe("weighing in", () => {
  const onlyWeight = gate(["weight"]);

  it("is not suggested to a person who did it today", () => {
    const input = { ...data(WEIGHT), weighIns: { fastLoss: false, today: true } };
    const chosen = live(9, input, onlyWeight).map(({ actionKey }) => actionKey);
    expect(new Set(chosen)).toEqual(new Set(["weight_same_time", "weight_walk"]));
    expect(live(9, data(WEIGHT), onlyWeight).map(({ actionKey }) => actionKey)).toContain("weight_weekly");
  });
});

describe("buildFixedAdvice", () => {
  it("keeps a saved action while the figures and the language change", () => {
    const input = data([fact("F3", "salt_avg", "salt", 9, true), fact("F4", "salt_limit", "salt", 7.5)]);
    expect(buildFixedAdvice("salt", "salt_label", input, "en")).toEqual({
      topic: "salt",
      actionKey: "salt_label",
      title: FIXED_COPY.salt.title.en,
      observation: "You eat at least 9 g of salt a day, while the advised level is under 7.5 g of salt a day.",
      action: FIXED_COPY.salt.actions.salt_label.en,
      factIds: ["F3", "F4"],
    });
  });

  it("throws instead of leaving a gap when a figure is missing", () => {
    expect(() => buildFixedAdvice("salt", "salt_dip", data([SALT_OVER[1]]), "vi")).toThrow("salt_avg");
    expect(() => buildFixedAdvice("salt", "salt_dip", data([SALT_OVER[0]]), "vi")).toThrow("salt_limit");
    expect(() => buildFixedAdvice("water", "water_tea", data(), "vi")).toThrow("water_avg");
  });

  it("throws for an action the topic does not have", () => {
    expect(() => buildFixedAdvice("habit", "salt_dip", data(), "vi")).toThrow("salt_dip");
  });
});
