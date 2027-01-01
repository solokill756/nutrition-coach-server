import { ROLES, STYLES } from "../food-labels/food-kind";
import type { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { foodValuesOf, parseFoodName } from "../food-labels/food-labels.service";
import type { AllergenHit, LabelBasis, LabelNutrients, SavedKind, SavedLabel } from "../food-labels/types";
import type { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { LEAST_PROTEIN_G, portionOf, toScannedItem } from "./scanned-item";
import { SHOP_ITEMS } from "./shop-items/shop-items";

const onigiri: SavedLabel = {
  nameJa: "鮭おにぎり", nameVi: "Cơm nắm cá hồi", nameEn: "Salmon rice ball", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: 110, amountUnit: "g" },
  nutrients: {
    calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1, sugarsG: null, fiberG: null, saturatedFatG: null,
  },
  estimated: false,
  ingredientsJa: "原材料名：塩飯、鮭、海苔", ingredientsVi: "", ingredientsEn: "",
  allergens: [{ key: "fish", evidence: "鮭", level: "contains" }],
  ingredientsComplete: true, ingredientsConfirmed: true,
};
const KIND: SavedKind = { role: "starch", style: "rice", hasVegetables: false, by: "ai" };
/** Names that tell nothing, for the tests of what the ingredients tell. */
const PLAIN = { nameJa: "おひるごはん", nameVi: "Bữa trưa", nameEn: "Lunch", allergens: [] as AllergenHit[] };

type Change = Partial<Omit<SavedLabel, "basis" | "nutrients">> & {
  basis?: Partial<LabelBasis>; nutrients?: Partial<LabelNutrients>; kind?: SavedKind | null; food?: Partial<FoodNutritionEntity>;
};

/** A scanned food as it is saved, so that the food agrees with its label. `food` is changed afterwards. */
function make({ basis, nutrients, kind = KIND, food, ...rest }: Change = {}): [FoodNutritionEntity, FoodLabelEntity] {
  const label: SavedLabel = {
    ...onigiri, ...rest, basis: { ...onigiri.basis, ...basis }, nutrients: { ...onigiri.nutrients, ...nutrients },
  };
  // Postgres gives a bigint as text.
  const values = { id: "12", ...foodValuesOf(label), foodName: parseFoodName(label), ...food };
  const row = { foodId: "12", barcode: null, source: "ai", label, kind, scannedAt: new Date("2026-12-20T03:00:00Z") };
  return [values as unknown as FoodNutritionEntity, row as unknown as FoodLabelEntity];
}

const itemOf = (change: Change = {}, allergies: string[] = []) => toScannedItem(...make(change), allergies);

describe("portion and figures", () => {
  it("gives the portion of a package", () => expect(toScannedItem(...make(), [])).toEqual({
    code: "SCAN:12", foodId: 12, name: { vi: "Cơm nắm cá hồi", ja: "鮭おにぎり", en: "Salmon rice ball" },
    portion: { vi: "1 gói (110 g)", ja: "1包装（110 g）", en: "1 package (110 g)" }, portionGrams: 110, servingSize: 1,
    nutrients: { calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1, saturatedFatG: null }, allergens: ["fish"],
    role: "starch", style: "rice", meals: ["breakfast", "lunch", "dinner"], hasVegetables: false, highPotassium: false,
    natto: false, maxServings: 1,
  }));

  it("counts a small package per 100 g as one portion", () => {
    const item = itemOf({
      basis: { kind: "100g", packageAmount: 130 },
      nutrients: { calories: 25, proteinG: 1.2, fatG: 0.3, carbsG: 4.6, saltG: 0.1, saturatedFatG: 0.1 },
    });
    expect(item).toMatchObject({ servingSize: 130, portionGrams: 130, portion: { vi: "1 gói (130 g)" } });
    const expected = { calories: 32.5, proteinG: 1.56, fatG: 0.39, carbsG: 5.98, saltG: 0.13, saturatedFatG: 0.13 };
    for (const [figure, amount] of Object.entries(expected)) {
      expect(item!.nutrients[figure as keyof typeof expected]).toBeCloseTo(amount, 9);
    }
  });

  it.each<[LabelBasis["kind"], Partial<LabelBasis>, number | null]>([
    ["package", { packageAmount: null }, 1],
    ["package", { packageAmount: 0 }, 1],
    ["package", { packageAmount: 700 }, 1],
    ["package", { packageAmount: 1000 }, null],
    ["package", { packageAmount: 1000, amountUnit: null }, null],
    ["serving", { servingAmount: 36, packageAmount: 72 }, 1],
    ["package", { servingsPerPackage: 1 }, 1],
    ["package", { servingsPerPackage: 3 }, null],
    ["package", { servingAmount: 110 }, 1],
    ["package", { servingAmount: 120 }, null],
    ["package", { servingAmount: 1000, packageAmount: null }, null],
    ["package", { servingAmount: 1000, packageAmount: 0 }, null],
    ["package", { servingAmount: 1000, packageAmount: null, amountUnit: null }, null],
    ["package", { servingAmount: 900, packageAmount: null, amountUnit: "ml" }, null],
    ["package", { servingAmount: 700, packageAmount: null }, 1],
    ["package", { servingAmount: 58, packageAmount: null }, 1],
    ["package", { servingAmount: 58, packageAmount: null, servingsPerPackage: 3 }, null],
    ["package", { servingAmount: 58, packageAmount: 1000 }, null],
    ["serving", { servingAmount: 110 }, 1],
    ["serving", { servingAmount: 111 }, null],
    ["serving", { servingAmount: 111, packageAmount: 0 }, 1],
    ["serving", { servingAmount: 700, packageAmount: null }, 1],
    ["serving", { servingAmount: 701, packageAmount: null }, null],
    ["serving", { servingAmount: 0 }, null],
    ["serving", { servingAmount: 36, amountUnit: null }, null],
    ["serving", { servingAmount: null, servingsPerPackage: 3 }, null],
    ["100g", { packageAmount: null }, null],
    ["100g", { packageAmount: 0 }, null],
    ["100g", { packageAmount: 9.9 }, null],
    ["100g", { packageAmount: 10 }, 0.1],
    ["100g", { packageAmount: 80, servingAmount: 100 }, 0.8],
    ["100g", { packageAmount: 300, servingsPerPackage: 1 }, 3],
    ["100g", { packageAmount: 400 }, null],
    ["100g", { packageAmount: 240, servingsPerPackage: 3 }, null],
    ["100g", { packageAmount: 200, amountUnit: "ml" }, null],
    ["100g", { packageAmount: 200, amountUnit: null }, null],
    ["100ml", { packageAmount: 200, amountUnit: "ml" }, 2],
    ["100ml", { packageAmount: 5, amountUnit: "ml" }, null],
    ["100ml", { packageAmount: 200 }, null],
  ])("portion of %s with %j", (kind, basis, factor) =>
    expect(portionOf({ ...onigiri.basis, kind, ...basis })?.factor ?? null).toBe(factor));

  it.each<[Partial<LabelBasis>, object]>([
    [{ kind: "package", packageAmount: null },
      { servingSize: 1, grams: null, text: { vi: "1 gói", ja: "1包装", en: "1 package" } }],
    // "1袋(58g)当たり" on a label that prints no 内容量.
    [{ kind: "package", servingAmount: 58, packageAmount: null },
      { servingSize: 1, grams: 58, text: { vi: "1 gói (58 g)", ja: "1包装（58 g）", en: "1 package (58 g)" } }],
    [{ kind: "package", servingAmount: 200, packageAmount: null, amountUnit: "ml" },
      { servingSize: 1, grams: null, text: { vi: "1 gói (200 ml)", ja: "1包装（200 ml）", en: "1 package (200 ml)" } }],
    [{ kind: "package", servingAmount: 58, packageAmount: 110 }, { servingSize: 1, grams: 110, text: { vi: "1 gói (110 g)" } }],
    [{ kind: "package", amountUnit: null },
      { servingSize: 1, grams: null, text: { vi: "1 gói", ja: "1包装", en: "1 package" } }],
    [{ kind: "serving", servingAmount: 36.25 },
      { servingSize: 1, grams: 36.25, text: { vi: "1 phần (36,3 g)", ja: "1食分（36.3 g）", en: "1 serving (36.3 g)" } }],
    [{ kind: "100ml", packageAmount: 200, amountUnit: "ml" },
      { servingSize: 200, grams: null, text: { vi: "1 gói (200 ml)", ja: "1包装（200 ml）", en: "1 package (200 ml)" } }],
  ])("writes the portion of %j", (basis, portion) =>
    expect(portionOf({ ...onigiri.basis, ...basis })).toMatchObject(portion));

  it.each(["calories", "proteinG", "fatG", "carbsG", "saltG"] as const)("does not use a food without %s", (figure) => {
    expect(itemOf({ nutrients: { [figure]: null } })).toBeNull();
  });

  it("does not use a food of 0 kcal", () => expect(itemOf({ nutrients: { calories: 0 } })).toBeNull());

  it("does not use a food without a clear portion", () => {
    expect(itemOf({ basis: { packageAmount: 1000 } })).toBeNull();
    expect(itemOf({ basis: { servingAmount: 1000, packageAmount: null } })).toBeNull();
    expect(itemOf({ basis: { servingAmount: 900, packageAmount: null, amountUnit: "ml" } })).toBeNull();
  });

  it("counts a package once, however its size was read", () => {
    const item = itemOf({ basis: { servingAmount: 58, packageAmount: null } });
    expect(item).toMatchObject({ servingSize: 1, portionGrams: 58, nutrients: { calories: 180, saltG: 1.1 } });
  });

  it("does not use a food without a kind", () => expect(itemOf({ kind: null })).toBeNull());

  it.each<[SavedKind["role"], number, boolean]>([
    ["protein", 0.1, false], ["protein", 4.9, false], ["protein", 5, true], ["full_meal", 4.9, false], ["full_meal", 5, true],
    ["starch", 0.1, true], ["vegetable", 0.1, true], ["fruit_dairy", 0.1, true], ["soup", 0.1, true],
  ])("uses a food with the role %s and %s g of protein: %s", (role, proteinG, used) => {
    expect(itemOf({ kind: { ...KIND, role } as SavedKind, nutrients: { proteinG } }) !== null).toBe(used);
  });

  it("counts the protein of the whole portion", () => {
    const itemWith = (packageAmount: number) => itemOf({
      kind: { ...KIND, role: "protein" } as SavedKind, basis: { kind: "100g", packageAmount }, nutrients: { proteinG: 4 },
    });
    expect(itemWith(130)?.nutrients.proteinG).toBeCloseTo(5.2, 9);
    expect(itemWith(120)).toBeNull();
  });

  it("asks no more protein of a scanned food than the listed ones have", () => {
    const listed = SHOP_ITEMS.filter(({ role }) => role === "protein" || role === "full_meal");
    expect(Math.min(...listed.map(({ nutrients }) => nutrients.proteinG))).toBeGreaterThanOrEqual(LEAST_PROTEIN_G);
  });

  it("uses estimated figures as they are", () => {
    expect(itemOf({ estimated: true })?.nutrients.saltG).toBe(1.1);
  });
});

describe("a food changed apart from its label", () => {
  it.each<Partial<FoodNutritionEntity>>([
    { calories: 181 }, { protein: 6 }, { fat: 1 }, { carbs: 30 }, { sodium: 100 }, { saturatedFat: 0 }, { sodium: NaN },
    { servingSize: 100 }, { servingUnit: "g" },
  ])("does not use a food with %j", (food) => expect(itemOf({ food })).toBeNull());

  it("lets through what storing a number loses", () => expect(itemOf({ food: { calories: 180.001 } })).not.toBeNull());

  it("does not use a food whose label is of another one", () => {
    const [food, row] = make();
    expect(toScannedItem(food, { ...row, foodId: 13 }, [])).toBeNull();
  });

  it("shows the name the person gave it", () => {
    expect(itemOf({ food: { foodName: "Cơm của tôi" } })?.name)
      .toEqual({ vi: "Cơm của tôi", ja: "鮭おにぎり", en: "Cơm của tôi" });
  });

  it("still reads every name when it was renamed", () => {
    const change = { ...PLAIN, nameVi: "Chuối và trứng", food: { foodName: "Món của tôi" } };
    expect(itemOf(change)).toMatchObject({ allergens: ["egg", "fish"], highPotassium: true });
    expect(itemOf({ ...PLAIN, food: { foodName: "Bánh trứng" } }, ["Eggs"])).toBeNull();
    expect(itemOf({ ...PLAIN, nameEn: "Salmon sashimi", food: { foodName: "Món của tôi" } })).toBeNull();
    expect(itemOf({ ...PLAIN, food: { foodName: "Sushi" } })).toBeNull();
  });
});

describe("names", () => {
  it("falls back to Japanese, then Vietnamese, then English", () => {
    expect(itemOf({ nameVi: "", nameEn: " " })?.name).toEqual({ vi: "鮭おにぎり", ja: "鮭おにぎり", en: "鮭おにぎり" });
    expect(itemOf({ nameJa: "", nameEn: "" })?.name.ja).toBe("Cơm nắm cá hồi");
    expect(itemOf({ nameJa: "", nameVi: "" })?.name.vi).toBe("Salmon rice ball");
  });

  it("cleans the names", () => expect(itemOf({ nameJa: "鮭\nおにぎり\u200b" })?.name.ja).toBe("鮭 おにぎり"));

  it("does not use a food without a name", () => {
    const [food, row] = make();
    const noName = { ...row, label: { ...row.label, nameJa: "", nameVi: " ", nameEn: "" } };
    expect(toScannedItem(food, noName, [])).toBeNull();
  });
});

describe("raw food and alcohol", () => {
  it.each([
    ["ねぎとろ丼", ""], ["鮭丼", "原材料名：ご飯、鮭（生食用）"], ["オレンジ", "原材料名：果汁、ウォッカ"],
    ["オレンジ", "原材料名：果汁、ｳｫｯｶ"], ["オレンジ", "原材料名：果汁、アルコー\nル分5%"],
  ])("does not use %s with %s", (nameJa, ingredientsJa) => expect(itemOf({ nameJa, ingredientsJa })).toBeNull());

  it.each([
    "ウォッカ", "ウオッカ", "ウォツカ", "ウオツカ", "スピリッツ", "ホップ", "焼酎", "アルコール分", "アルコール度数", "アルコール5%", "アルコール５％",
    "アルコ−ル分", "アルコ-ル分", "アルコ－ル分", "生卵", "生たまご", "生タマゴ", "生玉子", "卵（生）", "卵(生)", "たまご（生）", "タマゴ（生）", "玉子（生）",
    "アルコール（5%）", "アルコール：5%", "アルコール(5％)", "卵黄（生）", "生鶏卵", "生の卵", "生の鶏卵", "温泉卵", "温泉たまご", "温泉タマゴ",
    "温泉玉子", "半熟卵", "半熟ゆでたまご", "いくら", "イクラしょうゆ漬け",
    "生食用", "サーモン（生食）", "刺身", "刺し身", "さしみ",
  ])("finds %s among the ingredients", (word) => {
    expect(itemOf({ ingredientsJa: `原材料名：塩飯、${word}、海苔` })).toBeNull();
  });

  it.each([
    "酒", "料理酒", "ワイン", "ビネガー", "みりん", "酒精", "ウイスキー", "ブランデー", "ラム酒", "リキュール", "アルコール", "生食パン", "生食感チョコ",
    "卵", "卵黄", "鶏卵", "生クリーム", "ホイップクリーム", "アルコール（酒精）", "温泉水",
  ])("lets %s pass among the ingredients", (word) => {
    expect(itemOf({ ingredientsJa: `原材料名：塩飯、${word}、海苔` })).not.toBeNull();
  });
});

describe("words that two lines of an ingredient list make", () => {
  const ingredients = (...lines: string[]) => itemOf({ ...PLAIN, ingredientsJa: `原材料名：塩飯、${lines.join("\n")}` });

  it.each(["食塩", "食用植物油脂", "食用油", "卵", "鶏卵"])("does not take peanuts before %s for something raw", (next) => {
    expect(ingredients("落花生", next)).not.toBeNull();
  });

  it("still finds what is raw, also after peanuts", () => {
    expect(ingredients("サーモン（生", "食用）")).toBeNull();
    expect(ingredients("落花生", "食塩、生食用サーモン")).toBeNull();
    expect(ingredients("落花生", "生卵")).toBeNull();
  });
});

describe("allergies", () => {
  it("needs the ingredients read in full and confirmed", () => {
    expect(itemOf({}, ["Eggs"])?.code).toBe("SCAN:12");
    expect(itemOf({ ingredientsComplete: false }, ["Eggs"])).toBeNull();
    expect(itemOf({ ingredientsConfirmed: false }, ["Eggs"])).toBeNull();
    expect(itemOf({ ingredientsJa: " " }, ["Eggs"])).toBeNull();
  });

  it("counts what may be present as present", () => {
    const allergens: AllergenHit[] = [{ key: "egg", evidence: "卵", level: "may_contain" }];
    expect(itemOf({ allergens }, ["Eggs"])).toBeNull();
    expect(itemOf({ allergens })?.allergens).toEqual(["egg", "fish"]);
  });

  it("finds an allergen that the stored list misses", () => {
    const change = { ...PLAIN, ingredientsJa: "原材料名：塩飯、卵黄" };
    expect(itemOf(change, ["Eggs"])).toBeNull();
    expect(itemOf(change)?.allergens).toEqual(["egg"]);
  });

  it("knows no unknown allergy", () => expect(itemOf({}, ["Dâu tây"])).toBeNull());

  it("leaves blank allergies out", () => {
    expect(itemOf({ ingredientsConfirmed: false }, ["", " "])).not.toBeNull();
    expect(itemOf({}, ["", "Fish"])).toBeNull();
  });

  it("never lets the kind decide what is safe", () => {
    const kinds = ROLES.flatMap((role) => STYLES.flatMap((style) =>
      [true, false].map((hasVegetables): SavedKind => ({ role, style, hasVegetables, by: "ai" }))));
    expect(kinds).toHaveLength(48);
    for (const kind of kinds) {
      const change = { ...PLAIN, kind, ingredientsJa: "原材料名：卵、馬鈴薯", nutrients: { saltG: 4.9 } };
      expect(itemOf(change, ["Eggs"])).toBeNull();
      const item = itemOf(change);
      expect(item).toMatchObject({ role: kind.role, highPotassium: true, nutrients: { saltG: 4.9 } });
      expect(item!.allergens).toContain("egg");
    }
  });
});

describe("what the food is in a meal", () => {
  it.each<[string, Change, boolean]>([
    ["a banana in the name", { nameJa: "バナナヨーグルト" }, true],
    ["potato starch", { ingredientsJa: "原材料名：塩飯、馬鈴薯でん粉" }, false],
    ["potassium salt", { ingredientsJa: "原材料名：塩飯、塩化カリウム" }, true],
    ["ingredients not confirmed", { ingredientsConfirmed: false }, true],
    ["ingredients not read in full", { ingredientsComplete: false }, true],
    ["no ingredients", { ingredientsJa: "" }, true],
  ])("marks potassium: %s", (_what, change, high) => expect(itemOf(change)?.highPotassium).toBe(high));

  const WITHOUT_NATTO = "原材料名：大豆、食塩";
  it.each<[string, Change]>([
    ["the ingredients", { ...PLAIN, ingredientsJa: "原材料名：大豆（国産）、米粉／納豆菌" }],
    ["ingredients broken over two lines", { ...PLAIN, ingredientsJa: "大豆、納\n豆菌" }],
    ["ingredients in half-width kana", { ...PLAIN, ingredientsJa: "大豆、ﾅｯﾄｳ" }],
    ...[
      { nameJa: "おかめ納\n豆" }, { nameJa: "おかめ納 豆" }, { nameJa: "なっとう" }, { nameJa: "極小粒ﾅｯﾄｳ" },
      { nameJa: "国産ひきわり" }, { nameJa: "挽き割り" }, { nameEn: "Kin no Tsubu NATTO" }, { nameEn: "Nattō" },
      { nameEn: "Fermented soybeans" }, { nameEn: "Crushed fermented soybean" }, { nameEn: "Fermented small soybeans" },
      { nameEn: "Fermented soy beans with sauce" }, { nameEn: "Fermented soya beans" }, { nameEn: "fermented soya-bean" },
      { nameVi: "Đậu nành lên men" }, { nameVi: "Đậu nành nghiền lên men kèm nước tương" }, { nameVi: "ĐẬU TƯƠNG LÊN MEN" },
      { nameVi: "Dau nanh len men" }, { nameEn: "Mizkan natto" },
      { nameEn: "Fermented small-grain soybeans" }, { nameEn: "Fermented extra small soybeans" },
      { nameEn: "Fermented 100% Hokkaido brand soybeans" }, { nameEn: "Soybeans, fermented" }, { nameEn: "Soybeans (fermented)" },
      { nameEn: "Small soybeans naturally fermented" }, { nameEn: "Fermented soybeans with soy sauce" },
      { nameVi: "Đậu nành xay nhuyễn lên men" }, { nameVi: "Đậu nành hạt siêu nhỏ lên men" }, { nameVi: "Đỗ tương lên men" },
      { nameVi: "Đậu nành (lên men)" }, { nameVi: "Món lên men từ đậu nành" }, { nameVi: "Lên men tự nhiên từ hạt đậu nành" },
    ].map((name): [string, Change] => [`the name ${JSON.stringify(name)}`, { ...PLAIN, ingredientsJa: WITHOUT_NATTO, ...name }]),
    ["a name that the person took away", { ...PLAIN, ingredientsJa: WITHOUT_NATTO, nameEn: "Natto", food: { foodName: "Món của tôi" } }],
    ["a name that the person gave", { ...PLAIN, ingredientsJa: WITHOUT_NATTO, food: { foodName: "natto của tôi" } }],
  ])("finds natto in %s", (_where, change) => expect(itemOf(change)?.natto).toBe(true));

  it.each<Change>([
    { nameJa: "みそ", nameVi: "Tương đậu nành lên men", nameEn: "Fermented soybean paste", ingredientsJa: "大豆、米、食塩／酒精" },
    { nameJa: "みそ汁", nameVi: "Súp miso", nameEn: "Miso soup", ingredientsJa: "米みそ（大豆を含む）、豆腐、ねぎ" },
    { nameJa: "みそ汁", nameVi: "Súp miso (đậu nành lên men)", nameEn: "Miso (fermented soybeans) soup" },
    { nameJa: "しょうゆ", nameVi: "Nước tương đậu nành lên men", nameEn: "Fermented soybean sauce", ingredientsJa: "大豆、小麦、食塩" },
    { nameJa: "しょうゆ", nameVi: "Nước tương lên men từ đậu nành", nameEn: "Soy sauce made from fermented soybeans" },
    { nameJa: "しょうゆ", nameVi: "Nước tương làm từ đậu nành lên men", nameEn: "Fermented soy sauce with soybeans" },
    { nameJa: "みそ", nameVi: "Tương lên men tự nhiên từ đậu nành", nameEn: "Soybean paste, fermented" },
    { nameJa: "みそ", nameVi: "Tương", nameEn: "Fermented rice and soybean paste" },
    { nameJa: "みそ", nameVi: "Tương", nameEn: "Paste of fermented soybeans" },
    { nameJa: "チェダーチーズ", nameVi: "Phô mai", nameEn: "Cheddar with annatto", ingredientsJa: "生乳、食塩／アナトー色素、annatto" },
    { nameJa: "テンペ", nameVi: "Tempeh", nameEn: "Tempeh", ingredientsJa: "大豆／テンペ菌" },
    { nameJa: "発酵豆乳", nameVi: "Sữa đậu nành lên men", nameEn: "Fermented soybean milk", ingredientsJa: "大豆／乳酸菌" },
    { nameJa: "豆腐", nameVi: "Đậu phụ", nameEn: "Tofu", ingredientsJa: "大豆／にがり" },
    { nameJa: "ひきわり小麦のパン", nameVi: "Bánh mì", nameEn: "Cracked wheat bread", ingredientsJa: "小麦粉、大豆粉" },
  ])("finds no natto in %j", (change) => expect(itemOf({ ...PLAIN, ...change })?.natto).toBe(false));

  it("keeps rice bowls away from breakfast", () => {
    const mealsOf = (style: SavedKind["style"]) => itemOf({ kind: { ...KIND, role: "full_meal", style } })?.meals;
    expect(mealsOf("rice")).toEqual(["lunch", "dinner"]);
    expect(mealsOf("noodle")).toEqual(["lunch", "dinner"]);
    expect(mealsOf("bread")).toEqual(["breakfast", "lunch", "dinner"]);
  });
});

describe("odd rows", () => {
  const ODD = [undefined, null, "", "abc", "12", 5, -1, NaN, true, {}, [null], ["egg"], [{}]];

  type Node = Record<string, unknown>;
  const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !(value instanceof Date);
  const pathsOf = (node: Node): string[][] =>
    Object.entries(node).flatMap(([key, value]) => [[key], ...(isNode(value) ? pathsOf(value).map((rest) => [key, ...rest]) : [])]);
  function withOdd(row: FoodLabelEntity, path: string[], value: unknown): FoodLabelEntity {
    const copy = structuredClone(row);
    const parent = path.slice(0, -1).reduce((node, key) => node[key] as Node, copy as unknown as Node);
    parent[path[path.length - 1]] = value;
    return copy;
  }

  it("never throws, and never loses an allergen that was stored", () => {
    const [food, row] = make({ ...PLAIN, allergens: [{ key: "egg", evidence: "卵", level: "contains" }] });
    const paths = [["label"], ["kind"], ...pathsOf(row.label as unknown as Node).map((path) => ["label", ...path]),
      ...pathsOf(row.kind as unknown as Node).map((path) => ["kind", ...path])];
    expect(paths.length).toBeGreaterThan(30);
    for (const path of paths) {
      for (const value of ODD) {
        const odd = withOdd(row, path, value);
        const what = `${path.join(".")} = ${JSON.stringify(value)}`;
        expect([what, toScannedItem(food, odd, ["Eggs"])]).toEqual([what, null]);
        const item = toScannedItem(food, odd, []);
        if (item) expect([what, item.allergens]).toEqual([what, expect.arrayContaining(["egg"])]);
      }
    }
  });

  it.each(["ingredientsComplete", "ingredientsConfirmed"])("takes only true for %s", (flag) => {
    const [food, row] = make();
    expect(toScannedItem(food, withOdd(row, ["label", flag], "false"), ["Eggs"])).toBeNull();
  });

  it("does not use figures that are not amounts", () => {
    const [food, row] = make();
    for (const value of ["5", -1, NaN, {}]) {
      expect(toScannedItem(food, withOdd(row, ["label", "nutrients", "saturatedFatG"], value), [])).toBeNull();
      expect(toScannedItem(food, withOdd(row, ["label", "basis", "packageAmount"], value), [])).toBeNull();
    }
  });

  it("does not use a wrong figure that the food has too", () => {
    expect(itemOf({ nutrients: { saturatedFatG: -1 } })).toBeNull();
    expect(itemOf({ nutrients: { saltG: -1 } })).toBeNull();
  });

  it("knows no other unit than g and ml", () => {
    expect(portionOf({ ...onigiri.basis, amountUnit: "kg" as never })).toBeNull();
  });
});
