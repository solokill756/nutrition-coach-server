export type AdviceLanguage = "vi" | "ja" | "en";
export type AdviceTopic = "salt" | "saturated_fat" | "energy" | "weight" | "water" | "habit";

export type AdviceProfile = {
  age: number | null;
  sex: string | null;
  heightCm: number | null;
  weightKg: number | null;
  conditions: string[];
  allergies: string[];
};

export type AdviceGate = {
  mode: "advice" | "figures_only";
  aiAllowed: boolean;
  topics: AdviceTopic[];
  blockEatLess: boolean;
};

export type FactKind =
  | "salt_avg"
  | "salt_limit"
  | "salt_today"
  | "sat_fat_avg"
  | "sat_fat_limit"
  | "energy_avg"
  | "energy_target"
  | "energy_today"
  | "energy_left"
  | "weight_change"
  | "water_avg"
  | "water_target";

/** Where a limit comes from, shown on the "Why?" screen. */
export type LimitSource = "japan_2025" | "condition_rule" | "custom";

/** One figure the app computed. `id` is the code ("F1") the AI writes instead of the number. */
export type AdviceFact = { id: string; kind: FactKind; topic: AdviceTopic; value: number; days?: number; over: boolean };

/**
 * One logged food. `id` is the code ("M1") the AI writes instead of the name.
 * Amounts are for one diary entry, averaged. They are minimums ("at least"): a saved meal may miss an amount
 * inside. null: not known.
 */
export type AdviceFood = {
  id: string;
  name: Record<AdviceLanguage, string>;
  calories: number;
  saltG: number | null;
  saturatedFatG: number | null;
  times: number;
  /** What this food added most of, among everything logged on the averaged days. */
  topFor: ("salt" | "saturated_fat" | "energy")[];
};

export type AdviceData = {
  profile: AdviceProfile;
  ageGroup: "18-29" | "30-49" | "50-64" | "65-74" | "75+" | null;
  fullDays: number;
  facts: AdviceFact[];
  foods: AdviceFood[];
  /** Every name in the diary of the days that foods come from, also of foods not in `foods`. */
  loggedNames: Record<AdviceLanguage, string[]>;
  /** `fastLoss`: 5 % of the body weight or more was lost within the days that weights come from. */
  weighIns: { fastLoss: boolean; today: boolean };
  coverage: { salt: number | null; saturatedFat: number | null };
  limitSource: { salt: LimitSource; saturatedFat: LimitSource };
  diaryKey: string;
  profileKey: string;
};
