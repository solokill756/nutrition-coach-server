import type { AdviceFact, AdviceLanguage, LimitSource } from "./types";

const LOCALES: Record<AdviceLanguage, string> = { vi: "vi-VN", ja: "ja-JP", en: "en-US" };
// Below this the scale shows no change. The margin covers what subtracting two weights loses (70.1 - 70 < 0.1).
const SMALLEST_WEIGHT_CHANGE_KG = 0.1 - 1e-9;

/** The words the app puts in place of a figure's code. `limitSource` only matters for the two limits. */
export function phraseFact(fact: AdviceFact, language: AdviceLanguage, limitSource: LimitSource | null): string {
  const format = (value: number, decimals: number) =>
    new Intl.NumberFormat(LOCALES[language], { maximumFractionDigits: decimals }).format(value);
  const grams = format(fact.value, 1);
  const whole = format(fact.value, 0);
  const own = limitSource === "custom";
  const pick = (vi: string, ja: string, en: string) => ({ vi, ja, en })[language];

  switch (fact.kind) {
    case "salt_avg":
      return pick(`ít nhất ${grams} g muối mỗi ngày`, `1日あたり少なくとも${grams}gの食塩`, `at least ${grams} g of salt a day`);
    case "salt_limit":
      return pick(
        `${own ? "mức bạn đặt" : "mức nên"} dưới ${grams} g muối mỗi ngày`,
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
        `${own ? "mức bạn đặt" : "mức nên"} tối đa ${grams} g chất béo bão hoà mỗi ngày`,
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
      if (Math.abs(fact.value) < SMALLEST_WEIGHT_CHANGE_KG) {
        return pick(`không đổi trong ${days} ngày`, `${days}日間で変化なし`, `unchanged in ${days} days`);
      }
      const kg = format(Math.abs(fact.value), 1);
      const down = fact.value < 0;
      return pick(
        `${down ? "giảm" : "tăng"} ${kg} kg trong ${days} ngày`,
        `${days}日間で${kg}kg${down ? "減少" : "増加"}`,
        `${down ? "down" : "up"} ${kg} kg in ${days} days`,
      );
    }
    case "water_avg":
      return pick(`đã ghi ${whole} ml nước mỗi ngày`, `1日あたり${whole}mlの水分を記録`, `${whole} ml of water logged a day`);
    case "water_target":
      return pick(`mục tiêu ${whole} ml nước mỗi ngày`, `目標は1日${whole}mlの水分`, `your target of ${whole} ml of water a day`);
  }
}
