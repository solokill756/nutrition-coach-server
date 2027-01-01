import type { FoodLabelEntity } from "../../food-labels/entities/food-label.entity";
import { foodValuesOf, parseFoodName } from "../../food-labels/food-labels.service";
import type { LabelBasis, LabelNutrients, SavedKind, SavedLabel } from "../../food-labels/types";
import type { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { toScannedItem } from "../scanned-item";

const SALMON_ONIGIRI: SavedLabel = {
  nameJa: "鮭おにぎり", nameVi: "Cơm nắm cá hồi", nameEn: "Salmon rice ball", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: 110, amountUnit: "g" },
  nutrients: {
    calories: 250, proteinG: 5, fatG: 2, carbsG: 50, saltG: 1.1, sugarsG: null, fiberG: null, saturatedFatG: 0.3,
  },
  estimated: false,
  ingredientsJa: "塩飯、鮭、海苔", ingredientsVi: "", ingredientsEn: "",
  allergens: [{ key: "fish", evidence: "鮭", level: "contains" }],
  ingredientsComplete: true, ingredientsConfirmed: true,
};

export type ScanChange = Partial<Omit<SavedLabel, "basis" | "nutrients">> & {
  basis?: Partial<LabelBasis>; nutrients?: Partial<LabelNutrients>; kind?: SavedKind;
};
/** A scanned food and its label, as they are saved together. */
export type Scan = { food: FoodNutritionEntity; row: FoodLabelEntity };

/** Food 12: a rice ball with salmon, unless changed. */
export function scan({
  basis, nutrients, kind = { role: "starch", style: "rice", hasVegetables: false, by: "ai" }, ...rest
}: ScanChange = {}): Scan {
  const label: SavedLabel = {
    ...SALMON_ONIGIRI, ...rest,
    basis: { ...SALMON_ONIGIRI.basis, ...basis }, nutrients: { ...SALMON_ONIGIRI.nutrients, ...nutrients },
  };
  // Postgres gives a bigint as text.
  const food = { id: "12", ...foodValuesOf(label), foodName: parseFoodName(label) };
  const row = { foodId: "12", barcode: null, source: "ai", label, kind, scannedAt: new Date("2026-12-20T03:00:00Z") };
  return { food, row } as unknown as Scan;
}

/** The foods of one person who scanned these, read anew each time, so a test may change them as it goes. */
export const scannedFoods = (scans: Scan[]) => ({
  forUser: async (_userId: number, allergies: string[]) =>
    scans.flatMap(({ food, row }) => toScannedItem(food, row, allergies) ?? []),
});
