import { childEnergy } from "./child-energy";
import { NutritionCalculatorService } from "./nutrition-calculator.service";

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

const calculator = new NutritionCalculatorService();
type Person = { gender?: string | null; age?: number | null; currentWeightKg?: number | null; activityLevel?: string | null; heightCm?: number | null };
const kcalOf = (person: Person) => calculator.computeNutritionPlan({
  gender: "male", age: 16, currentWeightKg: 59.7, activityLevel: "moderate", heightCm: null, goalType: "maintenance", ...person,
}).tdee;

describe("childEnergy", () => {
  it.each(REPORT)("gives the figures of the report for a %s of %i", (gender, age, currentWeightKg, expected) => {
    const kcal = ["sedentary", "moderate", "active"].map((activityLevel) =>
      kcalOf({ gender, age, currentWeightKg, activityLevel, heightCm: 150 }));
    expect(kcal.map((value) => Math.round(value / 50) * 50)).toEqual(expected);
  });

  // "beginner" is what the database holds for someone who never chose a level.
  it("takes only sedentary as low, and light, beginner and an unknown level as normal", () => {
    const at = (activityLevel: string | null) => kcalOf({ activityLevel });
    expect(at("sedentary")).toBeLessThan(at("moderate"));
    for (const level of ["light", "beginner", "intermediate", null]) expect(at(level)).toBe(at("moderate"));
    for (const level of ["very_active", "advanced"]) expect(at(level)).toBe(at("active"));
  });

  it("does not run away for someone far above the reference weight", () => {
    const heavy = { age: 17, heightCm: 170, currentWeightKg: 100 };
    expect(kcalOf(heavy)).toBeGreaterThan(3000);
    expect(kcalOf(heavy)).toBeLessThan(3150);
    expect(kcalOf({ ...heavy, activityLevel: "beginner" })).toBe(kcalOf(heavy));
  });

  it("stays at the reference weight for a heavier child without a height", () => {
    expect(kcalOf({ currentWeightKg: 100 })).toBe(kcalOf({ currentWeightKg: 59.7 }));
    expect(kcalOf({ currentWeightKg: 50 })).toBeLessThan(kcalOf({ currentWeightKg: 59.7 }));
  });

  it.each(["male", "female"])("never falls when the weight of a %s rises", (gender) => {
    for (let age = 1; age < 18; age += 1) {
      for (const heightCm of [null, 80 + age * 5]) {
        for (const activityLevel of ["sedentary", "moderate", "very_active"]) {
          const kcal = Array.from({ length: 280 }, (_, i) =>
            kcalOf({ gender, age, heightCm, activityLevel, currentWeightKg: 10 + i / 2 }));
          expect(kcal).toEqual([...kcal].sort((a, b) => a - b));
        }
      }
    }
  });

  it.each([[18, 60], [null, 60], [16, null]])("has no figure for age %s and weight %s", (age, currentWeightKg) => {
    expect(childEnergy({ gender: "male", age, heightCm: 170, currentWeightKg, activityLevel: "moderate" }, jest.fn())).toBeNull();
  });
});
