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
    const reading = parseReading(raw({ ingredientsJa: "", allergens }))!;
    expect(reading.allergens).toEqual([
      { key: "egg", level: "may_contain", evidence: "卵" },
      { key: "milk", level: "contains", evidence: "乳" },
      { key: "peanut", level: "contains", evidence: "" },
      { key: "wheat", level: "contains", evidence: "" },
    ]);
  });

  const reported = (allergens: unknown) => parseReading(raw({ ingredientsJa: "原材料名：米", allergens }))!;

  it.each([
    [[{ key: "Mollusc", evidence: "するめ" }]],
    [["mollusc"]],
    [[{ key: " ＭＯＬＬＵＳＣ ", evidence: "するめ" }]],
    ["mollusc"],
  ])("understands the reported allergen %j", (allergens) => {
    const reading = reported(allergens);
    expect(reading.allergens.map((h) => `${h.key}:${h.level}`)).toEqual(["mollusc:contains"]);
    expect(reading.ingredientsComplete).toBe(true);
  });

  it("detects an unknown allergen from its evidence and does not call the list complete", () => {
    const reading = reported([{ key: "squid", evidence: "いか" }]);
    expect(reading.allergens.map((h) => h.key)).toEqual(["mollusc"]);
    expect(reading.ingredientsComplete).toBe(false);
  });

  it.each([
    [[{ key: "squid", evidence: "???" }]], [["squid"]], [[null]], [[5]], [[["mollusc"]]], [{ key: "squid" }],
  ])("does not call the list complete when it cannot use %j", (allergens) => {
    const reading = reported(allergens);
    expect(reading.allergens).toEqual([]);
    expect(reading.ingredientsComplete).toBe(false);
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

  it.each([
    "原材料名：", "原材料名：　、。（）", "原材料名：枠外下部に記載", "原材料名：欄外に表示", "原材料名：別途ラベルに記載",
    "原材料名：この面の\n裏面に表示", "原材料名：米、■■■、食塩", "原材料名：米、〓、食塩", "原材料名：米、…、食塩",
    "原材料名：米、...、食塩",
    "原材料名：裏面参照", "原材料名：裏面をご覧ください", "原材料名：側面で確認", "原材料名：\n内容量：100g",
    "原材料名：米、□□、食塩", "原材料名：米、‥、食塩", "原材料名：米、⋯、食塩", "原材料名：米\n内容量：□g",
  ])("does not call %j a complete list", (ingredientsJa) =>
    expect(parseReading(raw({ ingredientsJa }))!.ingredientsComplete).toBe(false));

  it("calls a fully read list complete", () =>
    expect(parseReading(raw({ ingredientsJa: "原材料名：米、鮭（一部に大豆を含む）" }))!.ingredientsComplete).toBe(true));

  it.each([
    "内容量", "固形量", "賞味期限", "消費期限", "保存方法", "製造者", "製造所", "加工者", "販売者", "輸入者", "原産国", "栄養成分",
  ])("ignores what the %s field says when judging the ingredient list", (field) => {
    const complete = (ingredientsJa: string) => parseReading(raw({ ingredientsJa }))!.ingredientsComplete;
    expect(complete(`原材料名：米、鮭、食塩（一部に大豆を含む）\n内容量：100g\n${field}：枠外下部に記載`)).toBe(true);
    expect(complete(`原材料名：\n${field}：100g`)).toBe(false);
  });

  it.each([
    ["原材料名：米、鮭\n原料原産地名：枠外下部に記載", true],
    ["原材料名：\n原料原産地名：国産（米）", false],
    ["原材料名：米、食塩\n期限表示：枠外上部に記載", true],
    ["原材料名及び内容量は裏面に記載", false],
    ["原材料名と原料原産地名は別に記す", false],
    ["原材料名や添加物はふたに印字", false],
    ["原材料名：米、食塩\n内容量：100g\n原材料名：裏面に記載", false],
    ["原材料名および内容量は裏面に記載", false],
    ["原材料名並びに内容量は裏面に記載", false],
    ["原材料名ならびに内容量は裏面に記載", false],
    ["原材料名または内容量は裏面に記載", false],
    ["原材料名又は内容量は裏面に記載", false],
    ["原材料名 及び内容量は裏面に記載", false],
  ])("judges the label box text %j as complete: %s", (ingredientsJa, complete) =>
    expect(parseReading(raw({ ingredientsJa }))!.ingredientsComplete).toBe(complete));

  it.each([["100gあたり", "100g"], ["100g当たり", "100g"], ["100 ml 当り", "100ml"], ["100G", "100g"], ["１００ｇ", "100g"], ["100 ml", "100ml"]])(
    "reads the basis %j as %s and applies its limits", (kind, expected) => {
      const reading = parseReading(raw({ basis: { kind }, nutrients: { calories: 951, proteinG: 101 } }))!;
      expect(reading.basis.kind).toBe(expected);
      expect(reading.nutrients).toMatchObject({ calories: null, proteinG: null });
    });

  it("reads strict thousands separators only", () => {
    expect(nutrients({ calories: "1,250kcal" }).calories).toBe(1250);
    expect(nutrients({ calories: "１，２５０．５" }).calories).toBe(1250.5);
    for (const calories of ["1,25", "1,2500", "12,50.5", ",250", "0,500", "0,050", "01,250"]) {
      expect(nutrients({ calories, proteinG: 1 }).calories).toBeNull();
    }
  });

  it("does not read a decimal comma as thousands", () =>
    expect(nutrients({ calories: 1, proteinG: "0,050g" }).proteinG).toBeNull());

  it.each([null, "", "  ", "-", "－"])("uses sodium when the salt value is %j", (saltG) =>
    expect(nutrients({ saltG, sodiumMg: "1,000mg" }).saltG).toBe(2.54));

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
