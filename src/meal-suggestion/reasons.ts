import type { Language, ShopItemStyle } from "./shop-items/types";
import type { FactKind, MealOption, SuggestionFact } from "./types";

type Sentence = (fact: SuggestionFact) => string;

const STYLE_WORDS: Record<Language, Record<Exclude<ShopItemStyle, "other">, string>> = {
  vi: { rice: "cơm", bread: "bánh mì", noodle: "mì" },
  ja: { rice: "ご飯もの", bread: "パン", noodle: "麺" },
  en: { rice: "rice", bread: "bread", noodle: "noodles" },
};
// Only a fact with one of these styles is made.
const styleWord = (language: Language, { style }: SuggestionFact) =>
  STYLE_WORDS[language][style as Exclude<ShopItemStyle, "other">];

/** A sentence with a part that names the food, left out when there is no name. */
const naming = (language: Language, sentence: (food: (part: (name: string) => string) => string) => string): Sentence =>
  ({ foodName }) => {
    const name = foodName?.[language];
    return sentence((part) => (name?.trim() ? part(name) : ""));
  };

const SENTENCES: Record<FactKind, Record<Language, Sentence>> = {
  salt_high: {
    vi: naming("vi", (food) =>
      `Mấy hôm nay bạn ăn hơi mặn${food((name) => `, nhiều nhất là từ ${name}`)}. Bữa này không vượt phần muối của bữa.`),
    ja: naming("ja", (food) =>
      `ここ数日、塩分が少し多めです。${food((name) => `いちばん多かったのは「${name}」です。`)}この食事は一食分の塩分の目安に収まっています。`),
    en: naming("en", (food) =>
      `You have been eating a little salty lately${food((name) => `, mostly from ${name}`)}. This meal stays within the salt for one meal.`),
  },
  saturated_fat_high: {
    vi: naming("vi", (food) =>
      `Mấy hôm nay bạn ăn hơi nhiều béo bão hoà${food((name) => `, nhiều nhất là từ ${name}`)}. Bữa này không vượt phần của bữa.`),
    ja: naming("ja", (food) =>
      `ここ数日、飽和脂肪酸が少し多めです。${food((name) => `いちばん多かったのは「${name}」です。`)}この食事は一食分の目安に収まっています。`),
    en: naming("en", (food) =>
      `You have been eating a little more saturated fat lately${food((name) => `, mostly from ${name}`)}. This meal stays within the amount for one meal.`),
  },
  style_repeated: {
    vi: (fact) => `Mấy bữa gần đây bạn hay ăn ${styleWord("vi", fact)}, nên lần này mình chọn món khác kiểu.`,
    ja: (fact) => `最近${styleWord("ja", fact)}が続いたので、今回は違う種類にしました。`,
    en: (fact) => `You often had ${styleWord("en", fact)} recently, so this is something different.`,
  },
  most_protein: {
    vi: () => "Trong các bữa gợi ý, bữa này nhiều đạm nhất.",
    ja: () => "おすすめの中で、たんぱく質がいちばん多い食事です。",
    en: () => "Of the suggested meals, this one has the most protein.",
  },
  least_salt: {
    vi: () => "Trong các bữa gợi ý, bữa này ít muối nhất.",
    ja: () => "おすすめの中で、塩分がいちばん少ない食事です。",
    en: () => "Of the suggested meals, this one has the least salt.",
  },
  balanced: {
    vi: () => "Bữa này có đủ tinh bột, đạm và rau.",
    ja: () => "主食、たんぱく質、野菜がそろった食事です。",
    en: () => "This meal has a staple, protein and vegetables.",
  },
};

/** True of every suggested meal. */
const NO_FACT: Record<Language, string> = {
  vi: "Bữa này có tinh bột, có đạm và không vượt phần muối của bữa.",
  ja: "主食とたんぱく質があり、一食分の塩分の目安に収まっています。",
  en: "This meal has a staple and protein, and stays within the salt for one meal.",
};

/** The reason the app itself gives for a meal. */
export function appReason(facts: SuggestionFact[], option: MealOption, language: Language): string {
  const ofKind = (kind: FactKind) => facts.find((fact) => fact.kind === kind);
  // The two facts about the last days are told for every meal they are true of, not only for the low ones.
  const fact = ofKind("salt_high")
    ?? (option.totals.saturatedFatG === null ? undefined : ofKind("saturated_fat_high"))
    ?? facts.find(({ mealKeys }) => mealKeys.includes(option.key));
  return fact ? SENTENCES[fact.kind][language](fact) : NO_FACT[language];
}
