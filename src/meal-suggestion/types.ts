import type { Language, MainMeal, ShopItemStyle, SuggestItem } from "./shop-items/types";

/** One food of a meal being built, with how much of it. */
export type Pick = { item: SuggestItem; servings: 1 | 2 };

export type MealItem = { code: string; servings: 1 | 2 };
export type MealTotals = { calories: number; proteinG: number; saltG: number; saturatedFatG: number | null };
export type MealOption = { key: string; items: MealItem[]; totals: MealTotals }; // key: "code x servings", sorted by code
export type FactKind = "salt_high" | "saturated_fat_high" | "style_repeated" | "most_protein" | "least_salt" | "balanced";
export type SuggestionFact = { id: `R${number}`; kind: FactKind; mealKeys: string[]; foodName: Record<Language, string> | null; style: ShopItemStyle | null };
export type AiReason = { key: string; text: string; factIds: string[]; language: Language };

/** What GET /api/MealSuggestion answers. */
export type MealSuggestionResponse =
  | { state: "off" }
  | { state: "ineligible"; reason: "under_18" | "age_unknown" | "condition" | "allergy" }
  | { state: "done_today" }
  | { state: "none"; meal: MainMeal }
  | {
      state: "meal"; id: number; dateKey: string; meal: MainMeal;
      options: {
        key: string;
        items: { code: string; foodId: number; name: string; nameJa: string; portion: string; servings: 1 | 2; scanned: boolean }[];
        totals: MealTotals; reason: string; reasonBy: "app" | "ai";
      }[]; // 1 to 10 meals
      selectedKey: string;
      notes: { saltUnknown: boolean; saturatedFatUnknown: boolean; checkLabels: boolean };
      ai: { enabled: boolean; consent: boolean | null; canAsk: boolean };
    };
