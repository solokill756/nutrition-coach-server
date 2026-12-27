import { parseReading } from "./parse-reading";

const raw = (over: object = {}) => JSON.stringify({
  nameJa: "鮭おにぎり", nameVi: "Cơm nắm cá hồi", nameEn: "Salmon rice ball", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
  nutrients: { calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1 },
  estimated: false, ingredientsJa: "原材料名：米、鮭（一部に大豆を含む）", ingredientsVi: "Gạo, cá hồi", ingredientsEn: "Rice, salmon",
  allergens: [], ingredientsComplete: true, ...over,
});
const nutrients = (values: object, over: object = {}) => parseReading(raw({ nutrients: values, ...over }))!.nutrients;
const basis = (values: object) => parseReading(raw({ basis: values }))!.basis;

describe("parseReading", () => {
  it("keeps unread values null", () =>
    expect(parseReading(raw())!.nutrients).toEqual({ calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1,
      sugarsG: null, fiberG: null, saturatedFatG: null }));

  it("reads full-width numbers and drops impossible ones", () => {
    const n = nutrients({ calories: -1, proteinG: "５．２ｇ", saltG: 900 });
    expect(n).toMatchObject({ calories: null, proteinG: 5.2, saltG: null });
  });

  it("strips only the trailing unit of the field", () => {
    expect(nutrients({ calories: "180 kcal", proteinG: "0g", fatG: "２㌘" }))
      .toMatchObject({ calories: 180, proteinG: 0, fatG: null });
  });

  it.each(["0.5g未満", "未満0.5", "<0.5", "約5g", "1〜2g", "5(推定値)", "500mg", "", "  ", "-", true, [], {}])(
    "does not read %p as a number of grams", (value) =>
      expect(nutrients({ calories: 1, proteinG: value }).proteinG).toBeNull());

  it("does not read kilojoules as kilocalories", () =>
    expect(nutrients({ calories: "750kJ", proteinG: 1 }).calories).toBeNull());

  it("limits per-package values", () => {
    expect(nutrients({ calories: 10000, proteinG: 1000, saltG: 100 }))
      .toMatchObject({ calories: 10000, proteinG: 1000, saltG: 100 });
    expect(nutrients({ calories: 10001, proteinG: 1001, saltG: 101, fatG: 1 }))
      .toMatchObject({ calories: null, proteinG: null, saltG: null });
  });

  it("limits per-100 values", () => expect(parseReading(raw({
    basis: { kind: "100g", packageAmount: 250, amountUnit: "g" }, nutrients: { calories: 1200, carbsG: 130 },
  }))!.nutrients).toMatchObject({ calories: null, carbsG: null }));

  it("converts a label that prints sodium", () =>
    expect(parseReading(raw({ nutrients: { calories: 1, sodiumMg: 1000 } }))!.nutrients.saltG).toBe(2.54));

  it("does not round a small amount of sodium to no salt", () =>
    expect(nutrients({ sodiumMg: "1mg" }).saltG).toBe(0.003));

  it("prefers the printed salt over sodium, even when it cannot be read", () => {
    expect(nutrients({ saltG: 1, sodiumMg: 1000 }).saltG).toBe(1);
    expect(nutrients({ saltG: "0.1g未満", sodiumMg: 1000 }).saltG).toBeNull();
  });

  it("limits the salt converted from sodium", () =>
    expect(nutrients({ calories: 1, sodiumMg: 50000 }).saltG).toBeNull());

  it("reads the basis", () =>
    expect(basis({ kind: "serving", servingAmount: "３０ｇ", servingsPerPackage: 4, packageAmount: "2000mL", amountUnit: "mL" }))
      .toEqual({ kind: "serving", servingAmount: null, servingsPerPackage: 4, packageAmount: 2000, amountUnit: "ml" }));

  it("treats an unknown basis as the package", () =>
    expect(basis({ kind: "box", amountUnit: "kg" }))
      .toEqual({ kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null }));

  it.each([["100g", "ml"], ["100ml", "g"], ["100g", null]])(
    "drops the package amount of a %s label measured in %p", (kind, amountUnit) =>
      expect(basis({ kind, packageAmount: 250, amountUnit }).packageAmount).toBeNull());

  it("keeps the package amount of a per-100ml label in ml", () =>
    expect(basis({ kind: "100ml", packageAmount: 500, amountUnit: "ml" }).packageAmount).toBe(500));

  it("adds allergens the model missed", () =>
    expect(parseReading(raw())!.allergens.map((h) => h.key).sort()).toEqual(["fish", "soy"]));

  it("validates the model's allergens", () => {
    const allergens = [
      { key: "egg", level: "may_contain", evidence: "卵" },
      { key: "milk", level: "maybe", evidence: "乳" },
      { key: "peanut", evidence: 5 },
      { key: "kiwi", level: "contains", evidence: "キウイ" },
      { key: "toString", level: "contains", evidence: "x" },
      null, "wheat",
    ];
    expect(parseReading(raw({ ingredientsJa: "", allergens }))!.allergens).toEqual([
      { key: "egg", level: "may_contain", evidence: "卵" },
      { key: "milk", level: "contains", evidence: "乳" },
      { key: "peanut", level: "contains", evidence: "" },
    ]);
  });

  it("does not let the model downgrade an ingredient", () => {
    const hits = parseReading(raw({ allergens: [{ key: "soy", level: "may_contain", evidence: "大豆" }] }))!.allergens;
    expect(hits.find((h) => h.key === "soy")!.level).toBe("contains");
  });

  it("trusts a complete flag with the ingredient heading", () =>
    expect(parseReading(raw())!.ingredientsComplete).toBe(true));

  it("does not trust a complete flag without the ingredient heading", () =>
    expect(parseReading(raw({ ingredientsJa: "米、鮭" }))!.ingredientsComplete).toBe(false));

  it("does not complete a list the model did not call complete", () =>
    expect(parseReading(raw({ ingredientsComplete: "true" }))!.ingredientsComplete).toBe(false));

  it("reads JSON wrapped in a code fence", () =>
    expect(parseReading("```json\n" + raw() + "\n```")!.nameJa).toBe("鮭おにぎり"));

  it("keeps a reading that has only one of name, number or ingredients", () => {
    const empty = { nameJa: "", nameVi: "", nameEn: "", nutrients: {}, ingredientsJa: "" };
    expect(parseReading(raw({ ...empty, nameEn: "Rice" }))).not.toBeNull();
    expect(parseReading(raw({ ...empty, nutrients: { calories: 0 } }))).not.toBeNull();
    expect(parseReading(raw({ ...empty, ingredientsJa: "米" }))).not.toBeNull();
    expect(parseReading(raw(empty))).toBeNull();
  });

  it("rejects non-JSON and empty answers", () => {
    expect(parseReading("sorry")).toBeNull();
    expect(parseReading("{}")).toBeNull();
    expect(parseReading("null")).toBeNull();
    expect(parseReading("{broken}")).toBeNull();
  });
});
