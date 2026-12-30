import { ConditionNutrientUnitService } from "../nutrition/condition-nutrient-unit.service";
import { UNNAMED_ENTRY } from "../nutrition/log-food.service";
import { AdviceFactsService } from "./advice-facts.service";
import type { AdviceProfile } from "./types";

const PROFILE: AdviceProfile = {
  age: 30, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [],
};
const TODAY = "2026-12-27";
const JAPAN = 540;

// As pg returns them: bigint and numeric are strings.
const row = (over: object = {}) => ({
  id: "1", foodId: null, foodName: "Phở", mealId: null, calories: "600.00", sodiumMg: "1000.00", saturatedFatG: null,
  loggedAt: new Date("2026-12-26T03:00:00Z"), createdAt: new Date("2026-12-26T03:00:00Z"),
  updatedAt: new Date("2026-12-26T03:00:00Z"), ...over,
});

type Setup = {
  rows?: object[]; labels?: object[]; goal?: object | null; thresholds?: object[]; weights?: [string, number][];
  water?: { date: string; amountMl: number }[]; profile?: AdviceProfile; exercise?: object[];
};

function setup({ rows = [], labels = [], goal = null, thresholds = [], weights = [], water = [], profile = PROFILE, exercise = [] }: Setup) {
  const logRepo = { find: jest.fn().mockResolvedValue(rows) };
  const labelRepo = { find: jest.fn().mockResolvedValue(labels) };
  const goalRepo = { findOne: jest.fn().mockResolvedValue(goal) };
  const thresholdRepo = { find: jest.fn().mockResolvedValue(thresholds) };
  const exerciseRepo = { find: jest.fn().mockResolvedValue(exercise) };
  const weightService = { latestByDay: jest.fn().mockResolvedValue(new Map(weights)) };
  const waterLogService = { history: jest.fn().mockResolvedValue(water) };
  const service = new AdviceFactsService(
    logRepo as never, labelRepo as never, goalRepo as never, thresholdRepo as never,
    exerciseRepo as never, new ConditionNutrientUnitService(), { load: jest.fn().mockResolvedValue(profile) } as never, weightService as never, waterLogService as never,
    { getTargetMlForUser: jest.fn().mockResolvedValue(2000) } as never,
  );
  return {
    load: () => service.load(7, TODAY, JAPAN), loadInput: () => service.loadInput(7, TODAY, JAPAN),
    logRepo, labelRepo, weightService, waterLogService, thresholdRepo, exerciseRepo,
  };
}

const value = async (input: Setup, kind: string) =>
  (await setup(input).load()).facts.find((fact) => fact.kind === kind)?.value;

describe("AdviceFactsService", () => {
  it("puts an entry on the person's own calendar day", async () => {
    // 15:30 UTC is 00:30 of the next day in Japan.
    const late = row({ loggedAt: new Date("2026-12-26T15:30:00Z") });
    await expect(value({ rows: [late] }, "energy_today")).resolves.toBe(600);
  });

  it("reads only this person's entries that were not deleted, for fourteen local days", async () => {
    const { load, logRepo, weightService, waterLogService, thresholdRepo } = setup({});
    await load();
    const { where } = logRepo.find.mock.calls[0][0];
    expect(where).toMatchObject({ userId: 7, delFlag: false });
    expect(where.loggedAt.value).toEqual([new Date("2026-12-12T15:00:00.000Z"), new Date("2026-12-27T14:59:59.999Z")]);
    expect(weightService.latestByDay).toHaveBeenCalledWith(7, "2026-11-30", TODAY);
    expect(waterLogService.history).toHaveBeenCalledWith(7, "2026-12-20", TODAY);
    expect(thresholdRepo.find.mock.calls[0][0].where).toMatchObject({ userId: 7, isActive: true });
  });

  it("adds text numbers from the database as numbers", async () => {
    const data = await setup({
      rows: [row(), row({ id: "2", calories: "400.50", sodiumMg: null })], goal: { targetCalories: 2000 },
    }).load();
    expect(data.fullDays).toBe(1);
    expect(data.facts).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "salt_avg", value: 2.5 }), expect.objectContaining({ kind: "energy_avg", value: 1000 }),
    ]));
  });

  it("joins labels although pg returns ids as text", async () => {
    const label = { nameVi: "Mì ly", nameJa: "カップ麺", nameEn: "", nutrients: { saltG: 0, saturatedFatG: null }, allergens: [] };
    const { load, labelRepo } = setup({
      rows: [row({ foodId: "12", sodiumMg: "0" }), row({ id: "2", foodId: "12", sodiumMg: "0" })],
      labels: [{ foodId: "12", label, scannedAt: new Date("2026-12-01T00:00:00Z") }],
    });
    const { foods } = await load();
    expect(labelRepo.find.mock.calls[0][0].where.foodId.value).toEqual([12]);
    expect(foods).toEqual([
      expect.objectContaining({ name: { vi: "Mì ly", ja: "カップ麺", en: "Phở" }, saltG: 0, saturatedFatG: null, times: 2 }),
    ]);
  });

  it("asks for no labels when no food has an id", async () => {
    const { load, labelRepo } = setup({ rows: [row()] });
    await load();
    expect(labelRepo.find).not.toHaveBeenCalled();
  });

  it("treats a logged meal as several foods", async () => {
    const rows = [row({ mealId: "3" }), row({ id: "2", mealId: "3" })];
    expect((await setup({ rows }).load()).coverage.salt).toBe(0);
  });

  it("counts an unknown saturated fat as not known, so that the amount reads as a minimum", async () => {
    const rows = [row({ saturatedFatG: "8.00" }), row({ id: "2", saturatedFatG: null }), row({ id: "3", saturatedFatG: null })];
    const { coverage, facts } = await setup({ rows }).load();
    expect(coverage.saturatedFat).toBeCloseTo(1 / 3);
    expect(facts).toContainEqual(expect.objectContaining({ kind: "sat_fat_avg", value: 8 }));
  });

  it("does not name a quick entry the person left unnamed", async () => {
    const { foods } = await setup({ rows: [row({ foodName: UNNAMED_ENTRY }), row({ id: "2" })] }).load();
    expect(foods.map((food) => food.name.vi)).toEqual(["Phở"]);
  });

  describe("limits", () => {
    const salty = [row({ sodiumMg: "9000" }), row({ id: "2" })];
    const limit = async (origin: string, maxAmount: number | null, conditions: string[] = []) => {
      const data = await setup({
        rows: salty, thresholds: [{ nutrient: "sodium", maxAmount, origin }], profile: { ...PROFILE, conditions },
      }).load();
      return [data.facts.find((fact) => fact.kind === "salt_limit")?.value, data.limitSource.salt];
    };

    it("reads the salt limit and where it comes from", async () => {
      await expect(limit("user_custom", 1969)).resolves.toEqual([5, "custom"]);
      await expect(limit("admin_rule", 2362)).resolves.toEqual([6, "condition_rule"]);
      await expect(limit("rebalance", 2362)).resolves.toEqual([6, "condition_rule"]);
      await expect(limit("system", 2559)).resolves.toEqual([6.5, "japan_2025"]);
    });

    it("falls back to Japan's limit when the row has no usable maximum", async () => {
      await expect(limit("user_custom", null)).resolves.toEqual([6.5, "japan_2025"]);
      await expect(limit("user_custom", 0)).resolves.toEqual([6.5, "japan_2025"]);
      await expect(limit("user_custom", null, ["hypertension"])).resolves.toEqual([6, "condition_rule"]);
    });

    it("reads saturated fat in grams", async () => {
      const data = await setup({
        rows: [row({ saturatedFatG: "30" }), row({ id: "2" })],
        thresholds: [{ nutrient: "saturatedFat", maxAmount: 11, origin: "admin_rule" }],
      }).load();
      expect(data.facts.find((fact) => fact.kind === "sat_fat_limit")?.value).toBe(11);
      expect(data.limitSource.saturatedFat).toBe("condition_rule");
    });
  });

  it.each([
    ["Sodium", "mg", "saturated_fat", "g"], [" sodium ", " MG ", "Saturated Fat", ""], ["SODIUM", "g", "saturatedFat", "mg"],
  ])("reads limits stored as %p in %p and %p in %p", async (sodium, sodiumUnit, fat, fatUnit) => {
    const data = await setup({
      rows: [row({ sodiumMg: "9000", saturatedFatG: "30" }), row({ id: "2" })],
      thresholds: [
        { nutrient: "fiber", maxAmount: 1, unit: "g", origin: "user_custom" },
        { nutrient: sodium, maxAmount: sodiumUnit === "g" ? 2 : 2000, unit: sodiumUnit, origin: "user_custom" },
        { nutrient: fat, maxAmount: fatUnit === "mg" ? 11000 : 11, unit: fatUnit, origin: "user_custom" },
      ],
    }).load();
    expect(data.facts.find((fact) => fact.kind === "salt_limit")?.value).toBe(5.1);
    expect(data.facts.find((fact) => fact.kind === "sat_fat_limit")?.value).toBe(11);
    expect(data.limitSource).toEqual({ salt: "custom", saturatedFat: "custom" });
  });

  it("falls back to Japan's limit when the stored unit is not one of an amount", async () => {
    const thresholds = [{ nutrient: "sodium", maxAmount: 1000, unit: "kcal", origin: "user_custom" }];
    const data = await setup({ rows: [row({ sodiumMg: "9000" }), row({ id: "2" })], thresholds }).load();
    expect(data.facts.find((fact) => fact.kind === "salt_limit")?.value).toBe(6.5);
  });

  it("takes this person's exercise of the seven days before today off the energy", async () => {
    const rows = [row({ calories: "1200" }), row({ id: "2", calories: "1200" })];
    const isOver = async (exercise: object[]) => {
      const { load, exerciseRepo } = setup({ rows, goal: { targetCalories: 2000 }, exercise });
      const over = (await load()).facts.find((fact) => fact.kind === "energy_avg")?.over;
      const { where } = exerciseRepo.find.mock.calls[0][0];
      expect(where).toMatchObject({ userId: 7, delFlag: false });
      expect(where.startedAt.value).toEqual([new Date("2026-12-19T15:00:00.000Z"), new Date("2026-12-26T14:59:59.999Z")]);
      return over;
    };
    await expect(isOver([])).resolves.toBe(true);
    // 15:30 UTC on the 25th is the 26th in Japan.
    const run = { startedAt: new Date("2026-12-25T15:30:00Z"), caloriesBurned: "400.50" };
    await expect(isOver([run, { ...run, caloriesBurned: null }])).resolves.toBe(false);
  });

  it("passes weights and water on", async () => {
    const input: Setup = {
      rows: [row(), row({ id: "2" })],
      weights: [["2026-12-01", 56], ["2026-12-20", 55]],
      water: [{ date: "2026-12-26", amountMl: 1800 }],
    };
    await expect(value(input, "weight_change")).resolves.toBe(-1);
    await expect(value(input, "water_avg")).resolves.toBe(1800);
    await expect(value(input, "water_target")).resolves.toBe(2000);
  });

  it("changes the diary key when an entry is added, edited or removed", async () => {
    const key = async (rows: object[]) => (await setup({ rows }).load()).diaryKey;
    const keys = await Promise.all([
      key([row()]), key([row(), row({ id: "2" })]), key([]),
      key([row({ updatedAt: new Date("2026-12-26T04:00:00Z") })]), key([row({ calories: "601.00" })]),
    ]);
    expect(new Set(keys).size).toBe(keys.length);
    await expect(key([row()])).resolves.toBe(keys[0]);
  });

  it("changes the diary key when a logged food's label is scanned again", async () => {
    const key = async (scannedAt: string) => {
      const label = { nameVi: "Mì", nameJa: "", nameEn: "", nutrients: { saltG: 1, saturatedFatG: null }, allergens: [] };
      const labels = [{ foodId: "12", label, scannedAt: new Date(scannedAt) }];
      return (await setup({ rows: [row({ foodId: "12" })], labels }).load()).diaryKey;
    };
    expect(await key("2026-12-01T00:00:00Z")).not.toBe(await key("2026-12-27T00:00:00Z"));
  });

  it("gives the entries with their meal and protein for meal suggestions", async () => {
    const thresholds = [{ nutrient: "sodium", maxAmount: 1969, origin: "user_custom" }];
    const { loadInput, logRepo } = setup({
      rows: [row({ meal: 2, proteinG: "19.00", saturatedFatG: null, incompleteNutrients: null })], thresholds,
    });

    const input = await loadInput();

    expect(input.items[0]).toMatchObject({
      id: 1, meal: "lunch", proteinG: 19, hasSaturatedFat: false, incompleteNutrients: [],
    });
    expect(input.thresholds).toEqual(thresholds);
    expect(logRepo.find.mock.calls[0][0].select).toEqual(expect.arrayContaining(["meal", "proteinG", "incompleteNutrients"]));
  });

  it("tells a saturated fat of 0 from an unknown one, and keeps the names of incomplete figures", async () => {
    const { loadInput } = setup({
      rows: [row({ saturatedFatG: "0.00", incompleteNutrients: ["sodiumMg"] }), row({ id: "2", saturatedFatG: null })],
    });

    const { items } = await loadInput();

    expect(items.map(({ saturatedFatG, hasSaturatedFat }) => [saturatedFatG, hasSaturatedFat])).toEqual([[0, true], [0, false]]);
    expect(items[0].incompleteNutrients).toEqual(["sodiumMg"]);
  });

  // As the diary shows them. An entry without a meal would be missing from the day's salt.
  it.each([[1, "breakfast"], [2, "lunch"], [3, "dinner"], [4, "snack"], [0, "breakfast"]])("reads meal %p as %p", async (meal, slot) => {
    const { items } = await setup({ rows: [row({ meal })] }).loadInput();

    expect(items[0].meal).toBe(slot);
  });
});
