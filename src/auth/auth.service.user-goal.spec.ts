import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { AuthService } from "./auth.service";

function build(stored: { conditions?: string[]; thresholds?: object[] } = {}) {
  const user = {
    id: 7, delFlag: false, isProfileComplete: true, displayName: "Lan",
    age: 31, sex: "female", height: 165, weight: 65, fitnessLevel: "moderate",
  };
  let goal: Partial<UserGoalEntity> = { id: 1, goalType: "maintenance", targetCalories: 1900 };
  const manager = {
    findOne: jest.fn(async (entity: unknown) => (entity === UserGoalEntity ? goal : user)),
    find: jest.fn(async () => []),
    update: jest.fn(),
    create: jest.fn((_entity: unknown, values: object) => ({ ...values })),
    save: jest.fn(async (row: Partial<UserGoalEntity>) => { goal = row; }),
  };
  const goalRepo = {
    manager: { transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(manager)) },
    findOne: jest.fn(async () => goal),
  };
  const healthRepo = { find: jest.fn(async () => (stored.conditions ?? []).map((conditionName) => ({ conditionName }))) };
  const thresholdRepo = { find: jest.fn(async () => stored.thresholds ?? []) };
  const builder = { build: jest.fn(async () => ({ thresholds: [] })) };
  const persistence = { replaceUserThresholds: jest.fn() };
  const unused = {} as never;
  const service = new AuthService(
    { get: jest.fn() } as never, unused, new NutritionCalculatorService(), builder as never, persistence as never,
    { findOne: jest.fn(async () => user) } as never, unused, unused, goalRepo as never,
    healthRepo as never, thresholdRepo as never, { historyDescending: jest.fn(async () => []) } as never, unused,
  );
  return { service, user, manager, setGoal: (row: Partial<UserGoalEntity>) => { goal = row; } };
}

describe("AuthService calorie goal", () => {
  it("marks a typed calorie target as custom", async () => {
    const { service } = build();
    const result = await service.patchUserGoal(7, { goalType: "maintenance", targetCalories: 1800 });
    expect(result.nutritionTargets).toMatchObject({ targetCalories: 1800, customCalories: true });
  });

  it("goes back to the computed target when none is sent", async () => {
    const { service } = build();
    await service.patchUserGoal(7, { goalType: "maintenance", targetCalories: 1800 });
    const result = await service.patchUserGoal(7, { goalType: "maintenance" });
    expect(result.nutritionTargets?.customCalories).toBe(false);
    expect(result.nutritionTargets?.targetCalories).not.toBe(1800);
  });

  it("reports a goal row without the flag as not custom", async () => {
    const { service, setGoal } = build();
    setGoal({ goalType: "maintenance", targetCalories: 1900 });
    const result = await service.me(7);
    expect(result.nutritionTargets?.customCalories).toBe(false);
  });

  const refused = (errorKey: string) => ({ status: 400, response: { errorKey: `users.errors.${errorKey}` } });

  it("refuses a weight-loss goal and own calories under 18, and saves nothing", async () => {
    const { service, user, manager } = build();
    user.age = 17;
    await expect(service.patchUserGoal(7, { goalType: "weight_loss" })).rejects.toMatchObject(refused("weightLossUnder18"));
    await expect(service.patchUserGoal(7, { goalType: "maintenance", targetCalories: 1800 }))
      .rejects.toMatchObject(refused("customCaloriesUnder18"));
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("refuses a weight-loss goal to an underweight adult, who may still type calories", async () => {
    const { service, user } = build();
    user.weight = 48;
    await expect(service.patchUserGoal(7, { goalType: "weight_loss" })).rejects.toMatchObject(refused("weightLossUnderweight"));
    const result = await service.patchUserGoal(7, { goalType: "maintenance", targetCalories: 1800 });
    expect(result.nutritionTargets).toMatchObject({ targetCalories: 1800, customCalories: true });
  });

  it("takes a stored weight-loss goal again and calculates it as maintain", async () => {
    const { service, user, setGoal } = build();
    user.weight = 48;
    setGoal({ goalType: "Weight Loss", targetCalories: 1300 });
    const { goalType, nutritionTargets } = await service.patchUserGoal(7, { goalType: "weight_loss" });
    expect(goalType).toBe("weight_loss");
    expect(nutritionTargets!.targetCalories).toBe(nutritionTargets!.tdee);
  });

  it("sends no protein goal and no general minimums with kidney disease", async () => {
    const { service } = build({
      conditions: ["kidney_disease"],
      thresholds: [
        { nutrient: "protein", minAmount: 80, maxAmount: 120, unit: "g", origin: "system" },
        { nutrient: "carbs", minAmount: 200, maxAmount: 300, unit: "g", origin: "system" },
        { nutrient: "fat", minAmount: 50, maxAmount: 70, unit: "g", origin: "system" },
        { nutrient: "potassium", minAmount: 2600, maxAmount: null, unit: "mg", origin: "system" },
      ],
    });
    const { nutritionTargets, nutritionalThresholds } = await service.me(7);
    expect(nutritionTargets).toMatchObject({ proteinG: null, proteinPercent: null, carbsG: 250, fatG: 60 });
    expect(nutritionalThresholds!.map(({ nutrient, minAmount, maxAmount }) => [nutrient, minAmount, maxAmount]))
      .toEqual([["protein", null, 120], ["carbs", 200, 300], ["fat", 50, 70]]);
  });
});
