import { saltGToSodiumMg } from "../nutrition/japan-limits";
import { shiftDayKey } from "./advice-amounts";
import { buildAdviceData, type DiaryInput, type LoggedItem } from "./advice-facts";
import { adviceGate } from "./advice-gate";
import { adviceContent, type AdviceContext, adviceView, canGenerate, canShowAi, type StoredAdvice, visibleFacts } from "./advice-view";
import type { AdviceLanguage, AdviceProfile, AdviceTopic, FactKind } from "./types";

const TODAY = "2026-12-27";
const daysAgo = (days: number) => shiftDayKey(TODAY, -days);
const HOUR_MS = 3_600_000;

const meal = (days: number, name: string, calories: number, saltG = 0, saturatedFatG = 0): LoggedItem => ({
  dayKey: daysAgo(days), foodId: null, name, savedMeal: false, calories, sodiumMg: saltGToSodiumMg(saltG), saturatedFatG,
  loggedCreatedAt: new Date("2026-12-20T03:00:00Z"), label: null, labelScannedAt: null,
});
const NOODLES = "Mì ramen";
const ITEMS = [1, 2, 3].flatMap((day) => [meal(day, NOODLES, 1200, 6.2, 12), meal(day, "Cơm gà", 1100, 3, 10)])
  .concat(meal(1, "Khoai tây chiên", 300, 1.5, 3));
const PROFILE: AdviceProfile = { age: 30, sex: "female", heightCm: 160, weightKg: 60, conditions: [], allergies: [] };

function contextOf(changes: Partial<DiaryInput> = {}): AdviceContext {
  const profile = changes.profile ?? PROFILE;
  const gate = adviceGate(profile);
  const data = buildAdviceData({
    items: ITEMS, todayKey: TODAY, profile, gate, diaryKey: "diary", targetCalories: 2040, limits: { salt: null, saturatedFat: null },
    weights: [{ dayKey: daysAgo(20), kg: 61 }, { dayKey: daysAgo(1), kg: 60 }],
    water: [{ dayKey: daysAgo(1), ml: 1000 }], waterTargetMl: 2000, exercise: [], ...changes,
  });
  return {
    userId: 7, language: "vi", dateKey: TODAY, data: { ...data, facts: visibleFacts(data.facts, gate) }, gate, consent: true,
    stored: [], aiEnabled: true, aiCalls: { used: 1, isRunning: false, last: null },
  };
}

/** AI advice about `topic`, written from the diary before it changed, that states these figures and names the noodles. */
function written(topic: AdviceTopic, kinds: FactKind[], language: AdviceLanguage = "vi"): StoredAdvice {
  const { data } = contextOf();
  const factIds = kinds.map((kind) => data.facts.find((fact) => fact.kind === kind)!.id);
  const foodIds = data.foods.filter(({ name }) => name.vi === NOODLES).map(({ id }) => id);
  const content = adviceContent({ topic, title: "", observation: "", action: "", factIds, foodIds }, data, language);
  return {
    id: 1, dateKey: TODAY, language, origin: "ai", topic, actionKey: null, content, diaryKey: data.diaryKey, profileKey: data.profileKey,
    feedback: null, createdAt: new Date(),
  };
}
const contentOf = (topic: AdviceTopic, data: AdviceContext["data"]) =>
  adviceContent({ topic, title: "", observation: "", action: "", factIds: [], foodIds: [] }, data, "vi");
const SALT = written("salt", ["salt_avg", "salt_limit"]);
const FAT = written("saturated_fat", ["sat_fat_avg", "sat_fat_limit"]);
const ENERGY = written("energy", ["energy_avg", "energy_target"]);
const WATER = written("water", ["water_avg", "water_target"]);
const WEIGHT = written("weight", ["weight_change"]);
const HABIT = written("habit", []);
const all = [SALT, FAT, ENERGY, WATER, WEIGHT, HABIT];
const shownWith = (changes: Partial<DiaryInput>) => all.filter((advice) => canShowAi(advice, contextOf(changes))).map(({ topic }) => topic);
const EVERY_TOPIC = all.map(({ topic }) => topic);

describe("AI advice after the diary changed", () => {
  it("stays while nothing changed", () => {
    expect(shownWith({})).toEqual(EVERY_TOPIC);
  });

  it("stays after plain new meals, water and exercise of today", () => {
    const today = [meal(0, "Bánh mì", 900, 8, 30), meal(0, NOODLES, 900, 9, 20), meal(0, "Trà sữa", 500)];
    expect(shownWith({
      items: [...today, ...ITEMS], water: [{ dayKey: TODAY, ml: 3000 }, { dayKey: daysAgo(1), ml: 1000 }],
      exercise: [{ dayKey: TODAY, kcal: 400 }],
    })).toEqual(EVERY_TOPIC);
  });

  it("stays when a snack or a dinner was added to an averaged day later, as its amounts are minimums", () => {
    expect(shownWith({ items: [meal(1, "Bánh", 150, 0.4, 2), ...ITEMS] })).toEqual(EVERY_TOPIC);
    expect(shownWith({ items: [meal(1, "Cơm tấm", 700, 3, 8), ...ITEMS] })).toEqual(EVERY_TOPIC);
  });

  it("goes when an average fell below the stated amount", () => {
    // The crisps: 300 kcal, 1.5 g of salt and 3 g of saturated fat.
    expect(shownWith({ items: ITEMS.slice(0, -1) })).toEqual(["water", "weight", "habit"]);
    expect(shownWith({ items: [meal(1, NOODLES, 1200, 5, 12), ...ITEMS.slice(1)] }))
      .toEqual(["saturated_fat", "energy", "water", "weight", "habit"]);
  });

  it("stays when an average reads the same", () => {
    expect(shownWith({ items: [meal(1, NOODLES, 1200, 6.21, 12), ...ITEMS.slice(1)] })).toEqual(EVERY_TOPIC);
  });

  it("stays when the target moved by 2 % or less, also across a hundred, and goes when it moved more", () => {
    expect(shownWith({ targetCalories: 2025 })).toEqual(EVERY_TOPIC);
    expect(shownWith({ targetCalories: 2055 })).toEqual(EVERY_TOPIC);
    // The saturated fat limit is a share of the goal.
    expect(shownWith({ targetCalories: 1960 })).toEqual(["salt", "water", "weight", "habit"]);
    expect(shownWith({ targetCalories: null })).not.toContain("energy");
  });

  it("goes when the water target moved more than 2 %, or the average reads differently in any way", () => {
    expect(shownWith({ waterTargetMl: 2040 })).toContain("water");
    expect(shownWith({ waterTargetMl: 2041 })).not.toContain("water");
    expect(shownWith({ water: [{ dayKey: daysAgo(1), ml: 1300 }] })).not.toContain("water");
    expect(shownWith({ water: [] })).not.toContain("water");
  });

  describe("without a figure in the text", () => {
    const PRESSURE: AdviceProfile = { ...PROFILE, conditions: ["hypertension"] };
    /** Salt a day on each of three days. The limit is 6 g. */
    const days = (saltG: number) => [1, 2, 3].flatMap((day) => [meal(day, "Dưa muối", 100, saltG), meal(day, "Cơm", 1900)]);
    const claims = (saltG: number, topic: AdviceTopic = "salt") => {
      const { data } = contextOf({ profile: PRESSURE, items: days(saltG) });
      const content = adviceContent(
        { topic, title: "", observation: "Bạn đang ăn nhiều muối hơn mức nên dùng.", action: "", factIds: [], foodIds: [] }, data, "vi",
      );
      return { ...SALT, topic, content, profileKey: data.profileKey };
    };
    const isShown = (advice: StoredAdvice, saltG: number) =>
      canShowAi(advice, contextOf({ profile: PRESSURE, items: days(saltG) }));

    it("goes when the salt fell under the limit, and stays while it is over", () => {
      expect(isShown(claims(8), 5)).toBe(false);
      expect(isShown(claims(8), 7)).toBe(true);
    });

    it("goes when the salt rose over the limit", () => {
      expect(isShown(claims(5), 8)).toBe(false);
      expect(isShown(claims(5), 5.5)).toBe(true);
    });

    it("goes on habits too, as that text may speak of any nutrient", () => {
      expect(isShown(claims(8, "habit"), 5)).toBe(false);
      expect(isShown(claims(8, "habit"), 7)).toBe(true);
    });
  });

  it("goes when a food it names as the top one is no longer that, on the topic of the advice", () => {
    // More salt than the noodles, but nothing else.
    const pickles = meal(1, "Dưa muối", 5, 30);
    expect(shownWith({ items: [pickles, ...ITEMS] })).toEqual(["saturated_fat", "energy", "water", "weight"]);
  });

  it("stays when the top food is not named", () => {
    const { data } = contextOf();
    const rice = data.foods.filter(({ name }) => name.vi === "Cơm gà").map(({ id }) => id);
    const content = adviceContent({ topic: "salt", title: "", observation: "", action: "", factIds: [], foodIds: rice }, data, "vi");
    expect(canShowAi({ ...SALT, content }, contextOf({ items: [meal(1, "Dưa muối", 5, 30), ...ITEMS] }))).toBe(true);
  });

  it("goes when it was stored before these values were", () => {
    const { basis: _basis, ...content } = HABIT.content;
    expect(canShowAi({ ...HABIT, content }, contextOf())).toBe(false);
  });

  it("goes when a food it names left the diary, for everyone", () => {
    expect(shownWith({ items: ITEMS.map((item) => ({ ...item, name: item.name === NOODLES ? "Phở" : item.name })) })).toEqual([]);
  });

  it("stays while the food is logged on any of the fourteen days, also when it is not listed any more", () => {
    const others = Array.from({ length: 12 }, (_, index) => [1, 2, 3].map((day) => meal(day, `Món ${index}`, 1, 0.001, 0.001))).flat();
    // Nothing was over a limit and the noodles were no top food when it was written.
    const { basis } = contentOf("habit", contextOf({ items: others }).data);
    const advice = { ...HABIT, content: { ...HABIT.content, basis } };
    const context = contextOf({ items: [...others, ...others, meal(13, NOODLES, 10)] });
    expect(context.data.foods.map(({ name }) => name.vi)).not.toContain(NOODLES);
    expect(canShowAi(advice, context)).toBe(true);
    expect(canShowAi(advice, contextOf({ items: [...others, meal(14, NOODLES, 10)] }))).toBe(false);
  });

  it("goes when it is about weight and the change reads differently, with or without the figure", () => {
    const weights = [{ dayKey: daysAgo(20), kg: 61 }, { dayKey: daysAgo(1), kg: 60 }, { dayKey: TODAY, kg: 59 }];
    expect(shownWith({ weights })).toEqual(["salt", "saturated_fat", "energy", "water", "habit"]);
    const plain = { ...WEIGHT, content: contentOf("weight", contextOf().data) };
    expect(canShowAi(plain, contextOf())).toBe(true);
    expect(canShowAi(plain, contextOf({ weights }))).toBe(false);
  });

  it("does not hand the stored values to the app", () => {
    expect(adviceView(contextOf(), SALT)).not.toHaveProperty("basis");
  });

  it("goes when it is about weight and the person turned out to lose weight fast", () => {
    expect(shownWith({ weights: [{ dayKey: daysAgo(20), kg: 61 }, { dayKey: TODAY, kg: 57.5 }] })).toEqual(["salt", "saturated_fat", "energy", "water", "habit"]);
  });
});

describe("asking again after the diary changed", () => {
  const changed: Partial<DiaryInput> = { items: ITEMS.slice(0, -1), diaryKey: "changed" };
  const after = (hours: number, changes: Partial<DiaryInput>) => {
    const at = new Date(Date.now() - hours * HOUR_MS);
    return canGenerate({
      ...contextOf(changes), stored: [{ ...ENERGY, createdAt: at }],
      aiCalls: { used: 1, isRunning: false, last: { at, language: "vi", diaryKey: "diary", isOver: true } },
    });
  };

  it("waits three hours although the advice is hidden", () => {
    expect(after(2.9, changed)).toBe(false);
    expect(after(3.1, changed)).toBe(true);
  });

  it("does the same when only the goal changed", () => {
    expect(after(2.9, { targetCalories: 1960 })).toBe(false);
    expect(after(3.1, { targetCalories: 1960 })).toBe(true);
    expect(after(3.1, {})).toBe(false);
  });
});
