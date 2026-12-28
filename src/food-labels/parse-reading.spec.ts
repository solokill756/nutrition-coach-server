import { ValidationPipe } from "@nestjs/common";
import { assessAllergies } from "./allergens";
import { SaveLabelDto } from "./dto/save-label.dto";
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

  it("reads numbers for less than the package as a serving", () =>
    expect(basis({ kind: "package", servingAmount: 36, servingsPerPackage: 1, packageAmount: 72, amountUnit: "g" }))
      .toEqual({ kind: "serving", servingAmount: 36, servingsPerPackage: 2, packageAmount: 72, amountUnit: "g" }));

  it.each(["1個包装2枚（36g）当たり", "コップ1杯(36g)あたり", "大さじ1(36g)当たり"])(
    "reads the basis printed as %j as a serving of unknown count", (printed) =>
      expect(basis({ printed, kind: "package", servingAmount: 36, servingsPerPackage: 1, packageAmount: 36, amountUnit: "g" }))
        .toEqual({ kind: "serving", servingAmount: 36, servingsPerPackage: null, packageAmount: null, amountUnit: "g" }));

  it.each(["1袋(58g)当たり", "1食(58g)当たり", "1袋(1枚)当たり", "1袋(10枚)当たり", "1本当たり"])(
    "keeps the basis printed as %j as the package", (printed) =>
      expect(basis({ printed, kind: "package", servingAmount: 58, servingsPerPackage: 1, packageAmount: 58, amountUnit: "g" }).kind)
        .toBe("package"));

  it.each([
    [{ servingAmount: 50, servingsPerPackage: 1, packageAmount: 50 }, 50],
    [{ servingAmount: 50, servingsPerPackage: null, packageAmount: 50 }, 50],
    [{ servingAmount: 44, servingsPerPackage: 1, packageAmount: 1 }, 44],
    [{ servingAmount: null, servingsPerPackage: 1, packageAmount: 50 }, 50],
  ])("reads the only serving of a package %j as the package", (amounts, packageAmount) =>
    expect(basis({ printed: "1本(50g)当たり", kind: "serving", amountUnit: "g", ...amounts }))
      .toMatchObject({ kind: "package", packageAmount }));

  it.each(["serving", "package"])("reads a bar sold as one piece as the package when the model says %s", (kind) =>
    expect(basis({ printed: "1枚(50g)当たり", kind, servingAmount: 50, servingsPerPackage: 1, packageAmount: 50, amountUnit: "g" }))
      .toMatchObject({ kind: "package", packageAmount: 50 }));

  it.each(["栄養成分表示 1枚(標準36g)当たり", "１粒当たり", "1切れ当たり"])(
    "reads the basis printed as %j as a serving when the package amount is unknown", (printed) =>
      expect(basis({ printed, kind: "package", servingAmount: 36, servingsPerPackage: null, packageAmount: null, amountUnit: "g" }).kind)
        .toBe("serving"));

  it.each([
    { printed: "1枚(50g)当たり", servingAmount: 50, servingsPerPackage: null, packageAmount: null },
    { printed: "1本(50g)当たり", servingAmount: 50, servingsPerPackage: 1, packageAmount: 100 },
    { printed: "1本(50g)当たり", servingAmount: 50, servingsPerPackage: 2, packageAmount: null },
    { printed: "1本(50g)当たり", servingAmount: null, servingsPerPackage: null, packageAmount: null },
  ])("keeps the serving %j", (values) =>
    expect(basis({ kind: "serving", amountUnit: "g", ...values }).kind).toBe("serving"));

  it("drops a package amount smaller than one serving", () =>
    expect(basis({ printed: "1個包装2枚(36g)当たり", kind: "serving", servingAmount: 36, servingsPerPackage: 2, packageAmount: 4, amountUnit: "g" }))
      .toEqual({ kind: "serving", servingAmount: 36, servingsPerPackage: 2, packageAmount: null, amountUnit: "g" }));

  it("keeps the count of servings that was printed", () =>
    expect(basis({ printed: "1枚当たり", kind: "package", servingsPerPackage: 6 }))
      .toMatchObject({ kind: "serving", servingsPerPackage: 6 }));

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

  it.each(["牛肉", "鶏肉", "豚肉・ゼラチン", "りんご、バナナ"])(
    "drops an allergen whose only evidence is %j", (evidence) => {
      const reading = reported([{ key: "fish", level: "contains", evidence }]);
      expect(reading.allergens).toEqual([]);
      expect(reading.ingredientsComplete).toBe(true);
    });

  it.each(["", "牛肉、さば", "???"])("keeps an allergen with the evidence %j", (evidence) =>
    expect(reported([{ key: "fish", level: "contains", evidence }]).allergens.map((h) => h.key)).toEqual(["fish"]));

  it("does not let the model downgrade an ingredient", () => {
    const hits = parseReading(raw({ allergens: [{ key: "soy", level: "may_contain", evidence: "大豆" }] }))!.allergens;
    expect(hits.find((h) => h.key === "soy")!.level).toBe("contains");
  });

  it("trusts a complete flag with the ingredient heading", () =>
    expect(parseReading(raw())!.ingredientsComplete).toBe(true));

  it("does not trust a complete flag without the ingredient heading", () =>
    expect(parseReading(raw({ ingredientsJa: "米、鮭" }))!.ingredientsComplete).toBe(false));

  it.each([
    ["米、鮭", "原材料名", true],
    ["米、鮭", "●原材料名：", true],
    ["米、鮭", "", false],
    ["米、鮭", "名称", false],
    ["米、鮭", 5, false],
    ["枠外下部に記載", "原材料名", false],
    ["米、■、食塩", "原材料名", false],
    ["", "原材料名", false],
  ])("judges the list %j with the separate heading %j as complete: %s", (ingredientsJa, ingredientsHeading, complete) =>
    expect(parseReading(raw({ ingredientsJa, ingredientsHeading }))!.ingredientsComplete).toBe(complete));

  it.each([
    ["", true], [null, true], ["  ", true],
    ["the right ends of the lines curve out of sight", false], [true, false], [["right"], false],
  ])("judges a list with the hidden part %j as complete: %s", (ingredientsHidden, complete) =>
    expect(parseReading(raw({ ingredientsHidden }))!.ingredientsComplete).toBe(complete));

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

describe("parseReading: every reading can be saved", () => {
  // The options of the global pipe in main.ts.
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  const save = (reading: object) => pipe.transform(
    { ...reading, ingredientsConfirmed: true, barcode: null, source: "ai" },
    { type: "body", metatype: SaveLabelDto });
  const long = (length: number) => "あ".repeat(length);
  const loneSurrogate = /[\uD800-\uDFFF]/u;

  it("passes the save DTO when every text and amount is over its limit", async () => {
    const reading = parseReading(raw({
      nameJa: long(201), nameVi: long(201), nameEn: long(201), brand: long(201),
      ingredientsJa: `原材料名：${long(5001)}`, ingredientsVi: long(5001), ingredientsEn: long(5001),
      basis: { kind: "serving", servingAmount: 100001, servingsPerPackage: 1001, packageAmount: 100001, amountUnit: "g" },
      allergens: [{ key: "egg", level: "contains", evidence: long(201) }, { key: "x", evidence: `えび${long(201)}` }],
    }))!;

    await expect(save(reading)).resolves.toBeInstanceOf(SaveLabelDto);
    expect(reading).toMatchObject({
      nameJa: long(200), nameVi: long(200), nameEn: long(200), brand: long(200),
      ingredientsVi: long(5000), ingredientsEn: long(5000),
      basis: { servingAmount: null, servingsPerPackage: null, packageAmount: null },
    });
    expect(reading.ingredientsJa).toHaveLength(5000);
    expect(reading.allergens.find((hit) => hit.key === "egg")!.evidence).toBe(long(200));
    expect(reading.allergens.map((hit) => hit.key)).toContain("shrimp");
  });

  it("keeps amounts at their limits", () =>
    expect(basis({ kind: "serving", servingAmount: 100000, servingsPerPackage: 1000, packageAmount: 100000,
      amountUnit: "g" })).toMatchObject({ servingAmount: 100000, servingsPerPackage: 1000, packageAmount: 100000 }));

  it("finds an allergen past the cut and never calls the cut list complete", () => {
    const whole = parseReading(raw({ ingredientsJa: `原材料名：${"米、".repeat(2000)}えび` }))!;
    expect(whole.ingredientsComplete).toBe(true);

    const reading = parseReading(raw({ ingredientsJa: `原材料名：${"米、".repeat(3000)}えび` }))!;
    expect(reading.ingredientsJa).not.toContain("えび");
    expect(reading.allergens.map((hit) => hit.key)).toEqual(["shrimp"]);
    expect(reading.ingredientsComplete).toBe(false);
    const [check] = assessAllergies(["shellfish"], { ...reading, ingredientsConfirmed: true });
    expect(check.status).toBe("contains");
    const [other] = assessAllergies(["eggs"], { ...reading, ingredientsConfirmed: true });
    expect(other.status).toBe("unchecked");
  });

  it("never cuts through a surrogate pair", () => {
    const reading = parseReading(raw({
      nameJa: `${long(199)}𠮷`, ingredientsJa: `${long(4999)}𠮷`,
      allergens: [{ key: "egg", level: "contains", evidence: `${long(199)}𠮷` }],
    }))!;
    expect(reading.nameJa).toBe(long(199));
    expect(reading.ingredientsJa).toBe(long(4999));
    expect(reading.allergens[0].evidence).toBe(long(199));
  });

  it("does not split a surrogate pair in the evidence of a detected allergen", () => {
    const [hit] = parseReading(raw({ ingredientsJa: `${"𠮷".repeat(30)}えび${"𠮷".repeat(30)}` }))!.allergens;
    expect(hit.evidence).toContain("えび");
    expect(hit.evidence).not.toMatch(loneSurrogate);
  });

  it("removes NUL characters from all text", async () => {
    const nul = "\u0000";
    const reading = parseReading(raw({
      nameJa: `鮭${nul}おにぎり`, nameVi: `Cơm${nul}`, nameEn: `${nul}Rice`, brand: nul,
      ingredientsJa: `原材料名：え${nul}び`, ingredientsVi: `tôm${nul}`, ingredientsEn: `shrimp${nul}`,
      allergens: [{ key: `egg${nul}`, level: "contains", evidence: `卵${nul}` }],
    }))!;

    expect(JSON.stringify(reading)).not.toContain("\\u0000");
    expect(reading.nameJa).toBe("鮭おにぎり");
    expect(reading.allergens.map((hit) => hit.key).sort()).toEqual(["egg", "shrimp"]);
    await expect(save(reading)).resolves.toBeInstanceOf(SaveLabelDto);
  });
});

describe("parseReading with over-long or broken text", () => {
  it.each(["ingredientsJa", "ingredientsVi", "ingredientsEn"])("is not complete when %s was cut", (field) => {
    const list = `原材料名：${"米".repeat(5000)}`;
    expect(parseReading(raw({ [field]: list }))!.ingredientsComplete).toBe(false);
  });

  const TEXTS = ["nameJa", "nameVi", "nameEn", "brand", "ingredientsJa", "ingredientsVi", "ingredientsEn"] as const;

  it.each(TEXTS)("removes lone surrogates from %s and keeps pairs", (field) => {
    const reading = parseReading(raw({ [field]: "a\uD800b\uDC00c😀𠮷\uD83D" }))!;
    expect(reading[field]).toBe("abc😀𠮷");
  });

  it("removes lone surrogates from allergen evidence", () => {
    const reading = parseReading(raw({ allergens: [{ key: "egg", evidence: "\uDC00卵𠮷\uD800" }] }))!;
    expect(reading.allergens.find((hit) => hit.key === "egg")!.evidence).toBe("卵𠮷");
  });

  it("does not leave a lone surrogate where a removed NUL separated nothing", () =>
    expect(parseReading(raw({ nameJa: "\uD842\u0000\uDFB7" }))!.nameJa).toBe("𠮷"));
});
