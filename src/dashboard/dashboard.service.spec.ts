import { AdviceProfileService } from "../advice/advice-profile.service";
import { DashboardService } from "./dashboard.service";
import { DashboardAlertService } from "./dashboard-alert.service";
import { DashboardAiService } from "./dashboard-ai.service";

function createQueryBuilderMock() {
  const qb = {
    select: jest.fn(() => qb),
    addSelect: jest.fn(() => qb),
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    getRawOne: jest.fn().mockResolvedValue({ sumCal: "0", sumMin: "0", cnt: "0" }),
  };
  return qb;
}

function createService() {
  // What the advice gate reads; a test changes these to change who is asking.
  const person = {
    age: 34 as number | null, height: 165 as number | null, weight: 60 as number | null,
    caloriesEaten: 1600, sodiumEatenMg: 2500,
    conditions: [] as string[], allergies: [] as string[],
  };
  const userRepo = {
    findOne: jest.fn(async () => ({
      id: 1,
      displayName: "Alex",
      avatarUrl: null,
      age: person.age,
      sex: "female",
      weight: person.weight,
      height: person.height,
      goalWeight: 58,
      fitnessLevel: "beginner",
      allergies: person.allergies,
    })),
  };
  const goalRepo = {
    findOne: jest.fn().mockResolvedValue({ targetCalories: 2000 }),
  };
  const conditionRepo = {
    find: jest.fn(async () => person.conditions.map((conditionName) => ({ conditionName, isActive: true }))),
  };
  const exerciseQueryBuilder = createQueryBuilderMock();
  const exerciseLogRepo = {
    createQueryBuilder: jest.fn(() => exerciseQueryBuilder),
  };
  const waterRepo = {
    findOne: jest.fn().mockResolvedValue({ amountMl: 400 }),
  };
  const logFoodRepo = {
    count: jest.fn().mockResolvedValue(1),
  };
  const thresholdRepo = {
    find: jest.fn().mockResolvedValue([
      { nutrient: "sodium", maxAmount: 1500, minAmount: 500, unit: "mg", isActive: true },
    ]),
  };
  const diaryService = {
    getDay: jest.fn(async () => ({
      totalCalories: person.caloriesEaten,
      totalProtein: 80,
      totalCarbs: 180,
      totalFat: 55,
      totalSodiumMg: person.sodiumEatenMg,
    })),
  };
  const nutritionCalculator = {
    macroBreakdownFromThresholds: jest.fn().mockReturnValue(null),
    macroBreakdownFromTargetCalories: jest.fn().mockReturnValue({
      proteinG: 100,
      carbsG: 250,
      fatG: 67,
    }),
  };
  const weightService = {
    hasEntryOnDate: jest.fn().mockResolvedValue(false),
    historyDescending: jest.fn().mockResolvedValue([]),
  };
  const hydrationTargetService = {
    calculateForProfile: jest.fn().mockReturnValue(2200),
  };
  const service = new DashboardService(
    userRepo as never,
    goalRepo as never,
    conditionRepo as never,
    exerciseLogRepo as never,
    waterRepo as never,
    logFoodRepo as never,
    thresholdRepo as never,
    diaryService as never,
    nutritionCalculator as never,
    weightService as never,
    hydrationTargetService as never,
    new DashboardAlertService(),
    new DashboardAiService(),
    new AdviceProfileService(userRepo as never, conditionRepo as never, weightService as never),
  );

  return { service, person, diaryService, hydrationTargetService, thresholdRepo };
}

describe("DashboardService suggestion", () => {
  const PREPARED = {
    title: "Dinner suggestion",
    message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
  };
  const NEUTRAL = { title: "Daily summary", message: "Ask your doctor or dietitian which targets suit you." };
  type Person = ReturnType<typeof createService>["person"];

  const setup = (changes: Partial<Person> = {}) => {
    const created = createService();
    Object.assign(created.person, changes);
    return created;
  };

  it("adds healthNutrients and keeps macros and micronutrients", async () => {
    const { service } = setup();
    const result = await service.getTodayDashboard(1, "2026-05-22");
    expect(result.healthNutrients.sodium).toEqual({ current: 2500, min: null, max: 1500, unit: "mg" });
    expect(result.macros.protein).toBeDefined();
    expect(result.micronutrients).toBeDefined();
  });

  it("says which totals of the day miss a figure, like the diary", async () => {
    const { service, diaryService } = setup();
    diaryService.getDay.mockResolvedValue({ totalCalories: 100, incompleteNutrients: ["totalSugarsG"] } as never);
    await expect(service.getTodayDashboard(1, "2026-05-22")).resolves.toMatchObject({ incompleteNutrients: ["totalSugarsG"] });
  });

  // The prepared sentences would say "lighter next meal" or "on track" to people who must not eat less.
  it.each<[string, Partial<Person>, object]>([
    ["is a healthy adult with too much sodium", {}, PREPARED],
    ["declared hypertension", { conditions: ["hypertension"] }, PREPARED],
    ["declared hypertension and is over the calorie target", { conditions: ["hypertension"], caloriesEaten: 2500 }, PREPARED],
    ["has an allergy the app cannot check", { allergies: ["dâu tây"] }, PREPARED],
    ["has an allergy the app knows", { allergies: ["Shellfish"] }, PREPARED],
    ["declared kidney disease", { conditions: ["kidney_disease"] }, NEUTRAL],
    ["is 17", { age: 17 }, NEUTRAL],
    ["gave no age", { age: null }, NEUTRAL],
    ["is underweight and over the target", { weight: 45, caloriesEaten: 2500 }, NEUTRAL],
    ["is underweight and under the target", { weight: 45 }, NEUTRAL],
    ["gave no height and is over the target", { height: null, caloriesEaten: 2500 }, NEUTRAL],
    ["gave no weight and is over the target", { weight: null, caloriesEaten: 2500 }, NEUTRAL],
    ["is underweight, over the target and declared hypertension",
      { weight: 45, caloriesEaten: 2500, conditions: ["hypertension"] }, NEUTRAL],
    ["has heart disease and is over the calorie target",
      { conditions: ["heart_disease"], caloriesEaten: 2500, sodiumEatenMg: 500 }, NEUTRAL],
    ["has heart disease and is low on water", { conditions: ["heart_disease"], sodiumEatenMg: 500 }, NEUTRAL],
    ["is of normal weight and over the target", { caloriesEaten: 2500 },
      { title: "Calorie budget", message: "You exceeded your calorie target. Consider a lighter next meal." }],
  ])("gives the same prepared text on both endpoints to someone who %s", async (_case, changes, expected) => {
    const { service } = setup(changes);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(expected);
    expect((await service.getTodayDashboard(1, "2026-05-22")).aiSuggestion).toEqual(expected);
  });

  it("shows no protein target and no general minimums with kidney disease, and asks for water without a target", async () => {
    const { service, hydrationTargetService, thresholdRepo } = setup({ conditions: ["kidney_disease"] });
    thresholdRepo.find.mockResolvedValue([
      { nutrient: "potassium", minAmount: 2600, maxAmount: null, unit: "mg", origin: "system" },
      { nutrient: "phosphorus", minAmount: 800, maxAmount: 3000, unit: "mg", origin: "system" },
    ]);
    const { macros, healthNutrients } = await service.getTodayDashboard(1, "2026-05-22");
    expect(macros).toMatchObject({ protein: { current: 80, target: null }, carbs: { target: 250 } });
    expect(healthNutrients.potassium?.min ?? null).toBeNull();
    expect(healthNutrients.phosphorus).toMatchObject({ min: null, max: 3000 });
    expect(hydrationTargetService.calculateForProfile)
      .toHaveBeenCalledWith(expect.objectContaining({ conditions: ["kidney_disease"] }));
  });
});
