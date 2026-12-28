import type { LabelBasis } from "./types";

export type PortionInfo = {
  servingSize: number;
  servingUnit: "package" | "serving" | "g" | "ml";
  servingsPerPackage: number | null;
  amountPerServing: number | null;
  amountUnit: "g" | "ml" | null;
};

/** Japanese labels print salt equivalent: sodium in mg = salt in g * 1000 / 2.54. */
export const saltToSodiumMg = (saltG: number): number => (saltG * 1000) / 2.54;

const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

/** One serving is what the label's numbers are given for. Whatever cannot be derived from it stays null. */
export function portionInfo(basis: LabelBasis): PortionInfo {
  const { kind, amountUnit } = basis;
  const packageAmount = positive(basis.packageAmount);

  if (kind === "100g" || kind === "100ml") {
    const unit = kind === "100g" ? "g" : "ml";
    const servingsPerPackage = packageAmount !== null && amountUnit === unit ? packageAmount / 100 : null;
    return { servingSize: 100, servingUnit: unit, servingsPerPackage, amountPerServing: 100, amountUnit: unit };
  }

  const servingAmount = kind === "package" ? packageAmount : positive(basis.servingAmount);
  const calculated = packageAmount !== null && servingAmount !== null ? packageAmount / servingAmount : null;
  const amountPerServing = amountUnit ? servingAmount : null;
  return {
    servingSize: 1,
    servingUnit: kind,
    servingsPerPackage: kind === "package" ? 1 : (positive(basis.servingsPerPackage) ?? calculated),
    amountPerServing,
    amountUnit: amountPerServing === null ? null : amountUnit,
  };
}
