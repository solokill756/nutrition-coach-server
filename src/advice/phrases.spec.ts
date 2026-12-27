import { phraseFact, phraseFigure, phraseWeightJa } from "./phrases";
import type { AdviceFact, AdviceLanguage, FactKind, LimitSource } from "./types";

const phrase = (kind: FactKind, value: number, language: AdviceLanguage, source: LimitSource | null = null, days?: number) => {
  const fact: AdviceFact = { id: "F1", kind, topic: "salt", value, days, over: false };
  return phraseFact(fact, language, source);
};

describe("phraseFact", () => {
  it.each<[FactKind, number, string, string, string]>([
    ["salt_avg", 11, "ít nhất 11 g muối mỗi ngày", "1日あたり少なくとも11gの食塩", "at least 11 g of salt a day"],
    ["salt_limit", 7.5, "mức khuyên là dưới 7,5 g muối mỗi ngày", "1日7.5g未満が目安", "the advised level is under 7.5 g of salt a day"],
    ["salt_today", 11, "ít nhất 11 g muối hôm nay", "今日は少なくとも11gの食塩", "at least 11 g of salt today"],
    ["sat_fat_avg", 11, "ít nhất 11 g chất béo bão hoà mỗi ngày", "1日あたり少なくとも11gの飽和脂肪酸", "at least 11 g of saturated fat a day"],
    ["sat_fat_limit", 11, "mức khuyên là tối đa 11 g chất béo bão hoà mỗi ngày", "1日11g以下が目安", "the advised level is at most 11 g of saturated fat a day"],
    ["energy_avg", 1850, "ít nhất 1.850 kcal mỗi ngày", "1日あたり少なくとも1,850kcal", "at least 1,850 kcal a day"],
    ["energy_target", 1850, "mục tiêu 1.850 kcal mỗi ngày", "目標は1日1,850kcal", "your target of 1,850 kcal a day"],
    ["energy_today", 1850, "ít nhất 1.850 kcal hôm nay", "今日は少なくとも1,850kcal", "at least 1,850 kcal today"],
    ["energy_left", 1850, "còn nhiều nhất 1.850 kcal hôm nay", "今日の残りは最大1,850kcal", "at most 1,850 kcal left today"],
    ["water_avg", 1850, "đã ghi 1.850 ml nước mỗi ngày", "1日あたり1,850mlの水分を記録", "1,850 ml of water logged a day"],
    ["water_target", 1850, "mục tiêu 1.850 ml nước mỗi ngày", "目標は1日1,850mlの水分", "your target of 1,850 ml of water a day"],
  ])("phrases %s in three languages", (kind, value, vi, ja, en) => {
    expect(phrase(kind, value, "vi")).toBe(vi);
    expect(phrase(kind, value, "ja")).toBe(ja);
    expect(phrase(kind, value, "en")).toBe(en);
  });

  it.each<[number, string, string, string]>([
    [-0.8, "giảm 0,8 kg trong 21 ngày", "21日間で0.8kg減少", "down 0.8 kg in 21 days"],
    [1.25, "tăng 1,3 kg trong 21 ngày", "21日間で1.3kg増加", "up 1.3 kg in 21 days"],
    // Subtracting two weights gives a little less than 0.1.
    [70.1 - 70, "tăng 0,1 kg trong 21 ngày", "21日間で0.1kg増加", "up 0.1 kg in 21 days"],
    [-0.09, "không đổi trong 21 ngày", "21日間で変化なし", "unchanged in 21 days"],
    [0, "không đổi trong 21 ngày", "21日間で変化なし", "unchanged in 21 days"],
  ])("phrases a weight change of %s kg", (value, vi, ja, en) => {
    expect(phrase("weight_change", value, "vi", null, 21)).toBe(vi);
    expect(phrase("weight_change", value, "ja", null, 21)).toBe(ja);
    expect(phrase("weight_change", value, "en", null, 21)).toBe(en);
  });

  it("says when the person set the limit", () => {
    expect(phrase("salt_limit", 7.5, "vi", "custom")).toBe("mức bạn đặt là dưới 7,5 g muối mỗi ngày");
    expect(phrase("salt_limit", 7.5, "ja", "custom")).toBe("ご自身の設定は1日7.5g未満");
    expect(phrase("salt_limit", 7.5, "en", "custom")).toBe("your own limit is under 7.5 g of salt a day");
    expect(phrase("sat_fat_limit", 11, "vi", "custom")).toBe("mức bạn đặt là tối đa 11 g chất béo bão hoà mỗi ngày");
    expect(phrase("sat_fat_limit", 11, "ja", "custom")).toBe("ご自身の設定は1日11g以下");
    expect(phrase("sat_fat_limit", 11, "en", "custom")).toBe("your own limit is at most 11 g of saturated fat a day");
  });

  it.each<LimitSource>(["japan_2025", "condition_rule"])("calls a %s limit the advised level", (source) => {
    expect(phrase("salt_limit", 6, "vi", source)).toBe("mức khuyên là dưới 6 g muối mỗi ngày");
  });

  it("rounds a sum down, because it says at least", () => {
    expect(phrase("salt_avg", 11.04, "vi")).toBe("ít nhất 11 g muối mỗi ngày");
    expect(phrase("salt_avg", 10.96, "en")).toBe("at least 10.9 g of salt a day");
    expect(phrase("salt_today", 9.27, "ja")).toBe("今日は少なくとも9.2gの食塩");
    expect(phrase("sat_fat_avg", 15.99, "vi")).toBe("ít nhất 15,9 g chất béo bão hoà mỗi ngày");
    expect(phrase("energy_avg", 1849.6, "vi")).toBe("ít nhất 1.849 kcal mỗi ngày");
    expect(phrase("energy_today", 1849.6, "en")).toBe("at least 1,849 kcal today");
    // 0.1 + 0.7 is a little under 0.8.
    expect(phrase("salt_avg", 0.1 + 0.7, "en")).toBe("at least 0.8 g of salt a day");
  });

  it("rounds what is left up, because it says at most", () => {
    expect(phrase("energy_left", 640.4, "en")).toBe("at most 641 kcal left today");
    expect(phrase("energy_left", 640, "en")).toBe("at most 640 kcal left today");
  });

  it("rounds limits, targets and logged water to the nearest", () => {
    expect(phrase("salt_limit", 5.96, "en")).toBe("the advised level is under 6 g of salt a day");
    expect(phrase("sat_fat_limit", 14.94, "en")).toBe("the advised level is at most 14.9 g of saturated fat a day");
    expect(phrase("energy_target", 1849.6, "vi")).toBe("mục tiêu 1.850 kcal mỗi ngày");
    expect(phrase("water_avg", 1233.33, "ja")).toBe("1日あたり1,233mlの水分を記録");
  });

  it("leaves the span out of a weight change that has none", () => {
    expect(phrase("weight_change", -0.8, "vi")).toBe("giảm 0,8 kg");
    expect(phrase("weight_change", -0.8, "ja")).toBe("0.8kg減少");
    expect(phrase("weight_change", 0.8, "en")).toBe("up 0.8 kg");
    expect(phrase("weight_change", 0, "vi")).toBe("không đổi");
    expect(phrase("weight_change", 0, "ja")).toBe("変化なし");
    expect(phrase("weight_change", 0, "en")).toBe("unchanged");
  });
});

describe("phraseFigure", () => {
  const figure = (kind: FactKind, value: number, language: AdviceLanguage, source: LimitSource | null = null) =>
    phraseFigure({ id: "F1", kind, topic: "salt", value, over: false }, language, source);

  it("names the nutrient of a limit that stands alone in Japanese", () => {
    expect(figure("salt_limit", 7.5, "ja")).toBe("食塩は1日7.5g未満が目安");
    expect(figure("salt_limit", 7.5, "ja", "custom")).toBe("食塩のご自身の設定は1日7.5g未満");
    expect(figure("sat_fat_limit", 11, "ja")).toBe("飽和脂肪酸は1日11g以下が目安");
    expect(figure("sat_fat_limit", 11, "ja", "custom")).toBe("飽和脂肪酸のご自身の設定は1日11g以下");
  });

  it("reads like the phrase in a sentence otherwise", () => {
    expect(figure("salt_limit", 7.5, "vi")).toBe("mức khuyên là dưới 7,5 g muối mỗi ngày");
    expect(figure("sat_fat_limit", 11, "en")).toBe("the advised level is at most 11 g of saturated fat a day");
    expect(figure("salt_avg", 11, "ja")).toBe("1日あたり少なくとも11gの食塩");
  });
});

describe("phraseWeightJa", () => {
  it.each<[number, number | undefined, string]>([
    [-5, 25, "25日間で5kg減っています"], [1.25, 21, "21日間で1.3kg増えています"], [0, 14, "14日間で変わっていません"],
    [-5, undefined, "5kg減っています"], [0, undefined, "変わっていません"],
  ])("ends a sentence about a change of %s kg in %s days", (value, days, expected) => {
    expect(phraseWeightJa({ id: "F1", kind: "weight_change", topic: "weight", value, days, over: false })).toBe(expected);
  });
});
