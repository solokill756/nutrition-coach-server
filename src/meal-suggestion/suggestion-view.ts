import type { DayDiary } from "./day-diary";
import type { NewSuggestion } from "./meal-suggestion-store.service";
import { appReason } from "./reasons";
import type { Language, MainMeal, SuggestItem } from "./shop-items/types";
import type { MealItem, MealSuggestionResponse } from "./types";

/** What the app shows of a suggestion with at least one meal. `byCode` has every food of its meals. */
export function suggestionView({ id, dateKey, meal, suggestion, day, byCode, hasAllergies, language }: {
  id: number; dateKey: string; meal: MainMeal; suggestion: NewSuggestion; day: DayDiary;
  byCode: ReadonlyMap<string, SuggestItem>; hasAllergies: boolean; language: Language;
}): Extract<MealSuggestionResponse, { state: "meal" }> {
  const { options, facts, selectedKey } = suggestion;
  const itemView = ({ code, servings }: MealItem) => {
    const { foodId, name, portion } = byCode.get(code)!;
    return {
      code, foodId, name: name[language], nameJa: name.ja, portion: portion[language], servings,
      scanned: code.startsWith("SCAN:"),
    };
  };
  return {
    state: "meal", id, dateKey, meal,
    options: options.map((option) => ({
      key: option.key, items: option.items.map(itemView), totals: option.totals,
      reason: appReason(facts, option, language), reasonBy: "app",
    })),
    selectedKey,
    notes: { saltUnknown: day.saltUnknown, saturatedFatUnknown: day.saturatedFatUnknown, checkLabels: hasAllergies },
    ai: { enabled: false, consent: null, canAsk: false },
  };
}
