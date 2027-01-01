import type { ShopItemRole, ShopItemStyle } from "../meal-suggestion/shop-items/types";

export type AllergenKey = "shrimp" | "crab" | "walnut" | "wheat" | "buckwheat" | "egg" | "milk" | "peanut"
  | "cashew" | "soy" | "sesame" | "fish" | "mollusc" | "barley_rye" | "other_nut";

export type AllergenHit = { key: AllergenKey; evidence: string; level: "contains" | "may_contain" };

export type AllergyStatus = "contains" | "may_contain" | "not_seen" | "unchecked";

export type AllergyCheck = {
  label: string; status: AllergyStatus; hits: AllergenHit[];
  optionalOnLabels: boolean; // Japan does not require at least one allergen of the group to be labelled
  cashewNote: boolean;
};

export type LabelBasis = {
  kind: "package" | "serving" | "100g" | "100ml";
  servingAmount: number | null; servingsPerPackage: number | null;
  packageAmount: number | null; amountUnit: "g" | "ml" | null;
};

export type LabelNutrients = Record<
  "calories" | "proteinG" | "fatG" | "carbsG" | "saltG" | "sugarsG" | "fiberG" | "saturatedFatG", number | null>;

export type LabelReading = {
  nameJa: string; nameVi: string; nameEn: string; brand: string;
  basis: LabelBasis; nutrients: LabelNutrients; estimated: boolean;
  ingredientsJa: string; ingredientsVi: string; ingredientsEn: string;
  allergens: AllergenHit[]; ingredientsComplete: boolean;
};

// What the food is in a meal, used to suggest meals.
export type FoodKind = { role: ShopItemRole; style: ShopItemStyle; hasVegetables: boolean };
/** The person does not want the food suggested. Null, in its place, means that there is no answer yet. */
export type RefusedKind = { role: "none"; style: "other"; hasVegetables: false; by: "person" };
export type SavedKind = (FoodKind & { by: "ai" | "person" }) | RefusedKind;
/** What a person may choose: with the role "none" the other two fields mean nothing. */
export type ChosenKind = Omit<FoodKind, "role"> & { role: SavedKind["role"] };
/** A reading of photos, with the AI's guess of the kind. */
export type ReadLabel = LabelReading & { kind: FoodKind | null };

export type SavedLabel = LabelReading & { ingredientsConfirmed: boolean };
