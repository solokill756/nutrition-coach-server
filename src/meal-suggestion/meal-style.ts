import type { DiaryEntry } from "../advice/advice-facts";
import { shiftDayKey } from "../advice/advice-amounts";
import { jaPattern, latinPattern } from "../advice/advice-text";
import type { MainMeal, ShopItemStyle } from "./shop-items/types";

const MEALS: MainMeal[] = ["breakfast", "lunch", "dinner"];
const MOST_RECENT_MEALS = 3;

type StyleWords = { style: ShopItemStyle; latin: RegExp; ja: RegExp };
const words = (style: ShopItemStyle, latin: string[], ja: string[]): StyleWords =>
  ({ style, latin: latinPattern(latin, "u"), ja: jaPattern(ja, "u") });

// Looked through in this order: "bánh mì" is bread although "mì" is a noodle, and so is 焼きそばパン.
const STYLES = [
  // Not bread: ジャパン (Japan), シャンパン (champagne), パンプキン (pumpkin), パンナコッタ (panna cotta), パン粉 (breadcrumbs),
  // パンチ (punch) and パンチェッタ (pancetta). After bread, チーズ (cheese), チキン (chicken) and チョコ (chocolate) may follow.
  words("bread", ["bánh mì", "sandwich(?:es)?", "breads?", "toast"],
    ["(?<!ジャ|シャン)パン(?!プキン|ナコッタ|粉|チ(?!ーズ|キン|ョコ))", "サンド", "トースト"]),
  // Not noodles: bột mì (flour), lúa mì (wheat), そば茶 (buckwheat tea) and そば粉 (buckwheat flour).
  words("noodle", ["(?<!(?:bột|lúa)\\s+)mì", "phở", "bún", "miến", "noodles?", "pasta", "spaghetti", "udon", "soba", "ramen"],
    ["うどん", "そば(?!茶|粉)", "ラーメン", "麺", "パスタ"]),
  words("rice", ["cơm", "rice", "onigiri"], ["ご飯", "ごはん", "おにぎり", "丼"]),
];

/** The style a food's name tells, or null. */
export function styleOfName(name: string): ShopItemStyle | null {
  // Composes decomposed Vietnamese and widens half-width kana.
  const plain = name.normalize("NFKC").toLowerCase();
  return STYLES.find(({ latin, ja }) => latin.test(plain) || ja.test(plain))?.style ?? null;
}

/** The styles of the last logged meals before this one, back to yesterday's breakfast, newest first. */
export function recentStyles(
  entries: DiaryEntry[], todayKey: string, meal: MainMeal, styleByFoodId: ReadonlyMap<number, ShopItemStyle>,
): ShopItemStyle[] {
  const yesterday = shiftDayKey(todayKey, -1);
  const earlier = [
    ...MEALS.slice(0, MEALS.indexOf(meal)).reverse().map((slot) => ({ day: todayKey, slot })),
    ...[...MEALS].reverse().map((slot) => ({ day: yesterday, slot })),
  ];
  const styleOf = ({ foodId, name }: DiaryEntry) =>
    (foodId === null ? undefined : styleByFoodId.get(foodId)) ?? styleOfName(name);

  return earlier
    // A line without energy, such as water, is not a meal.
    .map(({ day, slot }) => entries.filter((entry) => entry.dayKey === day && entry.meal === slot && entry.calories > 0))
    .filter((logged) => logged.length > 0)
    .slice(0, MOST_RECENT_MEALS)
    .flatMap((logged) => {
      const style = [...logged].sort((a, b) => b.calories - a.calories)
        .map(styleOf).find((found) => found !== null && found !== "other");
      return style ? [style] : [];
    });
}
