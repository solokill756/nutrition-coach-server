import { buildMeals } from "../build-meals";
import type { MealNeed } from "../meal-rules";
import { FIXTURE } from "./items";

/** A man's lunch with no history, for tests of what is said about meals. */
export const NAM: MealNeed = {
  meal: "lunch",
  portion: { energy: { min: 472.5, relaxedMin: 378, max: 693 }, proteinG: 44.1, maxSaltG: 2.8, maxSaturatedFatG: 4.9 },
  allergies: [],
  avoidPotassium: false,
  avoidNatto: false,
  needsSaturatedFat: false,
};

/** The ten meals suggested to him. */
export const TEN = buildMeals(FIXTURE, NAM, { recentStyles: [], recentMains: new Set(), excludedKeys: new Set() });
