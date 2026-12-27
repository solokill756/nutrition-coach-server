import { saltGToSodiumMg } from "../nutrition/japan-limits";
import { shiftDayKey } from "./advice-amounts";
import { buildAdviceData, type DiaryInput, type LoggedItem } from "./advice-facts";
import { adviceGate } from "./advice-gate";
import { adviceContent, type AdviceContext, canGenerate, canShowAi, type StoredAdvice, visibleFacts } from "./advice-view";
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

  it("goes when an entry of an averaged day was deleted", () => {
    expect(shownWith({ items: ITEMS.slice(0, -1) })).toEqual(["water", "weight", "habit"]);
  });

  it("goes when a snack was added to an averaged day later", () => {
    expect(shownWith({ items: [meal(2, "Bánh", 150, 0.4, 2), ...ITEMS] })).toEqual(["water", "weight", "habit"]);
  });

  it("goes when the amount of an entry was corrected, on the topics it changes", () => {
    expect(shownWith({ items: [meal(1, NOODLES, 1200, 3, 12), ...ITEMS.slice(1)] })).toEqual(["saturated_fat", "energy", "water", "weight", "habit"]);
  });

  it("stays when the change is too small to be seen", () => {
    expect(shownWith({ items: [meal(1, NOODLES, 1200, 6.21, 12), ...ITEMS.slice(1)] })).toEqual(EVERY_TOPIC);
  });

  it("goes when the calorie goal changed within the same hundred", () => {
    expect(contextOf({ targetCalories: 1960 }).data.profileKey).toBe(contextOf().data.profileKey);
    // The saturated fat limit is a share of the goal.
    expect(shownWith({ targetCalories: 1960 })).toEqual(["salt", "water", "weight", "habit"]);
  });

  it("goes when the water target or yesterday's water changed", () => {
    expect(shownWith({ waterTargetMl: 2100 })).not.toContain("water");
    expect(shownWith({ water: [{ dayKey: daysAgo(1), ml: 1300 }] })).not.toContain("water");
    expect(shownWith({ water: [] })).not.toContain("water");
  });

  it("goes when a food it names left the diary, for everyone", () => {
    expect(shownWith({ items: ITEMS.map((item) => ({ ...item, name: item.name === NOODLES ? "Phở" : item.name })) })).toEqual([]);
  });

  it("stays while the food is logged on any of the fourteen days, also when it is not listed any more", () => {
    const others = Array.from({ length: 12 }, (_, index) => [1, 2, 3].map((day) => meal(day, `Món ${index}`, 1, 0.001, 0.001))).flat();
    const items = [...others, ...others, meal(13, NOODLES, 10)];
    const context = contextOf({ items });
    expect(context.data.foods.map(({ name }) => name.vi)).not.toContain(NOODLES);
    expect(canShowAi(HABIT, context)).toBe(true);
    expect(canShowAi(HABIT, contextOf({ items: [...others, meal(14, NOODLES, 10)] }))).toBe(false);
  });

  it("goes when it is about weight and the person turned out to lose weight fast", () => {
    expect(shownWith({ weights: [{ dayKey: daysAgo(20), kg: 61 }, { dayKey: TODAY, kg: 57.5 }] })).toEqual(["salt", "saturated_fat", "energy", "water", "habit"]);
  });
});

describe("asking again after the diary changed", () => {
  const changed: Partial<DiaryInput> = { items: [meal(1, NOODLES, 1500, 6.2, 12), ...ITEMS.slice(1)], diaryKey: "changed" };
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
