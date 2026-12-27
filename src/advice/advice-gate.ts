import { isKnownAllergy } from "../food-labels/allergens";
import type { AdviceGate, AdviceProfile, AdviceTopic } from "./types";

export const ADVICE_TOPICS: readonly AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];

// The only conditions with advice. Any other one, known or not, needs a professional.
const HEART_CONDITIONS = new Set(["hypertension", "heart_disease", "high_cholesterol"]);
const PRESSURE_OR_HEART = new Set(["hypertension", "heart_disease"]);
const HEART_TOPICS = new Set<AdviceTopic>(["salt", "saturated_fat", "habit"]);
export const EAT_LESS_TOPICS = new Set<AdviceTopic>(["energy", "weight"]);
export const ADVICE_ADULT_AGE = 18;
const UNDERWEIGHT_BMI = 18.5;

const isFilled = (label: string) => label.trim() !== "";
const conditionKey = (label: string) => label.trim().toLowerCase().replace(/\s+/g, "_");

function isUnderweightOrUnknown({ heightCm, weightKg }: AdviceProfile): boolean {
  if (!heightCm || !weightKg) return true;
  return !(weightKg / (heightCm / 100) ** 2 >= UNDERWEIGHT_BMI);
}

/** These conditions, and medicines often taken for them, can make extra potassium dangerous. */
export const hasPressureOrHeartCondition = ({ conditions }: AdviceProfile): boolean =>
  conditions.some((label) => PRESSURE_OR_HEART.has(conditionKey(label)));

/** Decides which advice a person may receive. Anything unknown gets the stricter answer. */
export function adviceGate(profile: AdviceProfile): AdviceGate {
  const conditions = profile.conditions.filter(isFilled).map(conditionKey);
  const blockEatLess = isUnderweightOrUnknown(profile);
  const isAdult = profile.age != null && profile.age >= ADVICE_ADULT_AGE;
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
