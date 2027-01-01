import { POTASSIUM_FOODS } from "../../advice/advice-check-words";
import { matcher, toText } from "../../advice/advice-text";
import { allergyGroup, detectAllergens } from "../../food-labels/allergens";
import type { AllergenKey } from "../../food-labels/types";
import { findAllergens } from "../../nutrition/allergen-match";
import type { Language } from "./types";

/** The allergies the profile offers. */
export const ALLERGY_LABELS: readonly string[] = [
  "Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame", "Buckwheat (soba)",
];

const EXTRA_TUBERS = [
  "ばれいしょ", "バレイショ", "馬鈴しょ", "馬鈴藷", "ばれい薯", "バレイ薯", "馬れいしょ", "かんしょ", "カンショ", "甘藷",
  "甘しょ", "薩摩芋", "紫いも", "紫芋", "干しいも", "干し芋", "ほしいも",
];
// Sweet soy sauce, sweet ginger and cane sugar begin like 甘しょ, a sweet potato. 甘しょ糖漬 and the like are the potato.
const LOOK_ALIKES = /甘しょ(?:うゆ|う油|うが|糖(?!漬|液|類|蜜漬))/g;
// Starch made from a tuber is not the tuber.
const TUBER_STARCH = new RegExp(
  `(?:(?:さつま|サツマ|じゃが|ジャガ)(?:いも|イモ|芋)|馬鈴薯|ポテト|${EXTRA_TUBERS.join("|")})(?=でん粉|でんぷん|澱粉|デンプン)`,
  "g",
);
// Without `fine`: that list lets crisps and fries through.
const potassiumFoods = matcher({ latin: POTASSIUM_FOODS.latin, ja: [...POTASSIUM_FOODS.ja, ...EXTRA_TUBERS] });
// Reduced-sodium salt is rich in potassium.
const POTASSIUM_SALT = /塩化(?:カリウム|K)/;

// Natto weakens warfarin. The bacteria of natto (納豆菌) in a list tell of it too.
const NATTO = /納豆|纳豆|なっとう|ナットウ|natto/;
// Brands and translations name it without the word: as fermented soybeans, in either order and with words between, such as
// "small". Miso, soy sauce, tempeh and soy milk are fermented soybeans too, but they are not natto.
const between = (most: number, ...others: string[]) => `(?:(?!${others.join("|")})[^,;()]){0,${most}}`;
const OTHER_EN = ["paste", "sauce", "miso", "milk", "curd", "tempe"];
const OTHER_VI = ["tuong", "miso", "sua", "[sx]ot", "tempe"];
const SOYBEANS_EN = "soya?bean(?!s?(?:paste|curd|milk|drink)|sauce|seasoning)s?";
const SOYBEANS_VI = "d(?:au|o)(?:nanh|tuong)";
const NAMED_AS_NATTO = new RegExp([
  // ひきわり is also cracked wheat.
  "(?:ひき|ヒキ|挽き?)(?:わり|ワリ|割り?)(?![小大]?麦)", "hikiwari",
  // "Soy sauce made from fermented soybeans" is the sauce; "fermented soybeans with soy sauce" is natto.
  `(?<!(?:${[...OTHER_EN, "tempeh"].join("|")})[,(]?(?:made|brewed)?(?:from|of|with)?)(?:${[
    `fermented${between(24, ...OTHER_EN)}${SOYBEANS_EN}`, `${SOYBEANS_EN}[,(]?${between(12, ...OTHER_EN)}fermented`,
  ].join("|")})`,
  `(?<!(?:${[...OTHER_VI, "tempeh", "chua"].join("|")})[,(]?(?:lam)?(?:tu|bang)?)(?:${[
    `${SOYBEANS_VI}[,(]?${between(24, ...OTHER_VI)}[,(]?lenmen`, `lenmentu${between(12, ...OTHER_VI)}${SOYBEANS_VI}`,
  ].join("|")})`,
].join("|"));
/** Without accents, spaces, hyphens, line breaks and unseen characters. Annatto, a colour, is taken out first. */
const bare = (text: string) => text.normalize("NFKD").toLowerCase().replace(/đ/g, "d").replace(/\p{M}+/gu, "")
  .replace(/(?<![a-z])annatto/g, ",").replace(/[\p{Cf}\p{Pd}\s]+/gu, "");

/** Whether any of its names or the ingredient list tells that a food is natto or holds it. */
export function hasNatto(names: string[], ingredientsJa: string): boolean {
  return NATTO.test(bare(ingredientsJa)) || names.map(bare).some((name) => NATTO.test(name) || NAMED_AS_NATTO.test(name));
}

export function namesPotassiumFood(text: string): boolean {
  // A comma in their place keeps the neighbours apart: toText turns brackets and line breaks into nothing.
  const read = text.normalize("NFKC").replace(LOOK_ALIKES, "、").replace(TUBER_STARCH, "、");
  return potassiumFoods(toText(read));
}

/** What an ingredient list tells. A "may contain" notice counts as contained. */
export function readIngredients(text: string): { allergens: AllergenKey[]; potassiumFood: boolean } {
  return {
    allergens: detectAllergens(text).map((hit) => hit.key).sort(),
    potassiumFood: namesPotassiumFood(text) || POTASSIUM_SALT.test(text.normalize("NFKC").replace(/\s+/g, "")),
  };
}

/** What names of one food tell, read both as names and as Japanese ingredient text. */
export function allergensOfTexts(texts: string[]): AllergenKey[] {
  const fromNames = texts.flatMap((text) => findAllergens(text, [...ALLERGY_LABELS])).flatMap(allergyGroup);
  const fromJapanese = texts.flatMap((text) => detectAllergens(text).map((hit) => hit.key));
  return [...new Set([...fromNames, ...fromJapanese])].sort();
}

export function allergensOfNames(name: Record<Language, string>): AllergenKey[] {
  return allergensOfTexts(Object.values(name));
}
