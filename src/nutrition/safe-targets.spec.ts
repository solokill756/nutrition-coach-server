import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PreviewNutritionDto } from "../onboarding/dto/preview-nutrition.dto";
import { UpdateBasicInfoDto } from "../onboarding/dto/update-basic-info.dto";
import { UpdateUserHealthProfileDto } from "../users/dto/update-health-profile.dto";
import { CreateWeightDto } from "../weight/dto/create-weight.dto";
import { UpdateWeightDto } from "../weight/dto/update-weight.dto";
import { goalToCalculate, noLossReason, refuseUnsafeGoal, withoutGeneralMinimums, withoutProteinGoal } from "./safe-targets";

const ADULT = { age: 30, heightCm: 160, currentWeightKg: 60 };
const TEEN = { ...ADULT, age: 17 };
const THIN = { ...ADULT, currentWeightKg: 47 }; // BMI 18.4

const refusal = (...args: Parameters<typeof refuseUnsafeGoal>): string | null => {
  try {
    refuseUnsafeGoal(...args);
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    const { errorKey, message } = (error as BadRequestException).getResponse() as Record<string, string>;
    expect(message).toMatch(/\.$/);
    return errorKey;
  }
};

describe("weights in requests", () => {
  const basic = { displayName: "An", gender: "female", age: 30, heightCm: 160, currentWeightKg: 60 };
  const FIELDS: [string, new () => object, object, string][] = [
    ["a new weight", CreateWeightDto, { recordedAt: "2026-12-28T00:00:00.000Z" }, "weightKg"],
    ["an edited weight", UpdateWeightDto, {}, "weightKg"],
    ["the first answers", UpdateBasicInfoDto, basic, "currentWeightKg"],
    ["the goal weight in the first answers", UpdateBasicInfoDto, basic, "goalWeightKg"],
    ["the preview", PreviewNutritionDto, basic, "currentWeightKg"],
    ["the goal weight in the preview", PreviewNutritionDto, basic, "goalWeightKg"],
    ["the goal weight in the profile", UpdateUserHealthProfileDto, {}, "goalWeightKg"],
  ];

  it.each(FIELDS)("takes 20 to 400 kg for %s", async (_name, dto, rest, field) => {
    const isRefused = async (value: number) =>
      (await validate(plainToInstance(dto, { ...rest, [field]: value }))).some((error) => error.property === field);
    expect(await Promise.all([19.9, 20, 400, 400.1].map(isRefused))).toEqual([true, false, false, true]);
  });
});

describe("heights in requests", () => {
  const basic = { displayName: "An", gender: "female", age: 30, currentWeightKg: 60 };
  it.each<[string, new () => object, object]>([
    ["the first answers", UpdateBasicInfoDto, basic],
    ["the preview", PreviewNutritionDto, basic],
    ["the profile", UpdateUserHealthProfileDto, {}],
  ])("takes 50 to 250 cm for %s", async (_name, dto, rest) => {
    const isRefused = async (heightCm: number) =>
      (await validate(plainToInstance(dto, { ...rest, heightCm }))).some((error) => error.property === "heightCm");
    expect(await Promise.all([49.9, 50, 250, 250.1].map(isRefused))).toEqual([true, false, false, true]);
  });
});

describe("who must not lose weight", () => {
  it.each([
    ["an adult of normal weight", ADULT, null],
    ["someone of 17", TEEN, "Under18"],
    ["someone of 18", { ...ADULT, age: 18 }, null],
    ["an adult under BMI 18.5", THIN, "Underweight"],
    ["an adult at BMI 18.5", { age: 30, heightCm: 200, currentWeightKg: 74 }, null],
    ["someone without an age", { ...ADULT, age: null }, null],
    ["someone without a height", { ...THIN, heightCm: null }, null],
  ])("%s", (_name, body, reason) => {
    expect(noLossReason(body)).toBe(reason);
    expect(goalToCalculate("weight_loss", body)).toBe(reason ? "maintenance" : "weight_loss");
    expect(goalToCalculate("weight_gain", body)).toBe("weight_gain");
  });
});

describe("refuseUnsafeGoal", () => {
  it("refuses a weight-loss goal", () => {
    expect(refusal(TEEN, { goalType: "weight_loss" })).toBe("users.errors.weightLossUnder18");
    expect(refusal(THIN, { goalType: "weight_loss" })).toBe("users.errors.weightLossUnderweight");
    expect(refusal(THIN, { goalType: "weight_loss" }, { goalType: "maintenance" })).toBe("users.errors.weightLossUnderweight");
    expect(refusal(ADULT, { goalType: "weight_loss" })).toBeNull();
    expect(refusal(TEEN, { goalType: "weight_gain" })).toBeNull();
  });

  it("refuses a goal weight below the current weight", () => {
    expect(refusal(TEEN, { goalWeightKg: 59 })).toBe("users.errors.goalWeightUnder18");
    expect(refusal(THIN, { goalWeightKg: 46 })).toBe("users.errors.goalWeightUnderweight");
    expect(refusal(TEEN, { goalWeightKg: 60 })).toBeNull();
    expect(refusal(THIN, { goalWeightKg: null })).toBeNull();
    expect(refusal(ADULT, { goalWeightKg: 50 })).toBeNull();
  });

  it("refuses own calories under 18 only", () => {
    expect(refusal(TEEN, { targetCalories: 2000 })).toBe("users.errors.customCaloriesUnder18");
    expect(refusal(THIN, { targetCalories: 2000 })).toBeNull();
  });

  it("lets a client send again what is stored, also after the web turned it into pounds and back", () => {
    expect(refusal(TEEN, { goalType: "weight_loss" }, { goalType: "weight_loss" })).toBeNull();
    expect(refusal(TEEN, { goalWeightKg: 50.04 }, { goalWeightKg: 50 })).toBeNull();
    expect(refusal(TEEN, { goalWeightKg: 49 }, { goalWeightKg: 50 })).toBe("users.errors.goalWeightUnder18");
  });

  it("takes a goal weight that is the current one but for the rounding", () => {
    expect(refusal(TEEN, { goalWeightKg: 59.95 })).toBeNull();
    expect(refusal(TEEN, { goalWeightKg: 59.8 })).toBe("users.errors.goalWeightUnder18");
  });
});

describe("limits and goals with kidney or thyroid disease", () => {
  const row = (nutrient: string, minAmount: number | null, maxAmount: number | null, origin = "system") =>
    ({ nutrient, minAmount, maxAmount, origin });
  const limits = [
    row("protein", 80, 120), row("potassium", 2600, null), row("phosphorus", 800, 3000), row("sodium", null, 2500),
    row("fiber", 18, null),
  ];

  it.each(["kidney_disease", "Kidney disease", "thyroid"])("leaves out the general minimums for %s", (condition) => {
    expect(withoutGeneralMinimums(limits, ["diabetes", condition])).toEqual([
      row("protein", null, 120), row("phosphorus", null, 3000), row("sodium", null, 2500), row("fiber", 18, null),
    ]);
    expect(withoutProteinGoal({ proteinG: 90, proteinPercent: 20, fatG: 60 }, [condition]))
      .toEqual({ proteinG: null, proteinPercent: null, fatG: 60 });
  });

  it("keeps what the person or a condition rule has set", () => {
    const own = [row("protein", 60, 70, "user_custom"), row("potassium", 2000, 3000, "admin_rule")];
    expect(withoutGeneralMinimums(own, ["kidney_disease"])).toEqual(own);
  });

  it("changes nothing for other conditions", () => {
    expect(withoutGeneralMinimums(limits, ["hypertension"])).toEqual(limits);
    expect(withoutProteinGoal({ proteinG: 90, proteinPercent: 20 }, [])).toEqual({ proteinG: 90, proteinPercent: 20 });
  });
});
