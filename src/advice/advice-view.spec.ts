import { saltGToSodiumMg } from "../nutrition/japan-limits";
import { shiftDayKey } from "./advice-amounts";
import { buildAdviceData, type DiaryInput, type LoggedItem } from "./advice-facts";
import { adviceGate } from "./advice-gate";
import { type AdviceContext, aiContent, canGenerate, canShowAi, type StoredAdvice, visibleFacts } from "./advice-view";
import type { AdviceProfile, AdviceTopic } from "./types";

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
const WITHOUT_NOODLES = ITEMS.map((item) => ({ ...item, name: item.name === NOODLES ? "Phở" : item.name }));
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

/** AI advice about `topic`, written from the diary before it changed. Its action names `food`. */
function written(topic: AdviceTopic, food: string | null = NOODLES): StoredAdvice {
  const { data } = contextOf();
  const content = aiContent({ topic, action: `Để ý món ${food}.`, namedFoods: food ? [food] : [], sources: [] }, data, "vi");
  return {
    id: 1, dateKey: TODAY, language: "vi", origin: "ai", topic, actionKey: null, content, diaryKey: data.diaryKey, profileKey: data.profileKey,
    feedback: null, createdAt: new Date(),
  };
}
const all = (["salt", "saturated_fat", "energy", "water", "weight", "habit"] as const).map((topic) => written(topic));
const shownWith = (changes: Partial<DiaryInput>) => all.filter((advice) => canShowAi(advice, contextOf(changes))).map(({ topic }) => topic);
const EVERY_TOPIC = all.map(({ topic }) => topic);

describe("aiContent", () => {
  it("puts the action under the title, the observation and the figures of the app", () => {
    const { data } = contextOf();
    const sources = [{ title: "Less salt", url: null }];
    expect(aiContent({ topic: "salt", action: "Để lại nước dùng.", namedFoods: [NOODLES], sources }, data, "vi")).toEqual({
      title: "Muối đang cao hơn mức đề ra",
      observation: "Bạn đang ăn ít nhất 9,7 g muối mỗi ngày, mức khuyên là dưới 6,5 g muối mỗi ngày. Món góp nhiều nhất là Mì ramen.",
      action: "Để lại nước dùng.",
      figures: [
        { kind: "salt_avg", text: "ít nhất 9,7 g muối mỗi ngày" }, { kind: "salt_limit", text: "mức khuyên là dưới 6,5 g muối mỗi ngày" },
      ],
      foods: data.foods.map(({ name, saltG, saturatedFatG, calories }) => ({ name: name.vi, saltG, saturatedFatG, calories })),
      namedFoods: [NOODLES], coverage: 1, limitSource: "japan_2025", sources,
    });
  });
});

describe("AI advice after the diary changed", () => {
  it("stays while nothing changed", () => {
    expect(shownWith({})).toEqual(EVERY_TOPIC);
  });

  it("stays when the figures moved but its topic is still one for today", () => {
    expect(shownWith({ items: [meal(1, "Cơm tấm", 700, 3, 8), ...ITEMS] })).toEqual(EVERY_TOPIC);
    expect(shownWith({ items: ITEMS.slice(0, -1), targetCalories: 1960, waterTargetMl: 2500 })).toEqual(EVERY_TOPIC);
    // Another food adds more salt now. The app says so itself, and the action still suits the noodles.
    expect(shownWith({ items: [meal(1, "Dưa muối", 5, 30), ...ITEMS] })).toEqual(EVERY_TOPIC);
  });

  it("goes when its average is no longer over the limit", () => {
    const items = [1, 2, 3].flatMap((day) => [meal(day, NOODLES, 1200, 3, 12), meal(day, "Cơm gà", 1100, 1, 10)]);
    expect(shownWith({ items })).toEqual(["saturated_fat", "energy", "water", "weight", "habit"]);
    expect(shownWith({ targetCalories: 3000 })).not.toContain("energy");
  });

  it("goes when the figure of its topic is missing", () => {
    expect(shownWith({ water: [] })).not.toContain("water");
    expect(shownWith({ targetCalories: null })).not.toContain("energy");
  });

  it("goes when it is about weight and the person turned out to lose weight fast", () => {
    const weights = [{ dayKey: daysAgo(20), kg: 61 }, { dayKey: TODAY, kg: 57.5 }];
    expect(shownWith({ weights })).toEqual(["salt", "saturated_fat", "energy", "water", "habit"]);
  });

  it("goes when the food it names left the diary, for everyone", () => {
    expect(shownWith({ items: WITHOUT_NOODLES })).toEqual([]);
    expect(canShowAi(written("water", null), contextOf({ items: WITHOUT_NOODLES }))).toBe(true);
  });

  it("stays while the food is logged on any of the fourteen days, also when it is not listed any more", () => {
    const others = Array.from({ length: 12 }, (_, index) => [1, 2, 3].map((day) => meal(day, `Món ${index}`, 1, 0.001, 0.001))).flat();
    const context = contextOf({ items: [...others, ...others, meal(13, NOODLES, 10)] });
    expect(context.data.foods.map(({ name }) => name.vi)).not.toContain(NOODLES);
    expect(canShowAi(written("habit"), context)).toBe(true);
    expect(canShowAi(written("habit"), contextOf({ items: [...others, meal(14, NOODLES, 10)] }))).toBe(false);
  });
});

describe("asking again after the diary changed", () => {
  // Hides the advice, which names the noodles.
  const changed: Partial<DiaryInput> = { items: WITHOUT_NOODLES };
  const after = (hours: number, changes: Partial<DiaryInput>) => {
    const at = new Date(Date.now() - hours * HOUR_MS);
    return canGenerate({
      ...contextOf(changes), stored: [{ ...written("salt"), createdAt: at }],
      aiCalls: { used: 1, isRunning: false, last: { at, language: "vi", diaryKey: "diary", isOver: true } },
    });
  };

  it("waits three hours although the advice is hidden", () => {
    expect(after(2.9, changed)).toBe(false);
    expect(after(3.1, changed)).toBe(true);
  });

  it("does not ask while the advice may still be shown and the diary is the same", () => {
    expect(after(3.1, {})).toBe(false);
    expect(after(3.1, { diaryKey: "changed" })).toBe(true);
  });
});

describe("asking for the first time", () => {
  const first = (changes: Partial<DiaryInput>) => canGenerate({ ...contextOf(changes), aiCalls: { used: 0, isRunning: false, last: null } });

  it("is possible with a food to write about", () => {
    expect(first({})).toBe(true);
  });

  it("is not possible when no food matters for the topic", () => {
    // Much energy, but only from food the app may not name to this person.
    const profile = { ...PROFILE, allergies: ["Shellfish"] };
    const context = contextOf({ profile });
    expect(context.data.foods).toEqual([]);
    expect(first({ profile })).toBe(false);
  });
});
