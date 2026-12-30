import type { AdviceProfile } from "../advice/types";
import { hasAccess, ineligibleReason } from "./eligibility";

it.each([
  [undefined, false], ["", false], ["off", false], ["all", true], [" ALL ", true], ["7", true], ["3, 7", true],
  ["77", false], ["on", false],
])("access %p", (setting, expected) => {
  expect(hasAccess(setting, 7)).toBe(expected);
});

const NAM: AdviceProfile = { age: 28, sex: "male", heightCm: 170, weightKg: 70, conditions: [], allergies: [] };

it.each<[Partial<AdviceProfile>, ReturnType<typeof ineligibleReason>]>([
  [{}, null],
  [{ age: null }, "age_unknown"],
  [{ age: NaN }, "age_unknown"],
  [{ age: null, conditions: ["diabetes"] }, "age_unknown"],
  [{ age: 17 }, "under_18"],
  [{ age: 17, conditions: ["diabetes"] }, "under_18"],
  [{ age: 18 }, null],
  [{ conditions: ["Diabetes"] }, "condition"],
  [{ conditions: ["hypertension", "gout"] }, "condition"],
  [{ conditions: ["gout"], allergies: ["dâu tây"] }, "condition"],
  [{ conditions: ["Heart disease"] }, null],
  [{ allergies: ["dâu tây"] }, "allergy"],
  [{ allergies: ["Eggs", " "] }, null],
  [{ weightKg: null }, null],
])("%j", (changes, reason) => {
  expect(ineligibleReason({ ...NAM, ...changes })).toBe(reason);
});
