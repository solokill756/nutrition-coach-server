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
import { OnboardingService } from "./onboarding.service";

type Row = Record<string, any>;

/** The onboarding service with the real limit calculation on rows in memory. */
function build(isProfileComplete: boolean) {
  const user = {
    id: 1, delFlag: false, isProfileComplete, sex: "female", age: 31, height: 165, weight: 65, fitnessLevel: "moderate",
  };
  const goal = { id: 2, goalType: "maintenance", targetCalories: 1800, customCalories: true };
  const db: { conditions: Row[]; thresholds: Row[] } = {
    conditions: [{ id: 3, conditionName: "hypertension", isActive: true }], thresholds: [],
  };
  const active = () => db.conditions.filter((row) => row.isActive);
  const thresholdRepo = {
    find: async () => db.thresholds,
    create: (row: Row) => ({ ...row }),
    save: jest.fn(async (rows: Row[]) => { db.thresholds = rows; }),
  };
  const ruleRepo = {
    find: async ({ where }: any) => DEFAULT_CONDITION_NUTRIENT_RULES
      .filter((rule) => where.conditionKey.value.includes(rule.conditionKey)).map((rule, i) => ({ ...rule, id: i + 1 })),
  };
  const manager: any = {
    findOne: async (entity: unknown) => (entity === AppUserEntity ? user : entity === UserGoalEntity ? goal : null),
    find: async (entity: unknown) =>
      (entity === UserHealthConditionEntity ? active().map((row) => ({ ...row })) : db.thresholds),
    update: async (entity: unknown, _where: unknown, changes: Row) => {
      if (entity === UserHealthConditionEntity) active().forEach((row) => Object.assign(row, changes));
      if (entity === UserGoalEntity) Object.assign(goal, changes);
    },
    save: async (rows: Row[]) => { db.conditions.push(...rows); },
    getRepository: (entity: unknown) => (entity === UserNutritionalThresholdEntity ? thresholdRepo
      : entity === UserHealthConditionEntity ? { create: (row: Row) => ({ ...row }) } : ruleRepo),
  };
  const dataSource = { transaction: (work: (m: unknown) => unknown) => work(manager) } as never;
  const calculator = new NutritionCalculatorService();
  const units = new ConditionNutrientUnitService();
  const builder = new UserThresholdBuilderService(
    calculator, new ConditionNutrientRuleApplierService(units), ruleRepo as never,
  );
  const persistence = new UserThresholdPersistenceService(units);
  const service = new OnboardingService(
    dataSource, calculator, builder, persistence, { findOne: async () => user } as never,
    { findOne: async () => goal } as never, { find: async () => active() } as never, thresholdRepo as never,
    new UserHealthProfileService(dataSource, calculator, builder, persistence),
  );
  return { service, db, goal, active, saved: thresholdRepo.save };
}

describe("OnboardingService health profile", () => {
  it("rebuilds the limits of a completed account and keeps its custom calories", async () => {
    const { service, db, goal, active } = build(true);

    await service.updateHealthProfile(1, {
      conditionTypes: ["hypertension", " Diabetes "], conditionSeverities: { hypertension: "mild" },
    });

    expect(db.thresholds).toContainEqual(expect.objectContaining({
      nutrient: "fiber", origin: "admin_rule", sourceConditionKey: "diabetes",
    }));
    expect(db.thresholds.find((row) => row.nutrient === "calories")!.maxAmount).toBeCloseTo(1800 * 1.1);
    expect(goal).toMatchObject({ targetCalories: 1800, customCalories: true });
    expect(active().map((row) => [row.conditionName, row.severity])).toEqual([["hypertension", "mild"], ["Diabetes", undefined]]);
  });

  it("removes the limits of a condition that is gone", async () => {
    const { service, db } = build(true);
    await service.updateHealthProfile(1, { conditionTypes: ["diabetes"] });
    expect(db.thresholds.some((row) => row.origin === "admin_rule")).toBe(true);
    await service.updateHealthProfile(1, { conditionTypes: [] });
    expect(db.thresholds.length).toBeGreaterThan(0);
    expect(db.thresholds.filter((row) => row.origin === "admin_rule")).toEqual([]);
  });

  it.each([
    ["the conditions stay the same", true, ["Hypertension"]],
    ["onboarding is not finished", false, ["diabetes"]],
  ])("leaves the limits alone when %s", async (_name, complete, conditionTypes) => {
    const { service, saved } = build(complete);
    await service.updateHealthProfile(1, { conditionTypes });
    expect(saved).not.toHaveBeenCalled();
  });
});
