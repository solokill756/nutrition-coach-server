import { advice, CUP_NOODLES, fattyDays, saltyDays } from "./__fixtures__/advice";
import { pick } from "./__fixtures__/items";
import { NAM, TEN } from "./__fixtures__/meals";
import { buildFacts } from "./facts";
import { toOption } from "./meal-rules";
import { appReason } from "./reasons";
import type { Language, ShopItemStyle } from "./shop-items/types";
import type { FactKind, Pick, SuggestionFact } from "./types";

const LANGUAGES: Language[] = ["vi", "ja", "en"];
const NONE: Record<Language, string> = {
  vi: "Bữa này có tinh bột, có đạm và không vượt phần muối của bữa.",
  ja: "主食とたんぱく質があり、一食分の塩分の目安に収まっています。",
  en: "This meal has a staple and protein, and stays within the salt for one meal.",
};

// A meal whose saturated fat is known.
const option = toOption(TEN[1]);
const fact = (kind: FactKind, changes: Partial<SuggestionFact> = {}): SuggestionFact =>
  ({ id: "R1", kind, mealKeys: [option.key], foodName: null, style: null, ...changes });
const said = (facts: SuggestionFact[], meal = option) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, appReason(facts, meal, language)]));

it("tells everyone about salty days, also without AI and for a meal that is not low in salt", () => {
  const facts = buildFacts(TEN, NAM, saltyDays(), []);

  for (const picks of [TEN[0], TEN[4]]) {
    expect(said(facts, toOption(picks))).toEqual({
      vi: "Mấy hôm nay bạn ăn hơi mặn, nhiều nhất là từ Mì ly. Bữa này không vượt phần muối của bữa.",
      ja: "ここ数日、塩分が少し多めです。いちばん多かったのは「カップ麺」です。この食事は一食分の塩分の目安に収まっています。",
      en: "You have been eating a little salty lately, mostly from Cup noodles. This meal stays within the salt for one meal.",
    });
  }
});

it("tells of saturated fat for every meal whose figure is known", () => {
  const facts = buildFacts(TEN, NAM, fattyDays(), []);

  expect(said(facts)).toEqual({
    vi: "Mấy hôm nay bạn ăn hơi nhiều béo bão hoà, nhiều nhất là từ Mì ly. Bữa này không vượt phần của bữa.",
    ja: "ここ数日、飽和脂肪酸が少し多めです。いちばん多かったのは「カップ麺」です。この食事は一食分の目安に収まっています。",
    en: "You have been eating a little more saturated fat lately, mostly from Cup noodles. This meal stays within the amount for one meal.",
  });
  const unknown = toOption([pick("rice-150"), pick("tuna-egg-salad")]);
  expect(said([fact("saturated_fat_high", { mealKeys: [] })], unknown)).toEqual(NONE);
});

it("leaves out the food when it has no name", () => {
  expect(said([fact("salt_high")])).toEqual({
    vi: "Mấy hôm nay bạn ăn hơi mặn. Bữa này không vượt phần muối của bữa.",
    ja: "ここ数日、塩分が少し多めです。この食事は一食分の塩分の目安に収まっています。",
    en: "You have been eating a little salty lately. This meal stays within the salt for one meal.",
  });
  expect(said([fact("saturated_fat_high", { foodName: { vi: " ", ja: "", en: "" } })])).toEqual({
    vi: "Mấy hôm nay bạn ăn hơi nhiều béo bão hoà. Bữa này không vượt phần của bữa.",
    ja: "ここ数日、飽和脂肪酸が少し多めです。この食事は一食分の目安に収まっています。",
    en: "You have been eating a little more saturated fat lately. This meal stays within the amount for one meal.",
  });
});

it("names no food the person is allergic to", () => {
  // The food that added most is not among the foods that may be named, so none is marked as the top one.
  const data = advice({ facts: saltyDays().facts, foods: saltyDays().foods.map((food) => ({ ...food, topFor: [] })) });
  const facts = buildFacts(TEN, NAM, data, []);

  expect(facts[0]).toMatchObject({ kind: "salt_high", foodName: null });
  expect(appReason(facts, option, "vi")).toBe("Mấy hôm nay bạn ăn hơi mặn. Bữa này không vượt phần muối của bữa.");
});

it("puts a food name into the sentence as it is", () => {
  const name = "Súp $& {food}";

  expect(appReason([fact("salt_high", { foodName: { vi: name, ja: name, en: name } })], option, "en"))
    .toContain(`mostly from ${name}. This meal`);
});

it.each<[ShopItemStyle, string, string, string]>([
  ["rice", "cơm", "ご飯もの", "rice"],
  ["bread", "bánh mì", "パン", "bread"],
  ["noodle", "mì", "麺", "noodles"],
])("says that %s was had often", (style, vi, ja, en) => {
  expect(said([fact("style_repeated", { style })])).toEqual({
    vi: `Mấy bữa gần đây bạn hay ăn ${vi}, nên lần này mình chọn món khác kiểu.`,
    ja: `最近${ja}が続いたので、今回は違う種類にしました。`,
    en: `You often had ${en} recently, so this is something different.`,
  });
});

it.each<[FactKind, string, string, string]>([
  ["most_protein", "Trong các bữa gợi ý, bữa này nhiều đạm nhất.",
    "おすすめの中で、たんぱく質がいちばん多い食事です。", "Of the suggested meals, this one has the most protein."],
  ["least_salt", "Trong các bữa gợi ý, bữa này ít muối nhất.",
    "おすすめの中で、塩分がいちばん少ない食事です。", "Of the suggested meals, this one has the least salt."],
  ["balanced", "Bữa này có đủ tinh bột, đạm và rau.",
    "主食、たんぱく質、野菜がそろった食事です。", "This meal has a staple, protein and vegetables."],
])("says %s of its meal only", (kind, vi, ja, en) => {
  expect(said([fact(kind)])).toEqual({ vi, ja, en });
  expect(said([fact(kind, { mealKeys: [toOption(TEN[0]).key] })])).toEqual(NONE);
});

it("takes the first fact that holds for the meal", () => {
  const other = fact("style_repeated", { mealKeys: [], style: "rice" });

  expect(appReason([other, fact("most_protein"), fact("balanced")], option, "en"))
    .toBe("Of the suggested meals, this one has the most protein.");
});

it("calls a breakfast without vegetables not balanced", () => {
  const meal: Pick[] = [pick("onigiri-salmon"), pick("tofu-150")];
  const facts = buildFacts([meal], { ...NAM, meal: "breakfast" }, advice(), []);

  expect(facts).toEqual([]);
  expect(said(facts, toOption(meal))).toEqual(NONE);
});

it("has every reason in three languages, without a figure, a disease or the word safe", () => {
  const facts = [
    fact("salt_high"), fact("saturated_fat_high"), fact("most_protein"), fact("least_salt"), fact("balanced"),
    ...(["rice", "bread", "noodle"] as const).map((style) => fact("style_repeated", { style })),
  ];
  const sentences = [...facts.map((one) => said([one])), said([])].flatMap((byLanguage) => Object.values(byLanguage));

  expect(new Set(sentences).size).toBe(27);
  for (const sentence of sentences) {
    expect(sentence).not.toMatch(/\d|bệnh|thuốc|an toàn|bỏ bữa|病|薬|安全|安心|disease|medicine|safe|skip/i);
  }
});
