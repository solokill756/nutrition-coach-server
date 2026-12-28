const KNOWN_GOAL_SLUGS = new Set([
  "weight_loss",
  "maintenance",
  "weight_gain",
  "muscle_gain",
  "modify_diet",
  "plan_meals",
  "manage_stress",
  "stay_active",
]);

/** Normalize slug; unknown → maintenance. */
export function normalizeGoalType(goalType: string | null): string {
  const raw = (goalType || "").trim().toLowerCase();
  if (!raw) return "maintenance";
  if (KNOWN_GOAL_SLUGS.has(raw)) return raw;
  if (raw.includes("muscle")) return "muscle_gain";
  if (raw.includes("weight") && raw.includes("gain")) return "weight_gain";
  if (raw.includes("loss") || raw.includes("lose")) return "weight_loss";
  if (raw.includes("gain")) return "weight_gain";
  return "maintenance";
}
