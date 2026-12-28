import { childEnergy } from "./child-energy";

/**
 * Reference table 2 of the same report, p. 78: the requirement at the reference weight (table 3, p. 66), rounded to 50.
 * Under 6 the report has one activity level only.
 */
const REPORT: [sex: string, age: number, weightKg: number, kcal: number[]][] = [
  ["male", 1, 11.5, [950, 950, 950]], ["male", 5, 16.5, [1300, 1300, 1300]],
  ["male", 6, 22.2, [1350, 1550, 1750]], ["male", 9, 28.0, [1600, 1850, 2100]],
  ["male", 10, 35.6, [1950, 2250, 2500]], ["male", 14, 49.0, [2300, 2600, 2900]],
  ["male", 17, 59.7, [2500, 2850, 3150]],
  ["female", 2, 11.0, [900, 900, 900]], ["female", 3, 16.1, [1250, 1250, 1250]],
  ["female", 7, 21.9, [1250, 1450, 1650]], ["female", 8, 27.4, [1500, 1700, 1900]],
  ["female", 11, 36.3, [1850, 2100, 2350]], ["female", 12, 47.5, [2150, 2400, 2700]],
  ["female", 15, 51.9, [2050, 2300, 2550]],
];

describe("childEnergy", () => {
  it.each(REPORT)("gives the figures of the report for a %s of %i", (gender, age, currentWeightKg, expected) => {
    const kcal = ["sedentary", "moderate", "active"].map((activityLevel) =>
      childEnergy({ gender, age, currentWeightKg, activityLevel })!.tdee);
    expect(kcal.map((value) => Math.round(value / 50) * 50)).toEqual(expected);
  });

  it("reads the app's other activity levels, and takes an unknown one as normal", () => {
    const at = (activityLevel: string | null) =>
      childEnergy({ gender: "male", age: 16, currentWeightKg: 60, activityLevel })!.tdee;
    expect([at("light"), at("beginner")]).toEqual([at("sedentary"), at("sedentary")]);
    expect([at("very_active"), at("advanced")]).toEqual([at("active"), at("active")]);
    expect([at("intermediate"), at(null)]).toEqual([at("moderate"), at("moderate")]);
  });

  it.each([[18, 60], [null, 60], [16, null]])("has no figure for age %s and weight %s", (age, currentWeightKg) => {
    expect(childEnergy({ gender: "male", age, currentWeightKg, activityLevel: "moderate" })).toBeNull();
  });
});
