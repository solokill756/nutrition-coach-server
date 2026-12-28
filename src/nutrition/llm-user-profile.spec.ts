import { buildLlmUserProfile, formatLlmUserBlock } from "./llm-user-profile";
import { sampleRecipeContext } from "./__fixtures__/llm-context.fixture";

describe("llm-user-profile", () => {
  it("maps profile fields", () => {
    const p = buildLlmUserProfile(sampleRecipeContext());
    expect(p.age).toBe(34);
    expect(p.allergies).toEqual(["Eggs"]);
    expect(p.goals).toEqual(["lose_weight", "low_sodium"]);
    expect(p.healthConditions).toEqual(["hypertension"]);
  });

  it("excludes calories thresholds from nutrient limits", () => {
    const p = buildLlmUserProfile(sampleRecipeContext({
      thresholds: [
        { nutrient: "calories", maxAmount: 1980, minAmount: 1620, unit: "kcal" },
        { nutrient: "sodium", maxAmount: 2000, minAmount: null, unit: "mg" },
      ],
    }));
    expect(p.nutrientLimits.some((s) => /calories/i.test(s))).toBe(false);
    expect(p.nutrientLimits.some((s) => s.startsWith("sodium"))).toBe(true);
  });

  it("dedupes nutrient limits", () => {
    const p = buildLlmUserProfile(sampleRecipeContext());
    expect(p.nutrientLimits.filter((s) => s.startsWith("sodium"))).toHaveLength(1);
    expect(p.nutrientLimits.filter((s) => s.startsWith("potassium"))).toHaveLength(1);
    expect(p.nutrientLimits).toHaveLength(2);
  });

  it("today excludes calories", () => {
    const p = buildLlmUserProfile(sampleRecipeContext());
    expect(p.today.intake).not.toHaveProperty("totalCalories");
    expect(p.today.remaining).not.toHaveProperty("calories");
  });

  it("today drops nulls and rounds to 1 decimal", () => {
    const p = buildLlmUserProfile(sampleRecipeContext());
    expect(p.today.remaining.sodiumMg).toBe(1149.8);
    expect(p.today.remaining).not.toHaveProperty("carbsG");
    expect(p.today.intake.totalSodium).toBe(850.3);
  });

  it("says which intake is not complete", () => {
    const ctx = sampleRecipeContext();
    expect(buildLlmUserProfile(ctx).today).not.toHaveProperty("atLeast");
    expect(buildLlmUserProfile({ ...ctx, todayIntake: { ...ctx.todayIntake, incomplete: ["totalSugar"] } }).today)
      .toMatchObject({ intake: { totalSugar: 20 }, atLeast: ["totalSugar"] });
  });

  it("format is compact", () => {
    const p = buildLlmUserProfile(sampleRecipeContext());
    expect(formatLlmUserBlock(p)).toBe("User (JSON):\n" + JSON.stringify(p));
  });

  const goalsOf = (profile: object, goalType = "Weight Loss") => {
    const ctx = sampleRecipeContext();
    const { goals, goalWeightKg } = buildLlmUserProfile({
      ...ctx, profile: { ...ctx.profile, ...profile }, goalsDetailed: [{ ...ctx.goalsDetailed[0], goalType }],
    });
    return { goals, goalWeightKg };
  };

  it.each([
    ["under 18", { age: 17 }],
    ["underweight", { weight: 48, goalWeight: 45 }],
  ])("hides a stored wish to lose weight of someone %s", (_name, person) => {
    expect(goalsOf(person)).toEqual({ goals: ["maintenance"], goalWeightKg: null });
    expect(goalsOf({ ...person, goalWeight: 80 }, "muscle_gain")).toEqual({ goals: ["muscle_gain"], goalWeightKg: 80 });
  });

  it("keeps the goal weight of an adult of normal weight", () => {
    expect(goalsOf({})).toEqual({ goals: ["Weight Loss"], goalWeightKg: 65 });
  });
});
