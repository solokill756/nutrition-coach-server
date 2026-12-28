import { NutritionCalculatorService } from "./nutrition-calculator.service";
import { UserNutritionalThresholdEntity } from "./entities/user-nutritional-threshold.entity";

describe("NutritionCalculatorService", () => {
  let service: NutritionCalculatorService;

  beforeEach(() => {
    service = new NutritionCalculatorService();
  });

  it("maps unknown goal slugs including legacy custom to maintenance", () => {
    expect(service.normalizeGoalType("custom")).toBe("maintenance");
    expect(service.normalizeGoalType("not_a_real_goal")).toBe("maintenance");
  });

  it("computes preset goal calories and macros", () => {
    const bmr = service.calculateBmr({
      gender: "female",
      age: 30,
      heightCm: 165,
      currentWeightKg: 60,
    });
    const tdee = service.calculateTdee(bmr, "moderate");
    const plan = service.computeNutritionPlan({
      gender: "female",
      age: 30,
      heightCm: 165,
      currentWeightKg: 60,
      activityLevel: "moderate",
      goalType: "weight_loss",
    });

    expect(plan.targetCalories).toBe(Math.max(1200, tdee - 500));
    expect(plan.proteinG).toBeGreaterThan(0);
    expect(plan.carbsG).toBeGreaterThan(0);
    expect(plan.fatG).toBeGreaterThan(0);
  });

  it("round-trips goal macro thresholds into nutrition targets", () => {
    const macros = service.macroBreakdownForGoal({
      gender: "female",
      age: 30,
      heightCm: 165,
      currentWeightKg: 60,
      activityLevel: "moderate",
      goalType: "maintenance",
      targetCalories: 2000,
    });
    const thresholds = service.buildDefaultThresholds(
      1,
      2000,
      macros,
    ) as UserNutritionalThresholdEntity[];

    const fromThresholds = service.macroBreakdownFromThresholds(
      2000,
      thresholds,
    );

    expect(fromThresholds?.proteinG).toBeGreaterThan(0);
    expect(fromThresholds?.carbsG).toBeGreaterThan(0);
    expect(fromThresholds?.fatG).toBeGreaterThan(0);
    expect(thresholds.find((t) => t.nutrient === "sugars")).toMatchObject({
      maxAmount: 50,
      unit: "g",
    });
  });

  it("does not apply disease-specific rules in base threshold calculation", () => {
    const macros = service.macroBreakdownForGoal({
      gender: "female",
      age: 30,
      heightCm: 165,
      currentWeightKg: 60,
      activityLevel: "moderate",
      goalType: "maintenance",
      targetCalories: 2000,
    });
    const thresholds = service.buildDefaultThresholds(
      1,
      2000,
      macros,
    ) as UserNutritionalThresholdEntity[];

    expect(thresholds.find((t) => t.nutrient === "sugars")).toMatchObject({
      maxAmount: 50,
      unit: "g",
      origin: "system",
    });
  });

  it.each([
    ["male", 2953],
    ["female", 2559],
  ])("uses Japan's salt and saturated fat limits for a %s", (gender, sodiumMg) => {
    const macros = service.macroBreakdownFromTargetCalories(2000);
    const thresholds = service.buildDefaultThresholds(1, 2000, macros, gender);
    const max = (nutrient: string) => thresholds.find((t) => t.nutrient === nutrient)?.maxAmount;

    expect(max("sodium")).toBe(sodiumMg);
    expect(max("saturatedFat")).toBe(15.6);
    expect(max("sugars")).toBe(50);
    expect(max("cholesterol")).toBe(300);
  });

  const older = { gender: "female", age: 75, heightCm: 145, currentWeightKg: 50, activityLevel: "sedentary", goalType: "weight_loss" };

  it("gives the maintain level to someone whose maintain level is under the floor for losing weight", () => {
    const plan = service.computeNutritionPlan(older);
    expect([plan.tdee, plan.targetCalories]).toEqual([1044, 1044]);
  });

  it.each([
    ["male", 1500], ["female", 1200], ["other", 1200], [null, 1200],
  ])("stops the cut for losing weight at the floor for %s", (gender, floor) => {
    expect(service.resolveTargetCalories(floor + 300, "weight_loss", gender)).toBe(floor);
    expect(service.resolveTargetCalories(floor - 50, "weight_loss", gender)).toBe(floor - 50);
    expect(service.resolveTargetCalories(3000, "weight_loss", gender)).toBe(2500);
  });

  it.each([
    ["under 18", { ...older, age: 16, heightCm: 165, currentWeightKg: 60 }],
    ["under BMI 18.5", { ...older, age: 30, heightCm: 165, currentWeightKg: 48 }],
  ])("calculates a weight-loss goal as maintain %s", (_name, person) => {
    const plan = service.computeNutritionPlan(person);
    expect(plan).toEqual(service.computeNutritionPlan({ ...person, goalType: "maintenance" }));
    expect(plan.targetCalories).toBe(plan.tdee);
  });

  it("takes the calories of someone under 18 from the table for children", () => {
    const plan = service.computeNutritionPlan({ ...older, age: 16, gender: "male", currentWeightKg: 55, goalType: "maintenance", activityLevel: "moderate" });
    expect([plan.bmr, plan.targetCalories]).toEqual([1485, 2609]);
  });
});
