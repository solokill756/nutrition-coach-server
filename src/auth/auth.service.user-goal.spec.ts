import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { AuthService } from "./auth.service";

function build() {
  const user = {
    id: 7, delFlag: false, isProfileComplete: true, displayName: "Lan",
    age: 31, sex: "female", height: 165, weight: 65, fitnessLevel: "moderate",
  };
  let goal: Partial<UserGoalEntity> = { id: 1, goalType: "maintenance", targetCalories: 1900 };
  const manager = {
    findOne: jest.fn(async () => user),
    find: jest.fn(async () => []),
    update: jest.fn(),
    create: jest.fn((_entity: unknown, values: object) => ({ ...values })),
    save: jest.fn(async (row: Partial<UserGoalEntity>) => { goal = row; }),
  };
  const goalRepo = {
    manager: { transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(manager)) },
    findOne: jest.fn(async () => goal),
  };
  const emptyRepo = { find: jest.fn(async () => []) };
  const builder = { build: jest.fn(async () => ({ thresholds: [] })) };
  const persistence = { replaceUserThresholds: jest.fn() };
  const unused = {} as never;
  const service = new AuthService(
    { get: jest.fn() } as never, unused, new NutritionCalculatorService(), builder as never, persistence as never,
    { findOne: jest.fn(async () => user) } as never, unused, unused, goalRepo as never,
    emptyRepo as never, emptyRepo as never, { historyDescending: jest.fn(async () => []) } as never, unused,
  );
  return { service, setGoal: (row: Partial<UserGoalEntity>) => { goal = row; } };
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
});
