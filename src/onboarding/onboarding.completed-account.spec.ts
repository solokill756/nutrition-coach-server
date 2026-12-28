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
import { UserHealthProfileService } from "../users/user-health-profile.service";
import { WeightEntity } from "../weight/entities/weight.entity";
import { OnboardingService } from "./onboarding.service";

type Row = Record<string, any>;

/** The onboarding service with the real limit calculation on rows in memory. The account is new. */
function build() {
  const tables = new Map<unknown, Row[]>([
    [AppUserEntity, [{ id: 1, delFlag: false, isProfileComplete: false, fitnessLevel: "beginner" }]],
    [UserGoalEntity, []], [UserHealthConditionEntity, []], [UserNutritionalThresholdEntity, []], [WeightEntity, []],
  ]);
  let nextId = 10;
  const match = (entity: unknown, where: Row) => tables.get(entity)!
    .filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
  const store = (entity: unknown, input: Row | Row[]) => {
    for (const row of [input].flat()) {
      const stored = tables.get(entity)!.find((item) => item.id === row.id);
      if (stored) Object.assign(stored, row);
      else tables.get(entity)!.push(Object.assign(row, { id: nextId++ }));
    }
    return input;
  };
  const ruleRepo = {
    find: async ({ where }: any) => DEFAULT_CONDITION_NUTRIENT_RULES
      .filter((rule) => where.conditionKey.value.includes(rule.conditionKey)).map((rule, i) => ({ ...rule, id: i + 1 })),
  };
  const madeFrom = new WeakMap<object, unknown>();
  const create = (entity: unknown, values: Row) => {
    const row = { ...(entity === UserGoalEntity ? { customCalories: false } : {}), ...values };
    madeFrom.set(row, entity);
    return row;
  };
  const read = (entity: unknown, where: Row) => match(entity, where).map((row) => {
    const copy = { ...row };
    madeFrom.set(copy, entity);
    return copy;
  });
  const repo = (entity: unknown): any => (tables.has(entity) ? {
    find: async ({ where }: any) => read(entity, where),
    findOne: async ({ where }: any) => read(entity, where).pop() ?? null,
    create: (values: Row) => create(entity, values),
    save: async (rows: Row | Row[]) => store(entity, rows),
    update: async (where: Row, changes: Row) => { match(entity, where).forEach((row) => Object.assign(row, changes)); },
  } : ruleRepo);
  const manager = {
    getRepository: repo,
    find: (entity: unknown, options: unknown) => repo(entity).find(options),
    findOne: (entity: unknown, options: unknown) => repo(entity).findOne(options),
    create,
    save: async (first: any, second?: any) => (second ? store(first, second) : store(madeFrom.get([first].flat()[0]), first)),
    update: (entity: unknown, where: any, changes: Row) =>
      repo(entity).update(typeof where === "object" ? where : { id: where }, changes),
  };
  const dataSource = { transaction: (work: (m: unknown) => unknown) => work(manager) } as never;
  const calculator = new NutritionCalculatorService();
  const units = new ConditionNutrientUnitService();
  const builder = new UserThresholdBuilderService(
    calculator, new ConditionNutrientRuleApplierService(units), ruleRepo as never,
  );
  const buildLimits = jest.spyOn(builder, "build");
  const persistence = new UserThresholdPersistenceService(units);
  const saveLimits = jest.spyOn(persistence, "replaceUserThresholds");
  const service = new OnboardingService(
    dataSource, calculator, builder, persistence, repo(AppUserEntity), repo(UserGoalEntity),
    repo(UserHealthConditionEntity), repo(UserNutritionalThresholdEntity),
    new UserHealthProfileService(dataSource, calculator, builder, persistence),
  );

  const [user] = tables.get(AppUserEntity)!;
  const active = (entity: unknown) => match(entity, { isActive: true });
  const steps = {
    basic: (over: Row = {}) => service.updateBasicInfo(1, {
      displayName: "An", gender: "female", age: 31, heightCm: 165, currentWeightKg: 65, ...over,
    } as never),
    health: (over: Row = {}) => service.updateHealthProfile(1, { conditionTypes: ["hypertension"], ...over }),
    goal: (over: Row = {}) => service.updateGoalPreferences(1, {
      goalType: "weight_loss", activityLevel: "moderate", ...over,
    }),
    complete: (_over: Row = {}) => service.complete(1, {}),
  };
  type Step = keyof typeof steps;
  const send = async (order: Step[], over: Partial<Record<Step, Row>> = {}) => {
    for (const step of order) await steps[step](over[step]);
  };
  const state = () => ({
    goals: active(UserGoalEntity).map(({ goalType, targetCalories, customCalories }) => ({ goalType, targetCalories, customCalories })),
    limits: active(UserNutritionalThresholdEntity)
      .map(({ nutrient, minAmount, maxAmount, unit, origin, sourceConditionKey }) =>
        ({ nutrient, minAmount, maxAmount, unit, origin, sourceConditionKey: sourceConditionKey ?? null }))
      .sort((a, b) => a.nutrient.localeCompare(b.nutrient)),
  });
  return { service, tables, user, active, send, state, buildLimits, saveLimits, manager };
}

const ALL = ["basic", "health", "goal", "complete"] as const;
type Step = (typeof ALL)[number];
const ordersOf = (steps: readonly Step[]): Step[][] => (steps.length === 0 ? [[]]
  : steps.flatMap((step) => ordersOf(steps.filter((other) => other !== step)).map((rest) => [step, ...rest])));
const ORDERS = ordersOf(ALL).map((order) => [order.join(", "), order] as const);

async function completed(over: Partial<Record<Step, Row>> = {}) {
  const context = build();
  await context.send([...ALL], over);
  return context;
}

const limit = (context: ReturnType<typeof build>, nutrient: string) =>
  context.state().limits.find((row) => row.nutrient === nutrient);

describe("OnboardingService requests sent again to a completed account", () => {
  it("starts from limits that hold the sodium limit for hypertension", async () => {
    const account = await completed();
    expect(limit(account, "sodium")).toMatchObject({ origin: "admin_rule", sourceConditionKey: "hypertension" });
    expect(account.state().goals).toEqual([{ goalType: "weight_loss", targetCalories: expect.any(Number), customCalories: false }]);
  });

  it.each(ORDERS)("keeps the limits and the target in the order %s, and after every step", async (_name, order) => {
    const account = await completed();
    const before = account.state();
    for (const step of order) {
      await account.send([step]);
      expect([step, account.state()]).toEqual([step, before]);
    }
  });

  it.each(ORDERS)("fits the limits and the target to new answers in the order %s", async (_name, order) => {
    const answers = {
      basic: { gender: "male", age: 45, heightCm: 178, currentWeightKg: 82 },
      health: { conditionTypes: ["diabetes"] },
      goal: { goalType: "muscle_gain", activityLevel: "active" },
    };
    const account = await completed();
    await account.send(order, answers);
    expect(account.state()).toEqual((await completed(answers)).state());
  });

  it.each(ORDERS)("keeps a typed target in the order %s", async (_name, order) => {
    const account = await completed();
    Object.assign(account.active(UserGoalEntity)[0], { targetCalories: 1700, customCalories: true });
    await account.send(order, { goal: { goalType: "muscle_gain", activityLevel: "active" } });
    expect(account.state().goals).toEqual([{ goalType: "muscle_gain", targetCalories: 1700, customCalories: true }]);
    expect(limit(account, "calories")!.maxAmount).toBeCloseTo(1700 * 1.1);
    expect(limit(account, "sodium")).toMatchObject({ sourceConditionKey: "hypertension" });
  });

  it("stays with the newest logged weight when the first answers are sent again", async () => {
    const account = await completed({ basic: { currentWeightKg: 80 } });
    const before = account.state();
    account.tables.get(WeightEntity)!.push({ id: 1, userId: 1, delFlag: false, weightKg: "80.00" });
    await account.send([...ALL], { basic: { currentWeightKg: 65 } });
    expect(account.state()).toEqual(before);
  });

  it("gives an account that already lost its limits new ones when onboarding is completed again", async () => {
    const account = await completed();
    const before = account.state();
    account.active(UserNutritionalThresholdEntity).forEach((row) => { row.isActive = false; });
    account.active(UserGoalEntity)[0].targetCalories = null;
    await account.send(["complete"]);
    expect(account.state()).toEqual(before);
  });

  it("reads the rules in the transaction that saves the limits", async () => {
    const { buildLimits, manager } = await completed();
    expect(buildLimits.mock.calls.map(([, given]) => given)).toEqual([manager]);
  });
});

describe("OnboardingService health profile", () => {
  it("rebuilds the limits of a completed account and stores the severities", async () => {
    const account = await completed();
    await account.send(["health"], {
      health: { conditionTypes: ["hypertension", " Diabetes "], conditionSeverities: { hypertension: "mild" } },
    });
    expect(limit(account, "fiber")).toMatchObject({ origin: "admin_rule", sourceConditionKey: "diabetes" });
    expect(account.active(UserHealthConditionEntity).map((row) => [row.conditionName, row.severity]))
      .toEqual([["hypertension", "mild"], ["Diabetes", undefined]]);
  });

  it("removes the limits of a condition that is gone", async () => {
    const account = await completed();
    await account.send(["health"], { health: { conditionTypes: [] } });
    expect(account.state().limits.length).toBeGreaterThan(0);
    expect(account.state().limits.filter((row) => row.origin === "admin_rule")).toEqual([]);
  });

  it("leaves the limits alone when the conditions stay the same", async () => {
    const account = await completed();
    account.saveLimits.mockClear();
    await account.send(["health"], { health: { conditionTypes: ["Hypertension"] } });
    expect(account.saveLimits).not.toHaveBeenCalled();
  });

  it("builds no limits before onboarding is completed", async () => {
    const account = build();
    await account.send(["basic", "health", "goal"]);
    expect(account.saveLimits).not.toHaveBeenCalled();
    expect(account.state().goals).toEqual([{ goalType: "weight_loss", targetCalories: null, customCalories: false }]);
  });
});

describe("OnboardingService and goals that are not safe", () => {
  const TEEN = { age: 16, heightCm: 165, currentWeightKg: 60 };
  const THIN = { age: 31, heightCm: 165, currentWeightKg: 48 };
  const refused = (errorKey: string) => ({ status: 400, response: { errorKey: `users.errors.${errorKey}` } });

  it.each([
    ["under 18", TEEN, "Under18"],
    ["underweight", THIN, "Underweight"],
  ])("refuses them in the first answers of someone %s", async (_name, basic, reason) => {
    const account = build();
    await expect(account.send(["basic"], { basic: { ...basic, goalWeightKg: 45 } })).rejects.toMatchObject(refused(`goalWeight${reason}`));
    expect(account.user.weight).toBeUndefined();
    await account.send(["basic"], { basic });
    await expect(account.send(["goal"])).rejects.toMatchObject(refused(`weightLoss${reason}`));
    expect(account.state().goals).toEqual([]);
  });

  it.each([
    ["age", TEEN, "weightLossUnder18"],
    ["weight", THIN, "weightLossUnderweight"],
  ])("does not complete with a weight-loss goal that the %s sent after it rules out", async (_name, basic, errorKey) => {
    const account = build();
    await account.send(["basic", "goal"]);
    await account.send(["basic"], { basic });
    await expect(account.send(["complete"])).rejects.toMatchObject(refused(errorKey));
    expect(account.user.isProfileComplete).toBe(false);
    expect(account.saveLimits).not.toHaveBeenCalled();
    await account.send(["goal", "complete"], { goal: { goalType: "maintenance" } });
    expect(account.user.isProfileComplete).toBe(true);
  });

  it("does not complete with a goal weight that is not safe", async () => {
    const account = build();
    await account.send(["basic", "goal"], { basic: TEEN, goal: { goalType: "maintenance" } });
    account.user.goalWeight = 50;
    await expect(account.send(["complete"])).rejects.toMatchObject(refused("goalWeightUnder18"));
    expect(account.user.isProfileComplete).toBe(false);
  });

  /** `change` is saved by another request while complete() waits for the account. */
  const completeWhile = (account: ReturnType<typeof build>, change: () => unknown) => {
    const read = account.manager.findOne;
    jest.spyOn(account.manager, "findOne").mockImplementationOnce(async (...args) => {
      await change();
      return read(...args);
    });
    return account.service.complete(1, {});
  };

  it("checks the goal with the answers that the account has once it is locked", async () => {
    const account = build();
    await account.send(["basic", "goal"]);
    await expect(completeWhile(account, () => { account.user.age = 16; })).rejects.toMatchObject(refused("weightLossUnder18"));
    expect(account.user.isProfileComplete).toBe(false);
    expect(account.saveLimits).not.toHaveBeenCalled();
  });

  it("makes the plan from the answers that the account has once it is locked", async () => {
    const later = { basic: { currentWeightKg: 90 }, health: { conditionTypes: ["kidney_disease"] }, goal: { goalType: "maintenance" } };
    const expected = await completed(later);
    const account = build();
    await account.send(["basic", "health", "goal"]);
    const answer = await completeWhile(account, () => account.send(["basic", "health", "goal"], later));
    expect(account.state()).toEqual(expected.state());
    expect(answer.goalSummary).toEqual({ goalType: "maintenance", targetCalories: expected.state().goals[0].targetCalories });
  });

  it("asks again for an answer that is missing once the account is locked", async () => {
    const account = build();
    await account.send(["basic", "goal"]);
    await expect(completeWhile(account, () => { account.user.height = null; }))
      .rejects.toMatchObject({ status: 422, response: { errorKey: "onboarding.errors.missingRequiredFields" } });
    expect(account.saveLimits).not.toHaveBeenCalled();
  });

  it("keeps a calorie target set after another request completed the account", async () => {
    const account = build();
    await account.send(["basic", "goal"]);
    await completeWhile(account, async () => {
      await account.service.complete(1, {});
      Object.assign(account.active(UserGoalEntity)[0], { targetCalories: 1700, customCalories: true });
    });
    expect(account.state().goals).toEqual([{ goalType: "weight_loss", targetCalories: 1700, customCalories: true }]);
  });

  // The app cannot clear a goal weight before setup is complete: it leaves the field out.
  it("drops a goal weight sent as an adult when the answers come again with age 16 and without it", async () => {
    const account = build();
    await account.send(["basic", "goal"], { basic: { ...TEEN, age: 30, goalWeightKg: 50 }, goal: { goalType: "maintenance" } });
    await account.send(["basic"], { basic: { ...TEEN, age: 31 } });
    expect(account.user.goalWeight).toBe(50);
    await account.send(["basic", "complete"], { basic: TEEN });
    expect(account.user).toMatchObject({ isProfileComplete: true, goalWeight: null });
  });

  it("keeps the stored goal weight when the web sends nearly the same one", async () => {
    const account = await completed({ basic: { goalWeightKg: 55 } });
    await account.send(["basic"], { basic: { ...THIN, currentWeightKg: 60, age: 17, goalWeightKg: 54.95 } });
    expect(account.user.goalWeight).toBe(55);
  });

  const badInput = { status: 400, response: { errorKey: "validation.failed", message: "Please check your input" } };
  const previewOf = (account: ReturnType<typeof build>, heightCm: number) => account.service.previewNutrition(1, {
    gender: "female", age: 30, heightCm, currentWeightKg: 60, activityLevel: "moderate", goalType: "maintenance",
  } as never);

  it("takes a height of 50 to 250 cm", async () => {
    const account = build();
    for (const heightCm of [49.9, 250.1]) {
      await expect(account.send(["basic"], { basic: { heightCm } })).rejects.toMatchObject(badInput);
      await expect(previewOf(account, heightCm)).rejects.toMatchObject(badInput);
    }
    for (const heightCm of [50, 250]) {
      await account.send(["basic"], { basic: { heightCm } });
      await previewOf(account, heightCm);
    }
  });

  it("does not block an account whose stored height is outside, but takes no other one outside", async () => {
    const account = await completed();
    account.user.height = 260;
    await account.send(["basic"], { basic: { heightCm: 260, displayName: "Binh" } });
    expect(account.user).toMatchObject({ height: 260, displayName: "Binh" });
    await previewOf(account, 260);
    await expect(account.send(["basic"], { basic: { heightCm: 261 } })).rejects.toMatchObject(badInput);
    await expect(previewOf(account, 261)).rejects.toMatchObject(badInput);
  });

  it("counts someone of 17 and a half as 17", async () => {
    const account = build();
    await account.send(["basic"], { basic: { ...TEEN, age: 17.6 } });
    expect(account.user.age).toBe(17);
    const plan = (age: number) => account.service.previewNutrition(1, {
      ...TEEN, gender: "male", age, activityLevel: "moderate", goalType: "maintenance",
    } as never);
    expect(await plan(17.6)).toEqual(await plan(17));
  });

  it("lets nobody under 18 choose weight loss after completing", async () => {
    const account = await completed({ basic: TEEN, goal: { goalType: "maintenance" } });
    await expect(account.send(["goal"])).rejects.toMatchObject(refused("weightLossUnder18"));
    expect(account.state().goals).toMatchObject([{ goalType: "maintenance" }]);
  });

  it("keeps a goal that is already stored, calculates it as maintain and saves the other answers", async () => {
    const account = await completed({ basic: { goalWeightKg: 55 } });
    await account.send(["basic", "goal"], { basic: { ...THIN, currentWeightKg: 48, goalWeightKg: 55 } });
    account.user.goalWeight = 45;
    await account.send(["basic", "goal"], { basic: { ...THIN, displayName: "Binh", goalWeightKg: 45 } });
    expect(account.user).toMatchObject({ displayName: "Binh", goalWeight: 45 });
    const maintain = await completed({ basic: THIN, goal: { goalType: "maintenance" } });
    expect(account.state()).toEqual({
      ...maintain.state(), goals: [{ ...maintain.state().goals[0], goalType: "weight_loss" }],
    });
  });

  it("shows no protein goal and no general minimums with kidney disease, and stores them as before", async () => {
    const account = await completed({ health: { conditionTypes: ["kidney_disease"] } });
    expect((await account.service.getSnapshot(1)).draftData).toMatchObject({ proteinPercent: null, carbsPercent: expect.any(Number) });
    const { goalSummary } = await account.service.complete(1, {});
    const shown = goalSummary.thresholds as Row[];
    expect(shown.find((row) => row.nutrient === "protein")).toMatchObject({ minAmount: null, maxAmount: expect.any(Number) });
    expect(shown.find((row) => row.nutrient === "potassium")?.minAmount ?? null).toBeNull();
    expect(limit(account, "protein")!.minAmount).toBeGreaterThan(0);
  });

  it("previews without a protein goal with thyroid disease", async () => {
    const { service } = build();
    const answers = { gender: "female", activityLevel: "moderate", goalType: "maintenance", ...THIN };
    expect(await service.previewNutrition(1, { ...answers, conditionTypes: ["thyroid"] } as never))
      .toMatchObject({ proteinG: null, proteinPercent: null, fatG: expect.any(Number) });
  });
});
