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
