import type { LabelBasis } from "./types";
import { portionInfo, saltToSodiumMg } from "./units";

const basis = (over: object) => ({ kind: "serving", servingAmount: null, servingsPerPackage: null,
  packageAmount: null, amountUnit: null, ...over }) as LabelBasis;

describe("saltToSodiumMg", () => {
  it("converts salt", () => expect(saltToSodiumMg(1.1)).toBeCloseTo(433.07, 2));
});

describe("portionInfo", () => {
  it.each([
    [basis({ kind: "package" }), 1, null],
    [basis({ packageAmount: 300, amountUnit: "g" }), null, null], // per slice, number of slices unknown
    [basis({ servingAmount: 60, packageAmount: 300, amountUnit: "g" }), 5, 60],
    [basis({ servingsPerPackage: 6 }), 6, null],
    [basis({ kind: "100g", packageAmount: 250, amountUnit: "g" }), 2.5, 100],
    [basis({ kind: "100ml" }), null, 100],
  ])("portion %#", (b, perPackage, amount) =>
    expect(portionInfo(b)).toMatchObject({ servingsPerPackage: perPackage, amountPerServing: amount }));

  it.each([
    [basis({ kind: "package", packageAmount: 110, amountUnit: "g" }), 1, "package", "g"],
    [basis({ servingAmount: 60 }), 1, "serving", null],
    [basis({ kind: "100g" }), 100, "g", "g"],
    [basis({ kind: "100ml" }), 100, "ml", "ml"],
  ])("serving %#", (b, servingSize, servingUnit, amountUnit) =>
    expect(portionInfo(b)).toMatchObject({ servingSize, servingUnit, amountUnit }));

  it("prefers the printed number of servings over the calculated one", () =>
    expect(portionInfo(basis({ servingsPerPackage: 4, servingAmount: 60, packageAmount: 300, amountUnit: "g" })))
      .toMatchObject({ servingsPerPackage: 4 }));

  it("treats zero as unknown", () =>
    expect(portionInfo(basis({ servingAmount: 0, servingsPerPackage: 0, packageAmount: 300, amountUnit: "g" })))
      .toMatchObject({ servingsPerPackage: null, amountPerServing: null }));

  it("does not divide a weight in the other unit by 100", () =>
    expect(portionInfo(basis({ kind: "100g", packageAmount: 250, amountUnit: "ml" })))
      .toMatchObject({ servingsPerPackage: null }));
});
