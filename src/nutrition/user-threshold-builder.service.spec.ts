import { ConditionNutrientRuleApplierService } from "./condition-nutrient-rule-applier.service";
import { DEFAULT_CONDITION_NUTRIENT_RULES } from "./condition-nutrient-rule-seed";
import { ConditionNutrientUnitService } from "./condition-nutrient-unit.service";
import { NutritionCalculatorService } from "./nutrition-calculator.service";
import { UserThresholdBuilderService } from "./user-threshold-builder.service";

async function limits(gender: string, conditionTypes: string[], rules = DEFAULT_CONDITION_NUTRIENT_RULES) {
  const ruleRepo = {
    find: jest.fn(async ({ where }) => rules.filter((rule) => where.conditionKey.value.includes(rule.conditionKey))),
  };
  const calculator = new NutritionCalculatorService();
  const builder = new UserThresholdBuilderService(
    calculator,
    new ConditionNutrientRuleApplierService(new ConditionNutrientUnitService()),
    ruleRepo as never,
  );
  const { thresholds } = await builder.build({
    userId: 1,
    targetCalories: 2000,
    macroCenter: calculator.macroBreakdownFromTargetCalories(2000),
    conditionTypes,
    gender,
    allowAutoRebalance: false,
  });
  const max = (nutrient: string) => thresholds.find((t) => t.nutrient === nutrient)?.maxAmount;
  return { sodium: max("sodium"), saturatedFat: max("saturatedFat") };
}

describe("UserThresholdBuilderService salt limit", () => {
  it.each([
    ["male", "kidney_disease", 2362],
    ["female", "gout since last year", 2362],
    ["male", "diabetes", 2300],
  ])("limits a %s with %s to %p mg sodium", async (gender, condition, sodium) => {
    expect((await limits(gender, [condition])).sodium).toBe(sodium);
  });

  it("limits heart disease to 6 g salt and keeps its saturated fat rule", async () => {
    // 6% of 2,000 kcal
    expect(await limits("male", ["heart_disease"])).toEqual({ sodium: 2362, saturatedFat: 13.3 });
  });

  it.each(["Heart disease", "  heart  disease "])("finds the rules of %p, written with spaces", async (condition) => {
    expect(await limits("male", [condition])).toEqual({ sodium: 2362, saturatedFat: 13.3 });
  });

  it("still finds a rule an admin wrote with spaces", async () => {
    const rule = { ...DEFAULT_CONDITION_NUTRIENT_RULES[0], conditionKey: "fatty liver", nutrient: "sodium", minAmount: null, maxAmount: 1800, unit: "mg" };
    expect((await limits("male", ["Fatty liver"], [rule])).sodium).toBe(1800);
  });

  it("limits hypertension to 6 g salt when no rules are seeded", async () => {
    expect((await limits("male", ["hypertension"], [])).sodium).toBe(2362);
  });

  it.each([
    ["male", [], 2953],
    ["female", [], 2559],
    ["male", ["", "  "], 2953],
  ])("keeps the general limit for a %s with conditions %p", async (gender, conditions, sodium) => {
    expect((await limits(gender, conditions)).sodium).toBe(sodium);
  });
});
