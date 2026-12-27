import { DEFAULT_CONDITION_NUTRIENT_RULES } from "./condition-nutrient-rule-seed";
import {
  generalSaltLimitG,
  HYPERTENSION_SALT_LIMIT_G,
  SATURATED_FAT_MAX_ENERGY_SHARE,
  saltGToSodiumMg,
  sodiumMgToSaltG,
} from "./japan-limits";

describe("Japan limits", () => {
  it.each([
    ["male", 7.5],
    ["Male ", 7.5],
    ["female", 6.5],
    [null, 6.5],
    [undefined, 6.5],
    ["other", 6.5],
  ])("general salt limit for %p is %p g", (gender, grams) => {
    expect(generalSaltLimitG(gender)).toBe(grams);
  });

  it("converts between salt grams and sodium milligrams", () => {
    expect(saltGToSodiumMg(7.5)).toBe(2953);
    expect(saltGToSodiumMg(6.5)).toBe(2559);
    expect(saltGToSodiumMg(6)).toBe(2362);
    expect(sodiumMgToSaltG(2953)).toBeCloseTo(7.5, 2);
  });

  it("has the hypertension salt and saturated fat limits", () => {
    expect(HYPERTENSION_SALT_LIMIT_G).toBe(6);
    expect(SATURATED_FAT_MAX_ENERGY_SHARE).toBe(0.07);
  });

  it.each([
    ["hypertension", "sodium", 2362, "mg"],
    ["diabetes", "sodium", 2300, "mg"],
    ["heart_disease", "saturatedFat", 6, "%kcal"],
    ["high_cholesterol", "saturatedFat", 6, "%kcal"],
  ])("default %s %s rule is %p %s", (conditionKey, nutrient, maxAmount, unit) => {
    expect(DEFAULT_CONDITION_NUTRIENT_RULES).toContainEqual(
      expect.objectContaining({ conditionKey, nutrient, maxAmount, unit }),
    );
  });
});
