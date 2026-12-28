import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { DataSource, EntityManager } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { ConditionNutrientRuleApplierService } from "../nutrition/condition-nutrient-rule-applier.service";
import { DEFAULT_CONDITION_NUTRIENT_RULES } from "../nutrition/condition-nutrient-rule-seed";
import { ConditionNutrientUnitService } from "../nutrition/condition-nutrient-unit.service";
import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { UserThresholdBuilderService } from "../nutrition/user-threshold-builder.service";
import { UserThresholdPersistenceService } from "../nutrition/user-threshold-persistence.service";
import { UpdateUserHealthProfileDto } from "./dto/update-health-profile.dto";
import { UserHealthProfileService } from "./user-health-profile.service";

function setup() {
  const user = {
    id: 1, isProfileComplete: true, age: 31, sex: "female", height: 165, weight: 65,
    fitnessLevel: "moderate", allergies: ["eggs"], mealSplits: null,
    goalWeight: 60 as number | null,
  };
  const goal = { id: 2, goalType: "maintenance", targetCalories: 1900, customCalories: false };
  let conditions: Partial<UserHealthConditionEntity>[] = [
    { id: 3, conditionName: "hypertension", severity: "mild", isActive: true },
  ];
  let thresholds: Partial<UserNutritionalThresholdEntity>[] = [
    {
      nutrient: "fiber", minAmount: 25, maxAmount: null, unit: "g",
      isActive: true, origin: "user_custom", isCustomized: true,
    },
  ];
  const ruleRepo = {
    find: jest.fn(async ({ where }) => DEFAULT_CONDITION_NUTRIENT_RULES
      .filter((r) => where.conditionKey.value.includes(r.conditionKey))
      .map((r, index) => ({ ...r, id: index + 1 }))),
  };
  const thresholdRepo = {
    find: jest.fn(async () => thresholds),
    create: jest.fn((row) => ({ ...row })),
    save: jest.fn(async (rows) => { thresholds = rows; }),
  };
  const manager = {
    getRepository: jest.fn((entity) => entity === UserNutritionalThresholdEntity ? thresholdRepo : ruleRepo),
    findOne: jest.fn(async (entity: unknown) =>
      entity === AppUserEntity ? user : entity === UserGoalEntity ? goal : null),
    find: jest.fn(async (entity: unknown) =>
      entity === UserHealthConditionEntity ? conditions.filter((c) => c.isActive) : thresholds),
    create: jest.fn((_entity: unknown, values: object) => ({ ...values })),
    save: jest.fn(async (entity: unknown, values: Partial<UserHealthConditionEntity>[]) => {
      if (entity === UserHealthConditionEntity) {
        conditions = [...conditions.filter((c) => !values.includes(c)), ...values];
      }
    }),
    update: jest.fn(),
  } as unknown as EntityManager;
  const tx = jest.fn(async (callback) => callback(manager));
  const units = new ConditionNutrientUnitService();
  const calculator = new NutritionCalculatorService();
  const builder = new UserThresholdBuilderService(
    calculator,
    new ConditionNutrientRuleApplierService(units),
    ruleRepo as never,
  );
  const persistence = new UserThresholdPersistenceService(units);
  const service = new UserHealthProfileService({ transaction: tx } as unknown as DataSource, calculator, builder, persistence);
  return { service, user, goal, tx, manager, calculator, thresholds: () => thresholds, conditions: () => conditions };
}

describe("UserHealthProfileService", () => {
  it("adds and removes diabetes while keeping the remaining disease and restoring a custom target", async () => {
    const { service, user, thresholds, conditions } = setup();
    await service.update(1, { conditionTypes: ["hypertension", "diabetes"] });

    expect(thresholds()).toEqual(expect.arrayContaining([
      expect.objectContaining({ nutrient: "fiber", minAmount: 26.6, origin: "admin_rule", previousCustomMinAmount: 25 }),
      expect.objectContaining({ nutrient: "sodium", maxAmount: 2300, origin: "admin_rule" }),
    ]));
    expect(conditions().find((c) => c.conditionName === "hypertension")?.severity).toBe("mild");

    await service.update(1, { conditionTypes: ["hypertension"] });

    expect(thresholds()).toEqual(expect.arrayContaining([
      expect.objectContaining({ nutrient: "fiber", minAmount: 25, origin: "user_custom", sourceConditionKey: null, previousCustomUnit: null }),
      expect.objectContaining({ nutrient: "sodium", maxAmount: 2362, origin: "admin_rule" }),
    ]));
    expect(user.allergies).toEqual(["eggs"]);
    expect(user.isProfileComplete).toBe(true);
  });

  it("rejects invalid meal percentages before any write", async () => {
    const { service, tx } = setup();
    await expect(service.update(1, { mealSplits: { breakfast: 10, lunch: 20, dinner: 30, snack: 0 } }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(tx).not.toHaveBeenCalled();
  });

  it("updates only the provided profile fields and supports resetting meal percentages", async () => {
    const { service, manager, conditions } = setup();
    const mealSplits = { breakfast: 25, lunch: 25, dinner: 50, snack: 0 };
    await service.update(1, { allergies: [], mealSplits });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, {
      allergies: [], mealSplits, updatedAt: expect.any(Date),
    });
    expect(conditions()).toHaveLength(1);
    await service.update(1, { mealSplits: null });
    expect(manager.update).toHaveBeenLastCalledWith(AppUserEntity, 1, {
      mealSplits: null, updatedAt: expect.any(Date),
    });
  });

  it("recomputes a calculated calorie goal when measurements change", async () => {
    const { service, goal, manager, calculator } = setup();
    const input = {
      age: 31, gender: "female", heightCm: 165, currentWeightKg: 65,
      activityLevel: "moderate", goalType: "maintenance",
    };
    goal.targetCalories = calculator.computeNutritionPlan(input).targetCalories;
    const expected = calculator.computeNutritionPlan({ ...input, age: 40, heightCm: 170 }).targetCalories;
    expect(expected).not.toBe(goal.targetCalories);

    await service.update(1, { age: 40, heightCm: 170 });

    expect(manager.update).toHaveBeenCalledWith(UserGoalEntity, goal.id, {
      targetCalories: expected, updatedAt: expect.any(Date),
    });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, {
      age: 40, height: 170, updatedAt: expect.any(Date),
    });
  });

  const profile = {
    age: 31, gender: "female", heightCm: 165, currentWeightKg: 65, goalType: "maintenance",
  };
  const calorieBand = (rows: Partial<UserNutritionalThresholdEntity>[]) =>
    rows.find((row) => row.nutrient === "calories");

  it("recalculates calories and thresholds when the activity level changes", async () => {
    const { service, user, goal, manager, calculator, thresholds } = setup();
    user.fitnessLevel = "sedentary";
    goal.targetCalories = calculator.computeNutritionPlan({ ...profile, activityLevel: "sedentary" }).targetCalories;
    const expected = calculator.computeNutritionPlan({ ...profile, activityLevel: "active" }).targetCalories;

    await service.update(1, { activityLevel: "active" });

    expect(manager.update).toHaveBeenCalledWith(UserGoalEntity, goal.id, {
      targetCalories: expected, updatedAt: expect.any(Date),
    });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, {
      fitnessLevel: "active", updatedAt: expect.any(Date),
    });
    expect(calorieBand(thresholds())?.maxAmount).toBeCloseTo(expected * 1.1);
  });

  it("keeps custom calories and builds thresholds from them", async () => {
    const { service, user, goal, manager, calculator, thresholds } = setup();
    user.fitnessLevel = "sedentary";
    // Typed by the user but equal to the computed target, so only the flag marks it as custom.
    goal.targetCalories = calculator.computeNutritionPlan({ ...profile, activityLevel: "sedentary" }).targetCalories;
    goal.customCalories = true;
    const kept = goal.targetCalories;

    await service.update(1, { activityLevel: "active" });

    expect(manager.update).not.toHaveBeenCalledWith(UserGoalEntity, goal.id, expect.anything());
    expect(calorieBand(thresholds())?.maxAmount).toBeCloseTo(kept * 1.1);
  });

  it("keeps custom calories when a condition is added", async () => {
    const { service, goal, manager, calculator, thresholds } = setup();
    // Equal to the computed target, so only the flag marks it as custom.
    goal.targetCalories = calculator.computeNutritionPlan({ ...profile, activityLevel: "moderate" }).targetCalories;
    goal.customCalories = true;
    const kept = goal.targetCalories;

    await service.update(1, { conditionTypes: ["hypertension", "diabetes"] });

    expect(manager.update).not.toHaveBeenCalledWith(UserGoalEntity, goal.id, expect.anything());
    expect(goal).toMatchObject({ targetCalories: kept, customCalories: true });
    expect(calorieBand(thresholds())?.maxAmount).toBeCloseTo(kept * 1.1);
    expect(thresholds()).toContainEqual(expect.objectContaining({ nutrient: "fiber", sourceConditionKey: "diabetes" }));
  });

  it("keeps a differing stored target on an old row without the flag", async () => {
    const { service, goal, manager, thresholds } = setup();
    goal.targetCalories = 1800;

    await service.update(1, { activityLevel: "active" });

    expect(manager.update).not.toHaveBeenCalledWith(UserGoalEntity, goal.id, expect.anything());
    expect(calorieBand(thresholds())?.maxAmount).toBeCloseTo(1980);
  });

  it("changes or clears the goal weight without rebuilding thresholds", async () => {
    const { service, manager, thresholds } = setup();
    const before = thresholds();

    await service.update(1, { goalWeightKg: 55 });
    expect(manager.update).toHaveBeenLastCalledWith(AppUserEntity, 1, { goalWeight: 55, updatedAt: expect.any(Date) });

    await service.update(1, { goalWeightKg: null });
    expect(manager.update).toHaveBeenLastCalledWith(AppUserEntity, 1, { goalWeight: null, updatedAt: expect.any(Date) });

    expect(manager.update).toHaveBeenCalledTimes(2);
    expect(thresholds()).toBe(before);
  });

  it("leaves the goal weight alone when it is not sent", async () => {
    const { service, manager } = setup();
    await service.update(1, { allergies: [] });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, { allergies: [], updatedAt: expect.any(Date) });
  });
});

describe("UserHealthProfileService and targets that are not safe", () => {
  const TEEN = { age: 16, height: 165, weight: 60 };
  const calories = (person: ReturnType<typeof setup>, over: object = {}) => {
    const { user, calculator } = person;
    return calculator.computeNutritionPlan({
      age: user.age, gender: user.sex, heightCm: user.height, currentWeightKg: user.weight,
      activityLevel: user.fitnessLevel, goalType: "maintenance", ...over,
    }).targetCalories;
  };

  it.each([
    ["under 18", TEEN, "users.errors.goalWeightUnder18"],
    ["under BMI 18.5", { weight: 48 }, "users.errors.goalWeightUnderweight"],
  ])("refuses a new goal weight below the current one %s", async (_name, person, errorKey) => {
    const { service, user, manager } = setup();
    Object.assign(user, person, { goalWeight: 45 });
    await expect(service.update(1, { goalWeightKg: 44 })).rejects.toMatchObject({ status: 400, response: { errorKey } });
    expect(manager.update).not.toHaveBeenCalled();
    // The stored one does not block other changes, and can be raised or cleared.
    await service.update(1, { goalWeightKg: 45, allergies: [] });
    await service.update(1, { goalWeightKg: 60 });
    await service.update(1, { goalWeightKg: null });
  });

  it("takes no height outside 50 to 250 cm, but does not block an account that has one", async () => {
    const { service, user, manager } = setup();
    const badInput = { status: 400, response: { errorKey: "validation.failed" } };
    for (const heightCm of [49.9, 250.1]) await expect(service.update(1, { heightCm })).rejects.toMatchObject(badInput);
    expect(manager.update).not.toHaveBeenCalled();
    user.height = 260;
    await service.update(1, { heightCm: 260, allergies: [] });
    await expect(service.update(1, { heightCm: 261 })).rejects.toMatchObject(badInput);
    await service.update(1, { heightCm: 250 });
    expect(manager.update).toHaveBeenLastCalledWith(AppUserEntity, 1, expect.objectContaining({ height: 250 }));
  });

  it("keeps the stored goal weight when nearly the same one is sent, so it cannot creep down", async () => {
    const { service, user, manager } = setup();
    Object.assign(user, TEEN, { goalWeight: 45 });
    await service.update(1, { goalWeightKg: 44.95 });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, { goalWeight: 45, updatedAt: expect.any(Date) });
  });

  it("saves a small change of the goal weight of an adult", async () => {
    const { service, manager } = setup();
    await service.update(1, { goalWeightKg: 59.95 });
    expect(manager.update).toHaveBeenCalledWith(AppUserEntity, 1, { goalWeight: 59.95, updatedAt: expect.any(Date) });
  });

  it("judges the goal weight with the age sent in the same request", async () => {
    const { service } = setup();
    await expect(service.update(1, { age: 17, goalWeightKg: 55 }))
      .rejects.toMatchObject({ response: { errorKey: "users.errors.goalWeightUnder18" } });
  });

  it("replaces own calories of someone under 18 at the next recalculation", async () => {
    const person = setup();
    Object.assign(person.user, TEEN);
    Object.assign(person.goal, { targetCalories: 1300, customCalories: true });
    await person.service.update(1, { activityLevel: "active" });
    expect(person.manager.update).toHaveBeenCalledWith(UserGoalEntity, 2, {
      targetCalories: calories(person, { activityLevel: "active" }), customCalories: false, updatedAt: expect.any(Date),
    });
  });

  it.each([
    ["an older woman under the floor", { age: 75, height: 145, weight: 50, fitnessLevel: "sedentary" }, 944],
    ["someone of 16", { ...TEEN, fitnessLevel: "sedentary" }, 1200],
  ])("does not take the weight-loss target of the earlier formula for a typed one: %s", async (_name, person, stored) => {
    const account = setup();
    Object.assign(account.user, person);
    Object.assign(account.goal, { goalType: "weight_loss", targetCalories: stored });
    await account.service.update(1, { conditionTypes: [] });
    expect(account.manager.update).toHaveBeenCalledWith(UserGoalEntity, 2, {
      targetCalories: calories(account), updatedAt: expect.any(Date),
    });
  });
});

describe("UpdateUserHealthProfileDto", () => {
  const invalid = async (body: object) =>
    (await validate(plainToInstance(UpdateUserHealthProfileDto, body))).map((error) => error.property);

  it.each([
    { activityLevel: "beginner" }, { activityLevel: null },
    { goalWeightKg: 5 }, { goalWeightKg: 401 }, { goalWeightKg: "60" },
  ])("rejects %j", async (body) => {
    await expect(invalid(body)).resolves.toEqual(Object.keys(body));
  });

  it.each([
    { activityLevel: "sedentary" }, { activityLevel: "very_active" },
    { goalWeightKg: null }, { goalWeightKg: 20 }, { goalWeightKg: 400 },
  ])("accepts %j", async (body) => {
    await expect(invalid(body)).resolves.toEqual([]);
  });
});
