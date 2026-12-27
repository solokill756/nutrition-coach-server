import type { AdviceData } from "./types";

/** What the AI is told instead of the exact age. null: unknown or under 18. */
export function ageGroup(age: number | null): AdviceData["ageGroup"] {
  if (age == null || !(age >= 18)) return null;
  if (age < 30) return "18-29";
  if (age < 50) return "30-49";
  if (age < 65) return "50-64";
  return age < 75 ? "65-74" : "75+";
}
