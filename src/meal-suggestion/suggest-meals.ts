import { round } from "../advice/advice-amounts";
import {
  buildAdviceData, DEFAULT_TARGET_CALORIES, type DiaryInput, KCAL_PER_FAT_G, resolveLimits, type SuggestDiary,
} from "../advice/advice-facts";
import { hasPressureOrHeartCondition, isFilled } from "../advice/advice-gate";
import type { AdviceProfile } from "../advice/types";
import { conditionKey } from "../nutrition/condition-key";
import { DEFAULT_CONDITION_NUTRIENT_RULES } from "../nutrition/condition-nutrient-rule-seed";
import type { MealSplitsFraction } from "../nutrition/meal-splits";
import { buildMeals, MOST_MEALS, type RankInput, spreadMains } from "./build-meals";
import { summarizeDay } from "./day-diary";
import { buildFacts } from "./facts";
import { brokenRule, type MealNeed, rebuild, toOption } from "./meal-rules";
import { recentStyles } from "./meal-style";
import { type DayLimits, eatenMeals, mealPortion } from "./portion";
import type { MainMeal, ShopItemStyle, SuggestItem } from "./shop-items/types";
import type { MealOption, Pick, SuggestionFact } from "./types";

export type SuggestInput = {
  diary: SuggestDiary;
  items: readonly SuggestItem[];
  meal: MainMeal;
  /** Of the whole day. */
  proteinG: number;
  splits: MealSplitsFraction;
  /** Foods whose figures come from a table, so that a salt of 0 is really 0. */
  measuredFoodIds?: ReadonlySet<number>;
  styleByFoodId?: ReadonlyMap<number, ShopItemStyle>;
  eatenByButton?: ReadonlySet<MainMeal>;
  history?: Omit<RankInput, "recentStyles">;
  /** What was suggested for this meal before. `sameProfile`: nothing but the diary has changed since. */
  stored?: { options: MealOption[]; selectedKey: string; sameProfile: boolean };
};

const NO_HISTORY: Omit<RankInput, "recentStyles"> = { recentMains: new Set(), excludedKeys: new Set() };

/** 6 %, the same for heart disease and high cholesterol. */
const LOW_SATURATED_FAT_SHARE = DEFAULT_CONDITION_NUTRIENT_RULES
  .find((rule) => rule.conditionKey === "heart_disease" && rule.nutrient === "saturatedFat")!.maxAmount! / 100;

const hasCondition = ({ conditions }: AdviceProfile, ...keys: string[]) =>
  conditions.some((label) => keys.includes(conditionKey(label)));
const needsLowSaturatedFat = (profile: AdviceProfile) => hasCondition(profile, "heart_disease", "high_cholesterol");

/**
 * The person's limits for a day. A target that is missing or not usable becomes the default one.
 * The stored saturated fat limit may be missing or looser than the condition needs, so it is capped here, but never
 * when the person set it.
 */
export function dayLimits(diary: DiaryInput, proteinG: number): DayLimits {
  const { targetCalories } = diary;
  const isUsable = targetCalories !== null && Number.isFinite(targetCalories) && targetCalories > 0;
  const calories = isUsable ? targetCalories : DEFAULT_TARGET_CALORIES;
  const { salt, saturatedFat } = resolveLimits(diary, calories);
  const saturatedFatG = needsLowSaturatedFat(diary.profile) && saturatedFat.source !== "custom"
    ? Math.min(saturatedFat.grams, round((calories * LOW_SATURATED_FAT_SHARE) / KCAL_PER_FAT_G, 1))
    : saturatedFat.grams;
  return { calories, proteinG, saltG: salt.grams, saturatedFatG };
}

/** Everything a meal must keep to for this person now. */
function needOf({
  diary, meal, proteinG, splits, measuredFoodIds = new Set(), eatenByButton = new Set(),
}: SuggestInput): MealNeed {
  const { profile, gate } = diary;
  const limits = dayLimits(diary, proteinG);
  const day = summarizeDay(diary.items, diary.todayKey, measuredFoodIds);
  const eaten = eatenMeals(day, limits.calories, splits, eatenByButton);
  return {
    meal,
    portion: mealPortion({ limits, splits, diary: day, meal, eaten, raiseEnergy: gate.blockEatLess }),
    // A blank label declares nothing. An unknown one stays, and bars every food.
    allergies: profile.allergies.filter(isFilled),
    avoidPotassium: hasPressureOrHeartCondition(profile),
    avoidNatto: hasCondition(profile, "heart_disease"),
    needsSaturatedFat: needsLowSaturatedFat(profile),
  };
}

/** The stored meals that are still right with today's foods and limits. */
function stillFitting(options: MealOption[], items: readonly SuggestItem[], need: MealNeed): Pick[][] {
  const byCode = new Map<string, SuggestItem>(items.map((item) => [item.code, item]));
  return options.flatMap((option) => {
    const picks = rebuild(option, byCode);
    return picks && brokenRule(picks, need) === null ? [picks] : [];
  });
}

const keyOf = (picks: Pick[]) => toOption(picks).key;

/**
 * Keeps what the person was shown while nothing but the diary changed and all of it still fits. Otherwise builds again,
 * so that there are as many meals as can be, with the chosen one in front if it still fits.
 */
function chooseMeals(
  { items, stored, history = NO_HISTORY }: SuggestInput, need: MealNeed, styles: ShopItemStyle[],
): Pick[][] {
  const kept = stored ? stillFitting(stored.options, items, need) : [];
  const chosen = kept.find((picks) => keyOf(picks) === stored?.selectedKey);
  if (chosen && stored?.sameProfile && kept.length === stored.options.length) return spreadMains(kept);

  const built = buildMeals(items, need, { ...history, recentStyles: styles });
  if (!chosen) return built;
  const others = built.filter((picks) => keyOf(picks) !== stored?.selectedKey);
  return spreadMains([chosen, ...others]).slice(0, MOST_MEALS);
}

/**
 * Up to ten meals for the next meal of a person who may get suggestions, and what is true of them.
 * Reads no database and changes nothing it is given.
 */
export function suggestMeals(input: SuggestInput): { options: MealOption[]; facts: SuggestionFact[] } {
  const { diary, meal, styleByFoodId = new Map() } = input;
  const need = needOf(input);
  const styles = recentStyles(diary.items, diary.todayKey, meal, styleByFoodId);
  const meals = chooseMeals(input, need, styles);
  return {
    options: meals.map(toOption),
    facts: meals.length ? buildFacts(meals, need, buildAdviceData(diary), styles) : [],
  };
}
