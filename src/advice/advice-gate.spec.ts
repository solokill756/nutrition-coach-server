import { adviceGate } from "./advice-gate";
import type { AdviceProfile, AdviceTopic } from "./types";

const ALL: AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];
const HEART: AdviceTopic[] = ["salt", "saturated_fat", "habit"];
const NO_EATING_LESS: AdviceTopic[] = ["salt", "saturated_fat", "water", "habit"];

const gate = (changes: Partial<AdviceProfile> = {}) => adviceGate({
  age: 30, sex: "female", heightCm: 170, weightKg: 60, conditions: [], allergies: [], ...changes,
});

describe("adviceGate", () => {
  it("allows every topic to an adult without conditions", () => {
    expect(gate()).toEqual({ mode: "advice", aiAllowed: true, topics: ALL, blockEatLess: false });
    expect(gate({ age: 18 }).mode).toBe("advice");
  });

  it.each([
    [["hypertension"]],
    [["High cholesterol"]],
    [["  Heart  Disease "]],
    [["hypertension", "High cholesterol", "heart_disease"]],
  ])("limits the topics for %j", (conditions) => {
    expect(gate({ conditions })).toEqual({ mode: "advice", aiAllowed: true, topics: HEART, blockEatLess: false });
  });

  it.each<[string, Partial<AdviceProfile>]>([
    ["diabetes next to hypertension", { conditions: ["hypertension", "diabetes"] }],
    ["kidney disease", { conditions: ["kidney_disease"] }],
    ["a thyroid disorder", { conditions: ["thyroid"] }],
    ["a condition the app does not know", { conditions: ["gout"] }],
    ["a condition called none", { conditions: ["none"] }],
    ["age 17", { age: 17 }],
    ["an unknown age", { age: null }],
    ["an age that is not a number", { age: NaN }],
  ])("shows only figures for %s", (_case, changes) => {
    expect(gate(changes)).toMatchObject({ mode: "figures_only", aiAllowed: false, topics: [] });
  });

  it.each<[string, Partial<AdviceProfile>]>([
    ["a BMI of 15.6", { weightKg: 45 }],
    ["a BMI just under 18.5", { heightCm: 200, weightKg: 73.9 }],
    ["no height", { heightCm: null }],
    ["no weight", { weightKg: null }],
    ["a height of zero", { heightCm: 0 }],
  ])("never suggests eating less with %s", (_case, changes) => {
    expect(gate(changes)).toEqual({ mode: "advice", aiAllowed: true, topics: NO_EATING_LESS, blockEatLess: true });
  });

  it("treats a BMI of exactly 18.5 as normal", () => {
    expect(gate({ heightCm: 200, weightKg: 74 })).toMatchObject({ topics: ALL, blockEatLess: false });
  });

  // Aim for 20 from age 50 and for 21.5 from age 65. Here 2 m tall, so that the BMI is the weight / 4.
  it.each<[number | null, number, boolean]>([
    [18, 74, false], [49, 74, false], [49, 73.9, true],
    [50, 79.9, true], [50, 80, false], [64, 80, false],
    [65, 85.9, true], [65, 86, false], [80, 85.9, true], [80, 86, false],
    // Such a person gets figures only, and may be 65 or older.
    [null, 85.9, true], [null, 86, false],
    // The ranges are for adults.
    [17, 74, false],
  ])("decides at age %s and %s kg whether eating less is blocked: %s", (age, weightKg, blocked) => {
    expect(gate({ age, heightCm: 200, weightKg }).blockEatLess).toBe(blocked);
  });

  it("blocks eating less for an underweight person with a heart condition too", () => {
    expect(gate({ conditions: ["hypertension"], weightKg: 45 }))
      .toEqual({ mode: "advice", aiAllowed: true, topics: HEART, blockEatLess: true });
  });

  it("allows AI with allergies the app can check", () => {
    expect(gate({ allergies: ["Shellfish", "Buckwheat (soba)"] }))
      .toEqual({ mode: "advice", aiAllowed: true, topics: ALL, blockEatLess: false });
  });

  it("keeps advice but not AI with an allergy the app cannot check", () => {
    const expected = { mode: "advice", aiAllowed: false, topics: ALL, blockEatLess: false };
    expect(gate({ allergies: ["dâu tây"] })).toEqual(expected);
    expect(gate({ allergies: ["Shellfish", "dâu tây"] })).toEqual(expected);
  });

  it("ignores blank labels", () => {
    expect(gate({ conditions: ["", "  "], allergies: [" "] }))
      .toEqual({ mode: "advice", aiAllowed: true, topics: ALL, blockEatLess: false });
  });
});
