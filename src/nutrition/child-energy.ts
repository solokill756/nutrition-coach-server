/*
 * Estimated energy requirement under 18, from "Dietary Reference Intakes for Japanese (2025)", chapter on energy:
 * https://www.mhlw.go.jp/content/10904750/001316461.pdf (page numbers are those printed in the report).
 *   basal metabolic reference value (kcal per kg a day) x weight x physical activity level + energy for growth
 *
 * The value per kg holds for a usual body. Above the reference weight it asks for far too much, so there the adult
 * formula takes over, but never with less than at the reference weight.
 */
type Energy = { bmr: number; tdee: number };
type Input = {
  gender: string | null; age: number | null; heightCm: number | null; currentWeightKg: number | null;
  activityLevel: string | null;
};
type BySex = { male: number; female: number };
type Band = {
  /** Last age of the band. */
  to: number;
  /** Table 3, p. 66: basal metabolic reference value per kg of body weight. */
  basalPerKg: BySex;
  /** Table 3, p. 66: reference body weight in kg. */
  weightKg: BySex;
  /** Table 4, p. 67: physical activity level low, normal, high. Under 6 there is only "normal". */
  activity: [low: number, normal: number, high: number];
  /** Table 6, p. 71: energy stored in the tissue gained by growing, kcal a day. */
  growth: BySex;
};

const BANDS: readonly Band[] = [
  {
    to: 2, basalPerKg: { male: 61.0, female: 59.7 }, weightKg: { male: 11.5, female: 11.0 },
    activity: [1.35, 1.35, 1.35], growth: { male: 20, female: 15 },
  },
  {
    to: 5, basalPerKg: { male: 54.8, female: 52.2 }, weightKg: { male: 16.5, female: 16.1 },
    activity: [1.45, 1.45, 1.45], growth: { male: 10, female: 10 },
  },
  {
    to: 7, basalPerKg: { male: 44.3, female: 41.9 }, weightKg: { male: 22.2, female: 21.9 },
    activity: [1.35, 1.55, 1.75], growth: { male: 15, female: 20 },
  },
  {
    to: 9, basalPerKg: { male: 40.8, female: 38.3 }, weightKg: { male: 28.0, female: 27.4 },
    activity: [1.4, 1.6, 1.8], growth: { male: 25, female: 30 },
  },
  {
    to: 11, basalPerKg: { male: 37.4, female: 34.8 }, weightKg: { male: 35.6, female: 36.3 },
    activity: [1.45, 1.65, 1.85], growth: { male: 40, female: 30 },
  },
  {
    to: 14, basalPerKg: { male: 31.0, female: 29.6 }, weightKg: { male: 49.0, female: 47.5 },
    activity: [1.5, 1.7, 1.9], growth: { male: 20, female: 25 },
  },
  {
    to: 17, basalPerKg: { male: 27.0, female: 25.3 }, weightKg: { male: 59.7, female: 51.9 },
    activity: [1.55, 1.75, 1.95], growth: { male: 10, female: 10 },
  },
];

// The report has three levels and the app five. Table 5, p. 68: "low" is sitting for most of the day, and "normal" is
// already sitting work with some walking, housework or light sport. So "light" is normal, and so is a level that was
// never chosen ("beginner" in the database) or is unknown.
const LOW = new Set(["sedentary"]);
const HIGH = new Set(["active", "advanced", "very_active"]);

/**
 * null for an adult, or when the age or the weight is missing. An unknown sex gets the lower (female) figures.
 * `adultFormula` is used above the reference weight only.
 */
export function childEnergy(input: Input, adultFormula: (input: Input) => Energy): Energy | null {
  const { age, currentWeightKg: weight } = input;
  if (!age || age < 1 || !weight) return null;
  const band = BANDS.find(({ to }) => age <= to);
  if (!band) return null;
  const sex = input.gender?.trim().toLowerCase() === "male" ? "male" : "female";
  const activityLevel = (input.activityLevel ?? "").trim().toLowerCase();
  const level = LOW.has(activityLevel) ? 0 : HIGH.has(activityLevel) ? 2 : 1;
  const at = (kg: number): Energy => {
    const basal = band.basalPerKg[sex] * kg;
    return { bmr: Math.round(basal), tdee: Math.round(basal * band.activity[level] + band.growth[sex]) };
  };
  const reference = band.weightKg[sex];
  if (weight <= reference) return at(weight);
  if (!input.heightCm) return at(reference);

  const adult = adultFormula(level === 1 ? { ...input, activityLevel: "moderate" } : input);
  const grown = { bmr: adult.bmr, tdee: adult.tdee + band.growth[sex] };
  const [low, high] = [at(reference), at(weight)];
  if (grown.tdee <= low.tdee) return low;
  return grown.tdee < high.tdee ? grown : high;
}
