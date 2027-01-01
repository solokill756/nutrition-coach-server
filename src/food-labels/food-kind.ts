import type { ShopItemRole, ShopItemStyle } from "../meal-suggestion/shop-items/types";
import { parseObject } from "./parse-reading";
import type { FoodKind } from "./types";

export const ROLES: readonly ShopItemRole[] = ["starch", "protein", "vegetable", "fruit_dairy", "soup", "full_meal"];
export const STYLES: readonly ShopItemStyle[] = ["rice", "bread", "noodle", "other"];

const asWord = (value: unknown): string => (typeof value === "string" ? value.trim().toLowerCase() : "");

/** What the food is in a meal, or null when it is not clear enough to use. Never throws. */
export function normalizeKind(value: unknown): FoodKind | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const role = ROLES.find((known) => known === asWord(row.role));
  if (!role) return null;

  // The style is asked only of a food with a staple in it.
  let style: ShopItemStyle | undefined = "other";
  if (role === "starch" || role === "full_meal") style = STYLES.find((known) => known === asWord(row.style));
  if (!style) return null;

  // Vegetables are asked only of a dish that may or may not have them.
  const hasVegetables = role === "soup" || role === "full_meal" ? row.hasVegetables : role === "vegetable";
  if (typeof hasVegetables !== "boolean") return null;

  return { role, style, hasVegetables };
}

/** The guess in the model's answer about a label. */
export function parseKind(answer: string): FoodKind | null {
  return normalizeKind(parseObject(answer).kind);
}
