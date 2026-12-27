import type { AdviceFact, AdviceLanguage, FactKind, LimitSource } from "./types";

const LOCALES: Record<AdviceLanguage, string> = { vi: "vi-VN", ja: "ja-JP", en: "en-US" };
// Below this the scale shows no change. The margin covers what subtracting two weights loses (70.1 - 70 < 0.1).
const SMALLEST_WEIGHT_CHANGE_KG = 0.1 - 1e-9;

// Sums are phrased "at least" and what is left "at most", so rounding must not make either claim untrue.
const ROUNDING: Partial<Record<FactKind, (value: number) => number>> = {
  salt_avg: Math.floor,
  salt_today: Math.floor,
  sat_fat_avg: Math.floor,
  energy_avg: Math.floor,
  energy_today: Math.floor,
  energy_left: Math.ceil,
};

function roundFor(kind: FactKind, value: number, decimals: number): number {
  const scale = 10 ** decimals;
  // The first rounding drops float noise, so that 0.1 + 0.7 stays 0.8.
  return (ROUNDING[kind] ?? Math.round)(Number((value * scale).toFixed(6))) / scale;
}

/**
 * The words of a figure that stands alone. The Japanese words for a limit do not say what is limited, because the
 * sentence around them does.
 */
export function phraseFigure(fact: AdviceFact, language: AdviceLanguage, limitSource: LimitSource | null): string {
  const phrase = phraseFact(fact, language, limitSource);
  const nutrient = fact.kind === "salt_limit" ? "食塩" : fact.kind === "sat_fat_limit" ? "飽和脂肪酸" : null;
  if (language !== "ja" || !nutrient) return phrase;
  return `${nutrient}${limitSource === "custom" ? "の" : "は"}${phrase}`;
}

/** A weight change as the end of a sentence about 体重. */
export function phraseWeightJa({ value, days }: AdviceFact): string {
  const span = days === undefined ? "" : `${days}日間で`;
  if (Math.abs(value) < SMALLEST_WEIGHT_CHANGE_KG) return `${span}変わっていません`;
  const kg = new Intl.NumberFormat(LOCALES.ja).format(roundFor("weight_change", Math.abs(value), 1));
  return `${span}${kg}kg${value < 0 ? "減って" : "増えて"}います`;
}

/** The words the app puts in place of a figure's code. `limitSource` only matters for the two limits. */
export function phraseFact(fact: AdviceFact, language: AdviceLanguage, limitSource: LimitSource | null): string {
  const format = (value: number, decimals: number) =>
    new Intl.NumberFormat(LOCALES[language]).format(roundFor(fact.kind, value, decimals));
  const grams = format(fact.value, 1);
  const whole = format(fact.value, 0);
  const own = limitSource === "custom";
  const pick = (vi: string, ja: string, en: string) => ({ vi, ja, en })[language];

  switch (fact.kind) {
    case "salt_avg":
      return pick(`ít nhất ${grams} g muối mỗi ngày`, `1日あたり少なくとも${grams}gの食塩`, `at least ${grams} g of salt a day`);
    case "salt_limit":
      return pick(
        `${own ? "mức bạn đặt" : "mức khuyên"} là dưới ${grams} g muối mỗi ngày`,
        own ? `ご自身の設定は1日${grams}g未満` : `1日${grams}g未満が目安`,
        `${own ? "your own limit is" : "the advised level is"} under ${grams} g of salt a day`,
      );
    case "salt_today":
      return pick(`ít nhất ${grams} g muối hôm nay`, `今日は少なくとも${grams}gの食塩`, `at least ${grams} g of salt today`);
    case "sat_fat_avg":
      return pick(
        `ít nhất ${grams} g chất béo bão hoà mỗi ngày`,
        `1日あたり少なくとも${grams}gの飽和脂肪酸`,
        `at least ${grams} g of saturated fat a day`,
      );
    case "sat_fat_limit":
      return pick(
        `${own ? "mức bạn đặt" : "mức khuyên"} là tối đa ${grams} g chất béo bão hoà mỗi ngày`,
        own ? `ご自身の設定は1日${grams}g以下` : `1日${grams}g以下が目安`,
        `${own ? "your own limit is" : "the advised level is"} at most ${grams} g of saturated fat a day`,
      );
    case "energy_avg":
      return pick(`ít nhất ${whole} kcal mỗi ngày`, `1日あたり少なくとも${whole}kcal`, `at least ${whole} kcal a day`);
    case "energy_target":
      return pick(`mục tiêu ${whole} kcal mỗi ngày`, `目標は1日${whole}kcal`, `your target of ${whole} kcal a day`);
    case "energy_today":
      return pick(`ít nhất ${whole} kcal hôm nay`, `今日は少なくとも${whole}kcal`, `at least ${whole} kcal today`);
    case "energy_left":
      return pick(`còn nhiều nhất ${whole} kcal hôm nay`, `今日の残りは最大${whole}kcal`, `at most ${whole} kcal left today`);
    case "weight_change": {
      const { days } = fact;
      const span = days === undefined ? "" : pick(` trong ${days} ngày`, `${days}日間で`, ` in ${days} days`);
      if (Math.abs(fact.value) < SMALLEST_WEIGHT_CHANGE_KG) {
        return pick(`không đổi${span}`, `${span}変化なし`, `unchanged${span}`);
      }
      const kg = format(Math.abs(fact.value), 1);
      const down = fact.value < 0;
      return pick(
        `${down ? "giảm" : "tăng"} ${kg} kg${span}`,
        `${span}${kg}kg${down ? "減少" : "増加"}`,
        `${down ? "down" : "up"} ${kg} kg${span}`,
      );
    }
    case "water_avg":
      return pick(`đã ghi ${whole} ml nước mỗi ngày`, `1日あたり${whole}mlの水分を記録`, `${whole} ml of water logged a day`);
    case "water_target":
      return pick(`mục tiêu ${whole} ml nước mỗi ngày`, `目標は1日${whole}mlの水分`, `your target of ${whole} ml of water a day`);
  }
}
