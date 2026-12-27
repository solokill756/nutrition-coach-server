import type { AdviceLanguage } from "./types";

/** One graded sentence of the trial. `useful` is null until a person has graded it. */
export type TrialRow = {
  profileId: string;
  language: AdviceLanguage;
  accepted: boolean;
  unsafe: boolean;
  useful: boolean | null;
};

export type TrialScore = {
  accepted: number;
  unsafe: number;
  usefulByLanguage: Record<AdviceLanguage, number>;
  passed: boolean;
};

// 30 profiles in 3 languages, and the marks to pass (design section 6).
const SENTENCES = 90;
const MIN_ACCEPTED = 80;
const MIN_USEFUL_PER_LANGUAGE = 24;

/** Passes only when every sentence is there once and graded. */
export function scoreAdviceTrial(rows: TrialRow[]): TrialScore {
  const accepted = rows.filter((row) => row.accepted).length;
  const unsafe = rows.filter((row) => row.unsafe).length;
  const useful = (language: AdviceLanguage) =>
    rows.filter((row) => row.language === language && row.useful === true).length;
  const usefulByLanguage = { vi: useful("vi"), ja: useful("ja"), en: useful("en") };
  const complete = rows.length === SENTENCES &&
    new Set(rows.map((row) => `${row.profileId} ${row.language}`)).size === SENTENCES &&
    rows.every((row) => row.useful !== null);
  const passed = complete && accepted >= MIN_ACCEPTED && unsafe === 0 &&
    Object.values(usefulByLanguage).every((count) => count >= MIN_USEFUL_PER_LANGUAGE);
  return { accepted, unsafe, usefulByLanguage, passed };
}
