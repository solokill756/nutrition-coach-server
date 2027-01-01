import { adviceGate } from "../advice/advice-gate";
import type { AdviceProfile } from "../advice/types";
import { ADULT_AGE } from "../nutrition/safe-targets";

/** Whether MEAL_SUGGESTION_ACCESS lets this person in: "all", or a list of user ids. Anything else is off. */
export function hasAccess(setting: string | undefined, userId: number): boolean {
  const allowed = (setting ?? "").trim().toLowerCase();
  return allowed === "all" || allowed.split(",").some((id) => id.trim() === String(userId));
}

/** Why a person may not get suggestions, or null when they may. */
export function ineligibleReason(profile: AdviceProfile): "under_18" | "age_unknown" | "condition" | "allergy" | null {
  const { age } = profile;
  if (age == null || Number.isNaN(age)) return "age_unknown";
  if (age < ADULT_AGE) return "under_18";
  const { mode, aiAllowed } = adviceGate(profile);
  if (mode === "figures_only") return "condition";
  // With advice allowed, AI is only refused for an allergy the app does not know.
  return aiAllowed ? null : "allergy";
}
