import { saltGToSodiumMg } from "../nutrition/japan-limits";
import type { AllergenHit, SavedLabel } from "../food-labels/types";
import { adviceGate } from "./advice-gate";
import { shiftDayKey } from "./advice-amounts";
import { buildAdviceData, type DiaryInput, fingerprint, type LoggedItem } from "./advice-facts";
import { phraseFact } from "./phrases";
import type { AdviceData, AdviceProfile, FactKind } from "./types";

const TODAY = "2026-12-27";
const daysAgo = (days: number) => shiftDayKey(TODAY, -days);
const LOGGED = new Date("2026-12-20T03:00:00Z");
const BEFORE = new Date("2026-12-19T03:00:00Z");
const AFTER = new Date("2026-12-21T03:00:00Z");

const PROFILE: AdviceProfile = {
  age: 30, sex: "male", heightCm: 170, weightKg: 65, conditions: [], allergies: [],
};

type LabelInput = Partial<Omit<SavedLabel, "nutrients">> & { nutrients?: Partial<SavedLabel["nutrients"]> };

function label({ nutrients, ...rest }: LabelInput = {}): SavedLabel {
  return {
    nameJa: "", nameVi: "", nameEn: "", brand: "",
    basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
    nutrients: {
      calories: 100, proteinG: null, fatG: null, carbsG: null, saltG: null, sugarsG: null, fiberG: null,
      saturatedFatG: null, ...nutrients,
    },
    estimated: false, ingredientsJa: "", ingredientsVi: "", ingredientsEn: "",
    allergens: [], ingredientsComplete: false, ingredientsConfirmed: false,
    ...rest,
  };
}

const hit = (key: AllergenHit["key"], level: AllergenHit["level"]): AllergenHit => ({ key, level, evidence: "" });

function item(over: Partial<LoggedItem> = {}): LoggedItem {
  return {
    dayKey: daysAgo(1), foodId: null, name: "Cơm", savedMeal: false, calories: 500, sodiumMg: 0, saturatedFatG: 0,
    loggedCreatedAt: LOGGED, label: null, labelScannedAt: null, ...over,
  };
}

/** Two entries that make `dayKey` a full day, with all of the salt and fat in the first one. */
const fullDay = (dayKey: string, saltG = 0, saturatedFatG = 0, calories = 1000): LoggedItem[] => [
  item({ dayKey, name: "Phở", calories: calories / 2, sodiumMg: saltGToSodiumMg(saltG), saturatedFatG }),
  item({ dayKey, calories: calories / 2 }),
];
const threeDays = (saltG = 0, saturatedFatG = 0, calories = 1000) =>
  [1, 2, 3].flatMap((day) => fullDay(daysAgo(day), saltG, saturatedFatG, calories));

function build(over: Partial<DiaryInput> = {}): AdviceData {
  const profile = over.profile ?? PROFILE;
  return buildAdviceData({
    items: [], todayKey: TODAY, profile, gate: adviceGate(profile), diaryKey: "diary", targetCalories: 2000,
    limits: { salt: null, saturatedFat: null }, weights: [], water: [], waterTargetMl: 2200, exercise: [], ...over,
  });
}

const fact = (data: AdviceData, kind: FactKind) => data.facts.find((found) => found.kind === kind);
const kinds = (data: AdviceData) => data.facts.map((found) => found.kind);
const foodNames = (data: AdviceData) => data.foods.map((food) => food.name.vi);

describe("full days", () => {
  const fullDays = (items: LoggedItem[], targetCalories: number | null = 2000) =>
    build({ items, targetCalories }).fullDays;

  it("needs two entries and half of the calorie target", () => {
    expect(fullDays([item(), item()])).toBe(1);
    expect(fullDays([item({ calories: 1500 })])).toBe(0);
    expect(fullDays([item({ calories: 500 }), item({ calories: 499 })])).toBe(0);
  });

  it("is not fooled by how decimals add up", () => {
    expect(fullDays([item({ calories: 999.7 }), item({ calories: 0.1 }), item({ calories: 0.2 })])).toBe(1);
  });

  it("uses 2,300 kcal without a target", () => {
    expect(fullDays([item({ calories: 1000 }), item({ calories: 150 })], null)).toBe(1);
    expect(fullDays([item({ calories: 1000 }), item({ calories: 149 })], null)).toBe(0);
  });

  it("looks at the seven days before today", () => {
    expect(fullDays(fullDay(TODAY))).toBe(0);
    expect(fullDays(fullDay(daysAgo(7)))).toBe(1);
    expect(fullDays(fullDay(daysAgo(8)))).toBe(0);
  });
});

describe("salt and saturated fat", () => {
  it("averages full days and names the limit when it is passed", () => {
    const data = build({
      items: [...fullDay(daysAgo(1), 10), ...fullDay(daysAgo(2), 11), ...fullDay(daysAgo(3), 12)],
    });
    expect(fact(data, "salt_avg")).toMatchObject({ topic: "salt", value: 11, days: 3, over: true });
    expect(fact(data, "salt_limit")).toMatchObject({ topic: "salt", value: 7.5, over: false });
    expect(data.limitSource.salt).toBe("japan_2025");
  });

  it("leaves days that are not full out of the average", () => {
    const data = build({ items: [...threeDays(6), item({ dayKey: daysAgo(4), sodiumMg: 9000 })] });
    expect(fact(data, "salt_avg")).toMatchObject({ value: 6, days: 3 });
  });

  it("says nothing about the limit when it is not passed", () => {
    const data = build({ items: threeDays(3, 5) });
    expect(fact(data, "salt_avg")).toMatchObject({ value: 3, over: false });
    expect(fact(data, "sat_fat_avg")).toMatchObject({ value: 5, over: false });
    expect(kinds(data)).not.toContain("salt_limit");
    expect(kinds(data)).not.toContain("sat_fat_limit");
  });

  it("is not over when both figures read the same", () => {
    expect(fact(build({ items: threeDays(7.58) }), "salt_avg")).toMatchObject({ value: 7.5, over: false });
    expect(fact(build({ items: threeDays(7.6) }), "salt_avg")).toMatchObject({ value: 7.6, over: true });
    expect(fact(build({ items: threeDays(0, 0, 2000.5) }), "energy_avg")).toMatchObject({ value: 2000, over: false });
  });

  it("does not round a minimum up", () => {
    const data = build({ items: [...threeDays(0, 5.96), item({ dayKey: TODAY, calories: 600.6, sodiumMg: 1000 })] });
    expect(fact(data, "sat_fat_avg")?.value).toBe(5.9);
    expect(fact(data, "salt_today")?.value).toBe(2.5);
    expect(fact(data, "energy_today")?.value).toBe(600);
    expect(fact(data, "energy_left")?.value).toBe(1400);
  });

  it("does not round up in two steps", () => {
    // 5.997 g would read 6.0 g after a first rounding to two decimals.
    expect(fact(build({ items: threeDays(0, 5.997) }), "sat_fat_avg")?.value).toBe(5.9);
    expect(fact(build({ items: threeDays(0, 0, 1999.997) }), "energy_avg")?.value).toBe(1999);
  });

  it("does not lose a tenth to how the diary stores salt", () => {
    // 2 g of salt is stored as 787.40 mg of sodium, which is 1.999996 g.
    const items = threeDays().map((entry) => ({ ...entry, sodiumMg: 787.4 }));
    expect(fact(build({ items }), "salt_avg")?.value).toBe(4);
  });

  it("holds every value exactly as it is written out", () => {
    const { facts } = build({
      items: [...threeDays(9.87, 17.77, 2100.55), item({ dayKey: TODAY, calories: 600.6, sodiumMg: 1234 })],
      targetCalories: 2000.4, waterTargetMl: 2200,
      weights: [{ dayKey: daysAgo(9), kg: 70.17 }, { dayKey: TODAY, kg: 69.32 }],
      water: [{ dayKey: daysAgo(1), ml: 1000 }, { dayKey: daysAgo(2), ml: 1001 }],
    });
    expect(facts).toHaveLength(12);
    for (const { kind, value } of facts) {
      const written = phraseFact({ id: "F1", kind, topic: "salt", value, over: false }, "en", null);
      expect(written.replace(/,/g, "")).toMatch(new RegExp(`(^| )${Math.abs(value)} (g|kg|kcal|ml)`));
    }
  });

  it("caps a general limit at 6 g for a declared condition", () => {
    const over = { items: threeDays(7.11), limits: { salt: { grams: 7.5, source: "japan_2025" as const }, saturatedFat: null } };
    const data = build({ ...over, profile: { ...PROFILE, conditions: ["hypertension"] } });
    expect(fact(data, "salt_avg")).toMatchObject({ value: 7.1, over: true });
    expect(fact(data, "salt_limit")?.value).toBe(6);
    expect(data.limitSource.salt).toBe("condition_rule");
    expect(fact(build(over), "salt_avg")?.over).toBe(false);
  });

  it("compares saturated fat with 7% of the target energy", () => {
    const data = build({ items: threeDays(0, 16) });
    expect(fact(data, "sat_fat_avg")).toMatchObject({ topic: "saturated_fat", value: 16, over: true });
    expect(fact(data, "sat_fat_limit")?.value).toBe(15.6);
    expect(data.limitSource.saturatedFat).toBe("japan_2025");
  });

  it("uses the person's own limits", () => {
    const data = build({
      items: threeDays(5.5, 13),
      limits: { salt: { grams: 5, source: "custom" }, saturatedFat: { grams: 12, source: "condition_rule" } },
    });
    expect(fact(data, "salt_limit")?.value).toBe(5);
    expect(fact(data, "sat_fat_limit")?.value).toBe(12);
    expect(data.limitSource).toEqual({ salt: "custom", saturatedFat: "condition_rule" });
  });

  it("uses 6.5 g of salt when the sex is unknown", () => {
    const data = build({ items: threeDays(7), profile: { ...PROFILE, sex: null } });
    expect(fact(data, "salt_limit")?.value).toBe(6.5);
  });

  describe("with a declared condition", () => {
    const profile = { ...PROFILE, conditions: ["heart_disease"] };
    const salt = (limit: DiaryInput["limits"]["salt"]) => {
      const data = build({ items: threeDays(9), profile, limits: { salt: limit, saturatedFat: null } });
      return [fact(data, "salt_limit")?.value, data.limitSource.salt];
    };

    it("explains the salt limit by the condition, unless the person set it", () => {
      expect(salt(null)).toEqual([6, "condition_rule"]);
      expect(salt({ grams: 5.8, source: "japan_2025" })).toEqual([5.8, "condition_rule"]);
      expect(salt({ grams: 7, source: "condition_rule" })).toEqual([7, "condition_rule"]);
      expect(salt({ grams: 8, source: "custom" })).toEqual([8, "custom"]);
    });

    it("keeps the source of the saturated fat limit", () => {
      expect(build({ profile }).limitSource.saturatedFat).toBe("japan_2025");
    });

    it("ignores a blank condition", () => {
      expect(build({ profile: { ...PROFILE, conditions: [" "] } }).limitSource.salt).toBe("japan_2025");
    });
  });

  it("gives today's salt", () => {
    const data = build({ items: [item({ dayKey: TODAY, sodiumMg: saltGToSodiumMg(9) })] });
    expect(fact(data, "salt_today")).toMatchObject({ topic: "salt", value: 9, over: false });
  });

  it("gives no figure when nothing is known", () => {
    expect(kinds(build({ items: [...threeDays(), item({ dayKey: TODAY })] }))).toEqual([
      "energy_avg", "energy_target", "energy_today", "energy_left",
    ]);
  });
});

describe("coverage", () => {
  // 900 kcal under test, 100 kcal of unknown food.
  const coverage = (over: Partial<LoggedItem>) =>
    build({ items: [item({ calories: 900, ...over }), item({ calories: 100, name: "Rau" })] }).coverage;

  it("is the share of energy from foods with a figure", () => {
    const data = build({
      items: [item({ calories: 900, sodiumMg: 500 }), item({ calories: 0, name: "Nước" }), item({ calories: 100 })],
    });
    expect(data.coverage.salt).toBeCloseTo(0.9);
    expect(data.coverage.saturatedFat).toBe(0);
  });

  it("counts a zero only when the label stated it before the food was logged", () => {
    const stated = label({ nutrients: { saltG: 0 } });
    expect(coverage({ label: stated, labelScannedAt: BEFORE }).salt).toBeCloseTo(0.9);
    expect(coverage({ label: stated, labelScannedAt: LOGGED }).salt).toBeCloseTo(0.9);
    expect(coverage({ label: stated, labelScannedAt: AFTER }).salt).toBe(0);
    expect(coverage({ label: label(), labelScannedAt: BEFORE }).salt).toBe(0);
    expect(coverage({}).salt).toBe(0);
  });

  it("does not know an amount the label states but the entry lacks", () => {
    const stated = label({ nutrients: { saltG: 1.2, saturatedFatG: 3 } });
    expect(coverage({ label: stated, labelScannedAt: BEFORE })).toEqual({ salt: 0, saturatedFat: 0 });
    const [found] = build({ items: [item({ label: stated, labelScannedAt: BEFORE })] }).foods;
    expect(found).toMatchObject({ saltG: null, saturatedFatG: null });
  });

  it("adds a saved meal to the total but not to the coverage", () => {
    const data = build({ items: [item({ savedMeal: true, calories: 900, sodiumMg: 800 }), item({ calories: 100 })] });
    expect(fact(data, "salt_avg")?.value).toBe(2);
    expect(data.coverage.salt).toBe(0);
  });

  it("is unknown without a full day", () => {
    expect(build({ items: [item({ sodiumMg: 500 })] }).coverage).toEqual({ salt: null, saturatedFat: null });
  });
});

describe("energy", () => {
  it("compares the average with the target", () => {
    const over = build({ items: threeDays(0, 0, 2100) });
    expect(fact(over, "energy_avg")).toMatchObject({ topic: "energy", value: 2100, days: 3, over: true });
    expect(fact(over, "energy_target")).toMatchObject({ value: 2000, over: false });
    expect(fact(build({ items: threeDays(0, 0, 2000) }), "energy_avg")?.over).toBe(false);
  });

  // As on the dashboard.
  it("takes the exercise of the full days off before it says over, but shows what was eaten", () => {
    const energy = (target: number, ...exercise: [number, number][]) => fact(build({
      items: threeDays(0, 0, 2300), targetCalories: target, exercise: exercise.map(([days, kcal]) => ({ dayKey: daysAgo(days), kcal })),
    }), "energy_avg");
    expect(energy(2000)).toMatchObject({ value: 2300, over: true });
    expect(energy(2000, [1, 500], [2, 100], [3, 300])).toMatchObject({ value: 2300, over: false });
    expect(energy(2000, [1, 500], [2, 100], [3, 297])).toMatchObject({ value: 2300, over: true });
    // The fourth day has no full diary and today is not averaged.
    expect(energy(2000, [4, 5000], [0, 5000])).toMatchObject({ value: 2300, over: true });
  });

  it("gives what is left today only while something is left", () => {
    const today = (calories: number) => build({ items: [item({ dayKey: TODAY, calories })] });
    expect(fact(today(1200), "energy_today")?.value).toBe(1200);
    expect(fact(today(1200), "energy_left")?.value).toBe(800);
    expect(kinds(today(2000))).not.toContain("energy_left");
    expect(kinds(today(2500))).not.toContain("energy_left");
  });

  it("compares nothing without a target", () => {
    const data = build({ items: [...threeDays(9, 20, 3000), item({ dayKey: TODAY })], targetCalories: null });
    expect(fact(data, "energy_avg")).toMatchObject({ value: 3000, over: false });
    expect(kinds(data)).not.toContain("energy_target");
    expect(kinds(data)).not.toContain("energy_left");
    expect(fact(data, "sat_fat_limit")?.value).toBe(17.9);
  });
});

describe("weight and water", () => {
  const weights = (...entries: [number, number][]) =>
    fact(build({ weights: entries.map(([days, kg]) => ({ dayKey: daysAgo(days), kg })) }), "weight_change");

  it("compares the first and last weight of 28 days, in any order", () => {
    expect(weights([0, 69.2], [21, 70], [10, 75])).toMatchObject({ topic: "weight", value: -0.8, days: 21, over: false });
    expect(weights([0, 70], [7, 70])).toMatchObject({ value: 0, days: 7 });
    expect(weights([0, 70.09], [7, 70])).toMatchObject({ value: 0 });
    expect(weights([0, 70.1], [7, 70])).toMatchObject({ value: 0.1 });
    expect(weights([0, 69.75], [7, 70])).toMatchObject({ value: -0.3 });
  });

  it("needs two weights seven days apart", () => {
    expect(weights([0, 69], [6, 70])).toBeUndefined();
    expect(weights([0, 69])).toBeUndefined();
    expect(weights([0, 69], [28, 70])).toBeUndefined();
  });

  it.each<[string, [number, number][], boolean]>([
    ["5 % in 21 days", [[21, 60], [0, 57]], true],
    ["a little less", [[21, 60], [0, 57.1]], false],
    ["5 % since the highest weight, not the first", [[21, 60], [10, 62], [1, 58.9]], true],
    ["5 % within three days", [[3, 80], [0, 76]], true],
    ["a loss that came back", [[21, 60], [10, 56], [0, 59]], false],
    ["a gain", [[21, 57], [0, 60]], false],
    ["a loss from more than 28 days ago", [[28, 60], [0, 57]], false],
    ["one weight", [[0, 57]], false],
  ])("tells whether a person lost weight fast: %s", (_case, entries, fastLoss) => {
    const data = build({ weights: entries.map(([days, kg]) => ({ dayKey: daysAgo(days), kg })) });
    expect(data.weighIns.fastLoss).toBe(fastLoss);
  });

  it("tells whether a person weighed in today", () => {
    expect(build({ weights: [{ dayKey: TODAY, kg: 60 }] }).weighIns.today).toBe(true);
    expect(build({ weights: [{ dayKey: daysAgo(1), kg: 60 }] }).weighIns.today).toBe(false);
  });

  it("averages the days with water in the seven days before today, whatever the food diary holds", () => {
    const data = build({
      items: fullDay(daysAgo(1)),
      water: [{ dayKey: daysAgo(1), ml: 1000 }, { dayKey: daysAgo(7), ml: 2001 }, { dayKey: daysAgo(3), ml: 0 },
        { dayKey: daysAgo(8), ml: 9000 }, { dayKey: TODAY, ml: 5000 }],
    });
    expect(fact(data, "water_avg")).toMatchObject({ topic: "water", value: 1500, days: 2, over: false });
    expect(fact(data, "water_target")?.value).toBe(2200);
  });

  it("needs no food diary for water", () => {
    expect(kinds(build({ water: [{ dayKey: daysAgo(2), ml: 1000 }] }))).toEqual(["energy_target", "water_avg", "water_target"]);
  });

  it("says nothing about water that was not logged in seven days", () => {
    const data = build({ items: threeDays(), water: [{ dayKey: daysAgo(8), ml: 2000 }] });
    expect(kinds(data).filter((kind) => kind.startsWith("water"))).toEqual([]);
  });
});

describe("people who only get figures", () => {
  it("compares nothing", () => {
    const data = build({
      items: [...threeDays(12, 30, 3000), item({ dayKey: TODAY })],
      profile: { ...PROFILE, conditions: ["diabetes"] },
      weights: [{ dayKey: daysAgo(10), kg: 70 }, { dayKey: TODAY, kg: 69 }],
      water: [{ dayKey: daysAgo(1), ml: 1000 }],
    });
    expect(kinds(data)).toEqual([
      "salt_avg", "sat_fat_avg", "energy_avg", "energy_today", "weight_change", "water_avg",
    ]);
    expect(data.facts.every((found) => found.over === false)).toBe(true);
  });
});

describe("facts", () => {
  it("numbers them from F1", () => {
    const data = build({ items: threeDays(9) });
    expect(data.facts.map((found) => found.id)).toEqual(data.facts.map((_, index) => `F${index + 1}`));
  });

  it("copes with an empty diary and profile", () => {
    const data = build({
      profile: { age: null, sex: null, heightCm: null, weightKg: null, conditions: [], allergies: [] },
      targetCalories: null, waterTargetMl: 0,
    });
    expect(data).toMatchObject({ ageGroup: null, fullDays: 0, facts: [], foods: [] });
  });

  it.each([
    [17, null], [18, "18-29"], [29, "18-29"], [30, "30-49"], [50, "50-64"], [65, "65-74"], [75, "75+"], [null, null],
  ])("puts age %s in group %s", (age, group) => {
    expect(build({ profile: { ...PROFILE, age } }).ageGroup).toBe(group);
  });
});

describe("foods", () => {
  const food = (name: string, over: Partial<LoggedItem> = {}) => item({ name, dayKey: daysAgo(1), ...over });
  const allergic = (items: LoggedItem[], ...allergies: string[]) =>
    foodNames(build({ items, profile: { ...PROFILE, allergies } }));

  it("lists the three saltiest, the three fattiest and the five most logged foods once", () => {
    const data = build({
      items: [
        ...[1, 2, 3, 4].map((n) => food(`salt ${n}`, { sodiumMg: n * 100 })),
        ...[1, 2, 3, 4].map((n) => food(`fat ${n}`, { saturatedFatG: n })),
        food("both", { sodiumMg: 9000, saturatedFatG: 90 }),
        ...[2, 3, 4, 5, 6, 7].flatMap((n) => Array.from({ length: n }, () => food(`often ${n}`, { dayKey: daysAgo(12) }))),
      ],
    });
    expect(foodNames(data)).toEqual([
      "both", "salt 4", "salt 3", "fat 4", "fat 3", "often 7", "often 6", "often 5", "often 4", "often 3",
    ]);
    expect(data.foods.map((found) => found.id)).toEqual(data.foods.map((_, index) => `M${index + 1}`));
  });

  it("ranks by what each food added to the averaged days", () => {
    const data = build({
      items: [
        food("Mì", { sodiumMg: 900, foodId: 1 }),
        food("Canh", { sodiumMg: 500, foodId: 2 }), food("Canh", { sodiumMg: 500, foodId: 2 }),
        food("Lẩu", { sodiumMg: 9000, foodId: 3, dayKey: daysAgo(9) }),
      ],
    });
    expect(foodNames(data).slice(0, 2)).toEqual(["Canh", "Mì"]);
  });

  it("never ranks water or tea by salt or fat", () => {
    const often = [1, 2, 3, 4, 5].flatMap((n) => [food(`Món ${n}`), food(`Món ${n}`)]);
    expect(foodNames(build({ items: [food("Nước", { calories: 0 }), ...often] }))).not.toContain("Nước");
  });

  it("gives the least amount of one diary entry, and null when it is not known", () => {
    const [found] = build({
      items: [
        food("Mì", { foodId: 1, calories: 402, sodiumMg: 1080 }),
        food("Mì", { foodId: 1, calories: 200, sodiumMg: 2000 }),
        food("Mì", { foodId: 1, calories: 300, sodiumMg: 0, dayKey: TODAY }),
      ],
    }).foods;
    expect(found).toMatchObject({ calories: 301, saltG: 3.9, saturatedFatG: null, times: 2 });
  });

  it("looks back fourteen days before today", () => {
    const items = [food("a", { dayKey: TODAY }), food("b", { dayKey: daysAgo(14) }), food("c", { dayKey: daysAgo(15) })];
    expect(foodNames(build({ items }))).toEqual(["b"]);
  });

  it("does not change with what is logged today", () => {
    const before = [food("Mì", { foodId: 1 }), food("Mì", { foodId: 1 }), food("Cơm"), food("Cơm")];
    // Twice more of one, a new one, and one that ties the other two together.
    const today = [food("Cơm"), food("Cơm"), food("Phở"), food("Cơm", { foodId: 1, calories: 5 })]
      .map((entry) => ({ ...entry, dayKey: TODAY }));
    const [morning, evening] = [build({ items: before }), build({ items: [...today, ...before] })];
    expect(evening.foods).toEqual(morning.foods);
    expect(evening.safeNames).toEqual(morning.safeNames);
    expect(morning.foods).toHaveLength(2);
  });

  it("takes each language's name from the label, else the logged name", () => {
    const [found] = build({
      items: [food("Mì (麺)", { foodId: 1, label: label({ nameJa: "麺", nameVi: " " }), labelScannedAt: BEFORE })],
    }).foods;
    expect(found.name).toEqual({ vi: "Mì (麺)", ja: "麺", en: "Mì (麺)" });
  });

  it("cleans names and cuts them at 60 characters", () => {
    expect(foodNames(build({ items: [food(" Bún\n\tbò\u0000 \u202eHuế ")] }))).toEqual(["Bún bò Huế"]);
    expect(foodNames(build({ items: [food("𠮷".repeat(61))] }))).toEqual(["𠮷".repeat(60)]);
  });

  it("knows every name logged in the fourteen days, also of foods it does not list", () => {
    const foods = Array.from({ length: 20 }, (_, index) => food(`Món ${index}`));
    const data = build({ items: [
      food("Mì (麺)", { foodId: 1, label: label({ nameJa: "麺" }), labelScannedAt: BEFORE }),
      ...foods, food("Hôm nay", { dayKey: TODAY }), food("Cũ", { dayKey: daysAgo(15) }), food(" "),
    ] });
    expect(data.safeNames.vi).toEqual(["Mì (麺)", ...foods.map(({ name }) => name)]);
    expect(data.safeNames.ja[0]).toBe("麺");
    expect(foodNames(data).length).toBeLessThan(foods.length);
  });

  it("counts one dish once when it is logged under several ids or none", () => {
    const { foods } = build({
      items: [
        food("Mì", { foodId: 9, sodiumMg: 1500 }), food("Phở", { foodId: 1, sodiumMg: 1200 }),
        food(" phở ", { foodId: 2, sodiumMg: 1200 }), food("PHỞ", { savedMeal: true }),
        // Shares an id with one name and its name with another, which joins all three.
        food("Bún", { foodId: 3 }), food("Bún bò", { foodId: 4 }), food("Bún", { foodId: 4 }),
      ],
    });
    expect(foods.map(({ name, times, topFor }) => [name.vi, times, topFor])).toEqual([
      ["Phở", 3, ["salt", "energy"]], ["Mì", 1, []], ["Bún", 3, []],
    ]);
  });

  it("leaves out entries without a name", () => {
    expect(build({ items: [food(" ")] }).foods).toEqual([]);
  });

  describe("topFor", () => {
    const tops = (items: LoggedItem[], profile = PROFILE) =>
      Object.fromEntries(build({ items, profile }).foods.map((found) => [found.name.vi, found.topFor]));

    it("marks the food that added most in total, not the one with most per entry", () => {
      expect(tops([
        food("Mì", { sodiumMg: 900, calories: 400 }),
        food("Canh", { sodiumMg: 500, calories: 100 }), food("Canh", { sodiumMg: 500, calories: 100 }),
        food("Thịt", { saturatedFatG: 9, calories: 300 }),
        food("Cơm", { calories: 100 }),
      ])).toEqual({ Mì: ["energy"], Canh: ["salt"], Thịt: ["saturated_fat"], Cơm: [] });
    });

    it("lets one food lead in everything", () => {
      expect(tops([food("Mì", { sodiumMg: 900, saturatedFatG: 9, calories: 900 }), food("Cơm")]))
        .toEqual({ Mì: ["salt", "saturated_fat", "energy"], Cơm: [] });
    });

    it("only looks at the averaged days", () => {
      const other = { sodiumMg: 9000, saturatedFatG: 90, calories: 900 };
      const found = tops([
        food("Hôm nay", { ...other, dayKey: TODAY }), food("Mì", { sodiumMg: 900 }), food("Cơm", { calories: 600 }),
        food("Ngày thiếu", { ...other, dayKey: daysAgo(3) }),
      ]);
      expect(found).toEqual({ Mì: ["salt"], Cơm: ["energy"], "Ngày thiếu": [] });
    });

    it("gives a tie to the food logged more recently", () => {
      const tied = { sodiumMg: 900, saturatedFatG: 9 };
      expect(tops([food("Mới", tied), food("Cũ", tied)]))
        .toEqual({ Mới: ["salt", "saturated_fat", "energy"], Cũ: [] });
    });

    it("marks nothing without an average", () => {
      expect(tops([food("Mì", { sodiumMg: 900 })])).toEqual({ Mì: [] });
      // 1 mg of sodium a day shows as 0 g, so there is no salt figure to explain.
      expect(tops([food("Mì", { sodiumMg: 1 }), food("Cơm", { calories: 600 })])).toEqual({ Mì: [], Cơm: ["energy"] });
    });

    it("marks no other food when the real top one may not be named", () => {
      const profile = { ...PROFILE, allergies: ["Shellfish"] };
      const clean = label({ ingredientsComplete: true, ingredientsConfirmed: true });
      const safe = food("Cơm nắm", { foodId: 1, sodiumMg: 500, calories: 700, label: clean, labelScannedAt: BEFORE });
      const unlabelled = food("Lẩu", { sodiumMg: 2000, calories: 400 });
      expect(tops([safe, unlabelled], profile)).toEqual({ "Cơm nắm": ["energy"] });
      expect(tops([safe, { ...unlabelled, savedMeal: true }], profile)).toEqual({ "Cơm nắm": ["energy"] });
      expect(tops([safe, food(" ", { sodiumMg: 2000, calories: 400 })])).toEqual({ "Cơm nắm": ["energy"] });
    });
  });

  describe("with an allergy", () => {
    const read = { ingredientsComplete: true, ingredientsConfirmed: true };
    let nextId = 1;
    const labelled = (name: string, over: LabelInput = {}, entry: Partial<LoggedItem> = {}) =>
      food(name, { foodId: nextId++, label: label({ ...read, ...over }), labelScannedAt: BEFORE, ...entry });

    it("keeps the names of the safe foods, also of those that others push out of the list", () => {
      const often = Array.from({ length: 6 }, (_, n) => [0, 0].map(() => labelled(`Món ${n}`, {}, { foodId: 500 + n, dayKey: daysAgo(10) }))).flat();
      const items = [...often, labelled("Rau"), food("Phở")];
      const { foods, safeNames } = build({ profile: { ...PROFILE, allergies: ["Shellfish"] }, items });
      expect(foods.map(({ name }) => name.vi)).not.toContain("Rau");
      expect(safeNames.vi).toEqual(["Món 0", "Món 1", "Món 2", "Món 3", "Món 4", "Món 5", "Rau"]);
    });

    it("names a food only when its label is clean", () => {
      const items = [
        labelled("Cơm nắm"),
        labelled("A", { allergens: [hit("shrimp", "contains")] }),
        labelled("B", { allergens: [hit("crab", "may_contain")] }),
        labelled("C", { allergens: [hit("egg", "contains")] }),
        food("cơm trắng"),
        food("Phần ăn trưa", { savedMeal: true }),
      ];
      expect(allergic(items, "Shellfish")).toEqual(["Cơm nắm", "C"]);
      expect(allergic(items, "Shellfish", "Eggs")).toEqual(["Cơm nắm"]);
      expect(allergic(items)).toHaveLength(5);
      expect(allergic([food("cơm trắng")])).toEqual(["cơm trắng"]);
    });

    it("needs the whole ingredient list to have been read and confirmed", () => {
      const items = [labelled("A", { ingredientsComplete: false }), labelled("B", { ingredientsConfirmed: false })];
      expect(allergic(items, "Shellfish")).toEqual([]);
    });

    it("checks every name in full, even of a food with a clean label", () => {
      const items = [
        labelled("A", { nameJa: "ラーメン" }), labelled("B", { nameEn: "bread" }), labelled("ラーメン"),
        labelled(`${"x".repeat(70)} ラーメン`), labelled("Rau"),
      ];
      expect(allergic(items, "Wheat or gluten")).toEqual(["Rau"]);
    });

    it("leaves out a food when any of its logged names hits", () => {
      const items = [labelled("Món", {}, { foodId: 900 }), labelled("ラーメン", {}, { foodId: 900 }), labelled("Rau")];
      expect(allergic(items, "Wheat or gluten")).toEqual(["Rau"]);
    });

    it("leaves out a dish when one entry of it may not be named", () => {
      const items = [labelled("Cơm nắm"), food("cơm nắm"), labelled("Rau")];
      expect(allergic(items, "Shellfish")).toEqual(["Rau"]);
    });

    it("still names it when it is logged today without a label", () => {
      const items = [food("cơm nắm", { dayKey: TODAY }), labelled("Cơm nắm")];
      expect(allergic(items, "Shellfish")).toEqual(["Cơm nắm"]);
    });

    it.each<[string, () => LoggedItem]>([
      ["its label of today shows the allergen", () => labelled("cơm nắm", { allergens: [hit("shrimp", "contains")] }, { dayKey: TODAY })],
      ["its label of today may show it", () => labelled("Khác", { allergens: [hit("shrimp", "may_contain")] }, { foodId: 700, dayKey: TODAY })],
      ["its name of today says the allergen", () => food("Tôm", { foodId: 700, dayKey: TODAY })],
    ])("does not name it when %s", (_case, today) => {
      const items = [today(), labelled("Cơm nắm", {}, { foodId: 700 }), labelled("Rau")];
      const { foods, safeNames } = build({ profile: { ...PROFILE, allergies: ["Shellfish"] }, items });
      expect(foods.map(({ name }) => name.vi)).toEqual(["Rau"]);
      expect(safeNames.vi).toEqual(["Rau"]);
    });

    it("names no food for an allergy the app does not know", () => {
      expect(allergic([labelled("Rau")], "strawberry")).toEqual([]);
      expect(allergic([labelled("Rau")], "Shellfish", "strawberry")).toEqual([]);
    });

    it("ignores a blank allergy", () => {
      expect(allergic([food("Rau")], " ")).toEqual(["Rau"]);
      expect(allergic([labelled("Rau")], "Shellfish", "")).toEqual(["Rau"]);
    });

    it("fills the lists with the next safe foods", () => {
      const items = [
        food("Phở", { sodiumMg: 9000 }), ...[4, 3, 2].map((n) => labelled(`Món ${n}`, {}, { sodiumMg: n * 100 })),
      ];
      expect(allergic(items, "Shellfish")).toEqual(["Món 4", "Món 3", "Món 2"]);
    });
  });
});

describe("keys", () => {
  const key = (over: Partial<AdviceProfile>) => build({ profile: { ...PROFILE, ...over } }).profileKey;

  it("changes the profile key with allergies, conditions, adulthood and underweight", () => {
    const keys = [
      key({}), key({ allergies: ["Fish"] }), key({ conditions: ["hypertension"] }), key({ age: 17 }), key({ weightKg: 50 }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("changes at 18 even for people who get figures only", () => {
    expect(key({ age: 17, conditions: ["diabetes"] })).not.toBe(key({ age: 18, conditions: ["diabetes"] }));
  });

  it("keeps the profile key when nothing that matters changed", () => {
    expect(key({ allergies: ["Fish", "Eggs"] })).toBe(key({ allergies: ["Eggs", "Fish"] }));
    expect(key({ conditions: ["hypertension", "heart_disease"] })).toBe(key({ conditions: ["heart_disease", "hypertension"] }));
    expect(key({ weightKg: 66 })).toBe(key({}));
  });

  it("changes the profile key with the person's own limits", () => {
    const limits = (grams: number, source: "custom" | "japan_2025") =>
      build({ limits: { salt: { grams, source }, saturatedFat: null } }).profileKey;
    const keys = [
      limits(5, "custom"), limits(6, "custom"), limits(5, "japan_2025"),
      build({ limits: { salt: null, saturatedFat: { grams: 5, source: "custom" } } }).profileKey, build().profileKey,
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keeps the profile key when the calorie target moves, as the figures of stored advice are compared themselves", () => {
    // The stored saturated fat limit is a share of the target, so it moves too.
    const after = (targetCalories: number, grams: number, source: "japan_2025" | "condition_rule" | "custom") =>
      build({ targetCalories, limits: { salt: null, saturatedFat: { grams, source } } }).profileKey;
    expect(after(2156, 16.8, "japan_2025")).toBe(after(2180, 17, "japan_2025"));
    expect(after(2156, 14.4, "condition_rule")).toBe(after(2180, 14.5, "condition_rule"));
    expect(after(2156, 16.8, "japan_2025")).toBe(after(2400, 18.7, "japan_2025"));
    expect(after(2156, 14, "custom")).not.toBe(after(2156, 15, "custom"));
  });

  it("keeps the profile key when weight, water or the diary changes", () => {
    const changed = build({
      items: threeDays(), weights: [{ dayKey: TODAY, kg: 60 }], water: [{ dayKey: daysAgo(1), ml: 900 }], diaryKey: "new",
    });
    expect(changed.profileKey).toBe(build().profileKey);
  });

  it("shows no allergy in the profile key", () => {
    expect(key({ allergies: ["Fish"] })).toMatch(/^[0-9a-f]{64}$/);
  });

  it("passes the diary key on", () => {
    expect(build({ diaryKey: "abc" }).diaryKey).toBe("abc");
  });

  it("tells apart lists that would join to the same text", () => {
    expect(fingerprint(["a", "b"])).not.toBe(fingerprint(["a,b"]));
  });
});
