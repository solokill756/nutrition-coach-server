import { isKnownAllergy } from "../food-labels/allergens";
import { conditionKey } from "../nutrition/condition-key";
import { ADULT_AGE } from "../nutrition/safe-targets";
import type { AdviceGate, AdviceProfile, AdviceTopic } from "./types";

export const ADVICE_TOPICS: readonly AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];

// The only conditions with advice. Any other one, known or not, needs a professional.
const HEART_CONDITIONS = new Set(["hypertension", "heart_disease", "high_cholesterol"]);
const PRESSURE_OR_HEART = new Set(["hypertension", "heart_disease"]);
const HEART_TOPICS = new Set<AdviceTopic>(["salt", "saturated_fat", "habit"]);
export const EAT_LESS_TOPICS = new Set<AdviceTopic>(["energy", "weight"]);

// The lower ends of the target BMI ranges in Japan's Dietary Reference Intakes 2025: 18.5 from age 18, 20.0 from 50
// and 21.5 from 65. An unknown age gets the strictest one.
export function lowestTargetBmi(age: number | null): number {
  if (age == null || Number.isNaN(age) || age >= 65) return 21.5;
  return age >= 50 ? 20 : 18.5;
}

export const isFilled = (label: string) => label.trim() !== "";

function isUnderweightOrUnknown({ age, heightCm, weightKg }: AdviceProfile): boolean {
  if (!heightCm || !weightKg) return true;
  return !(weightKg / (heightCm / 100) ** 2 >= lowestTargetBmi(age));
}

/** These conditions, and medicines often taken for them, can make extra potassium dangerous. */
export const hasPressureOrHeartCondition = ({ conditions }: AdviceProfile): boolean =>
  conditions.some((label) => PRESSURE_OR_HEART.has(conditionKey(label)));

/** Decides which advice a person may receive. Anything unknown gets the stricter answer. */
export function adviceGate(profile: AdviceProfile): AdviceGate {
  const conditions = profile.conditions.filter(isFilled).map(conditionKey);
  const blockEatLess = isUnderweightOrUnknown(profile);
  const isAdult = profile.age != null && profile.age >= ADULT_AGE;
  if (!isAdult || !conditions.every((key) => HEART_CONDITIONS.has(key))) {
    return { mode: "figures_only", aiAllowed: false, topics: [], blockEatLess };
  }
  return {
    mode: "advice",
    aiAllowed: profile.allergies.filter(isFilled).every(isKnownAllergy),
    topics: ADVICE_TOPICS.filter((topic) =>
      (conditions.length === 0 || HEART_TOPICS.has(topic)) && !(blockEatLess && EAT_LESS_TOPICS.has(topic))),
    blockEatLess,
  };
}
