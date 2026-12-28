// Scores the AI reading of real labels against what is printed on them. The result decides whether the
// label scan feature goes ahead, so every doubtful case counts against it.
import type { AllergenKey, LabelNutrients, LabelReading } from "./types";

export type TrialCase = {
  id: string; photos: string[]; damaged: boolean;
  nutrients: Partial<LabelNutrients>; // a missing or null value is not printed on the label
  allergens: AllergenKey[];
};

const SCORED = ["calories", "proteinG", "fatG", "carbsG", "saltG"] as const;
const TOLERANCE = 0.001;
const MIN_ACCURACY = 0.95;
const MAX_BLANK_RATE = 0.1;

type NumberDiff = { key: (typeof SCORED)[number]; expected: number | null; got: number | null };

/** A damaged photo is judged only on whether the reading wrongly calls its ingredient list complete. */
export function checkCase(expected: TrialCase, got: LabelReading | null) {
  const result = {
    filled: 0, correct: 0, printed: 0,
    wrong: [] as NumberDiff[], blank: [] as NumberDiff[],
    missedAllergens: [] as AllergenKey[],
    falseComplete: expected.damaged && got?.ingredientsComplete === true,
  };
  if (expected.damaged) return result;

  for (const key of SCORED) {
    const want = expected.nutrients[key] ?? null;
    const value = got?.nutrients[key] ?? null;
    if (want !== null) result.printed++;
    if (value === null) {
      if (want !== null) result.blank.push({ key, expected: want, got: value });
      continue;
    }
    result.filled++;
    // The extra 1e-9 absorbs binary rounding, as in 1.101 - 1.1.
    if (want !== null && Math.abs(value - want) <= TOLERANCE + 1e-9) result.correct++;
    else result.wrong.push({ key, expected: want, got: value });
  }
  result.missedAllergens = expected.allergens.filter((key) => !got?.allergens.some((hit) => hit.key === key));
  return result;
}

/** `failed` means the AI call itself failed, so the photos were never judged. */
export function scoreTrial(cases: { expected: TrialCase; got: LabelReading | null; failed?: boolean }[]): {
  accuracy: number; blankRate: number; missedAllergens: string[]; falseComplete: string[]; notRead: string[];
  passed: boolean;
} {
  const checks = cases.map(({ expected, got }) => ({ expected, ...checkCase(expected, got) }));
  const total = (pick: (check: (typeof checks)[number]) => number) =>
    checks.reduce((sum, check) => sum + pick(check), 0);

  const filled = total((c) => c.filled);
  const printed = total((c) => c.printed);
  const accuracy = filled ? total((c) => c.correct) / filled : 0;
  const blankRate = printed ? total((c) => c.blank.length) / printed : 0;
  const missedAllergens = checks.flatMap((c) => c.missedAllergens.map((key) => `${c.expected.id}:${key}`));
  const falseComplete = checks.filter((c) => c.falseComplete).map((c) => c.expected.id);

  const notRead = cases.filter((c) => c.failed).map((c) => c.expected.id);

  // Without a clear and a damaged case, part of the trial never ran.
  const passed = checks.some((c) => !c.expected.damaged) && checks.some((c) => c.expected.damaged)
    && notRead.length === 0
    && accuracy >= MIN_ACCURACY && blankRate <= MAX_BLANK_RATE
    && missedAllergens.length === 0 && falseComplete.length === 0;
  return { accuracy, blankRate, missedAllergens, falseComplete, notRead, passed };
}
