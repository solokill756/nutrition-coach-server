import type { AllergenKey } from "../../food-labels/types";

export type ShopItemRole = "starch" | "protein" | "vegetable" | "fruit_dairy" | "soup" | "full_meal";
export type ShopItemStyle = "rice" | "bread" | "noodle" | "other";
export type MainMeal = "breakfast" | "lunch" | "dinner";
export type Language = "vi" | "ja" | "en";

export type ShopItem = {
  code: `SHOP:${string}`;
  name: Record<Language, string>;
  portion: Record<Language, string>; portionGrams: number;
  nutrients: { calories: number; proteinG: number; fatG: number; carbsG: number; saltG: number; saturatedFatG: number | null };
  allergens: AllergenKey[];
  role: ShopItemRole; style: ShopItemStyle; meals: MainMeal[];
  hasVegetables: boolean; // a soup or a full meal with vegetables counts too
  highPotassium: boolean;
  maxServings: 1 | 2; // 2 only for items such as onigiri
  sources: { ref: string; readOn: string }[]; // URL, "MEXT:<code>" or "PHOTO:<photo name>"; date YYYY-MM-DD
};

// What the meal builder takes: a listed item or a food the user scanned. The builder never reads SHOP_ITEMS itself.
export type SuggestItem = Omit<ShopItem, "code" | "sources" | "portionGrams"> & {
  code: `SHOP:${string}` | `SCAN:${number}`; // SCAN:<Food.Id>
  foodId: number;
  portionGrams: number | null; // a label given per ml or per pack has no grams
  servingSize?: number; // scanned foods only: the amount written to the diary, so that it matches the card
};

/** The label of one real product, typed by hand. */
export type ProductReading = {
  product: string; // the name on the label, only for checking; the app does not show it
  ref: string; readOn: string; // URL or "PHOTO:<photo name>"; YYYY-MM-DD
  basis: "portion" | "100g"; grams: number | null; // grams: the weight of one portion
  calories: number; proteinG: number; fatG: number; carbsG: number; saltG: number; saturatedFatG: number | null;
  // What was read: the ingredients too, a page listing all 28 allergens, or a page listing only the mandatory ones.
  allergensFrom: "ingredients" | "recommended" | "mandatory";
  allergens: AllergenKey[]; potassiumFood: boolean; // copied from scripts/read-ingredients.ts
};

type Described = Pick<ShopItem, "code" | "name" | "portion" | "role" | "style" | "meals" | "hasVegetables" | "maxServings">;
/** A plain food, with its numbers from the MEXT table. */
export type SimpleItem = Described & {
  mext: string; grams: number; addedOn: string;
  contains?: AllergenKey[]; // what such a food usually has, written by hand; [] is looked at and nothing found
  mayHavePotassiumFood?: true; // usually has potatoes or bananas that the names do not tell
};
/** A packaged food, with its numbers from labels. saturatedFatFrom is a MEXT code. */
export type PackagedItem = Described & { readings: ProductReading[]; saturatedFatFrom?: string };
