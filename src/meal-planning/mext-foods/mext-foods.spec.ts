import { foldText } from "../../common/text/search-fold";
import { INGREDIENT_CODES } from "./ingredient-codes";
import { MEXT_FOODS, toFoodRow } from "./mext-foods";

const food = (code: string) => MEXT_FOODS.find((row) => row.code === code)!;

describe("the MEXT foods", () => {
  // Read by hand in the workbook, per 100 g.
  it.each([
    ["01088", "Cơm trắng", { calories: 156, protein: 2.5, fat: 0.3, carbs: 37.1, fiber: 1.5, sodium: 1, salt: 0 }],
    ["17007", "Nước tương Nhật (koikuchi)", { calories: 76, protein: 7.7, fat: 0, carbs: 7.9, sodium: 5700, salt: 14.5 }],
    ["12004", "Trứng gà sống", { calories: 142, protein: 12.2, fat: 10.2, carbs: 0.4, sodium: 140, salt: 0.4 }],
    ["17045", "Miso vàng nhạt (shinshu miso)", { calories: 182, protein: 12.5, fat: 6, carbs: 21.9, sodium: 4900, salt: 12.4 }],
    ["04046", "Natto (đậu nành lên men)", { calories: 184, protein: 16.5, fat: 10, carbs: 12.1, fiber: 9.5, sodium: 2 }],
    ["14032", "Dầu gan cá tuyết", { calories: 853, fat: 99.8, vitaminA: 37000, fiber: null }],
  ])("has %s %s as in the table", (code, nameVi, values) => {
    expect(food(code)).toMatchObject({ nameVi, ...values });
  });

  // Glucose, fructose, galactose, sucrose, maltose, lactose and trehalose, added up by hand from the carbohydrate table.
  it.each([
    ["03003", "Đường trắng", 99.3],
    ["01088", "Cơm trắng", 0.1],
    ["07107", "Chuối", 15.5],
    ["13003", "Sữa tươi", 4.4],
    ["16045", "Cà phê đen", 0],
    // Not one of the sugars is measured, or the food is not in that table.
    ["10292", "Hàu", null],
    ["10134", "Cá hồi", null],
  ])("has the sugars of %s %s", (code, _name, sugars) => {
    expect(food(code).sugars).toBe(sugars);
  });

  it("never has clearly more sugar than carbohydrates", () => {
    // Carbohydrates are what is left after everything else was measured, sugars are measured themselves, so they
    // can be a little more.
    const wrong = MEXT_FOODS.filter(({ sugars, carbs }) => sugars !== null && sugars > carbs * 1.1 + 3);
    expect(wrong).toEqual([]);
    expect(MEXT_FOODS.filter(({ sugars }) => sugars !== null)).toHaveLength(1094);
  });

  // Corrections MEXT published on 2026-03-27.
  it.each([
    ["06372", { carbs: 4.3 }],
    ["10470", { carbs: 12.2 }],
    ["11183", { calories: 241 }],
    ["17036", { calories: 116 }],
  ])("has the corrected values of %s", (code, values) => {
    expect(food(code)).toMatchObject(values);
  });

  it("leaves out the four foods without a measured salt, protein or fat", () => {
    expect(MEXT_FOODS).toHaveLength(2534);
    expect(["09059", "13059", "16014", "16015"].filter(food)).toEqual([]);
  });

  it("has a number for everything a food must have, in a range a food can have", () => {
    const wrong = MEXT_FOODS.filter(({ calories, protein, fat, carbs, sodium }) =>
      ![calories, protein, fat, carbs, sodium].every((value) => Number.isFinite(value) && value >= 0) ||
      calories > 900 || protein + fat + carbs > 101 || sodium > 40000);
    expect(wrong).toEqual([]);
  });

  it("has the salt of the table when it is worked out from the sodium", () => {
    // Both are rounded to two digits in the table.
    const wrong = MEXT_FOODS.filter(({ sodium, salt }) =>
      Math.abs((sodium * 2.54) / 1000 - salt!) > 0.06 + 0.05 * salt!);
    expect(wrong).toEqual([]);
  });

  it("never has more saturated fat than fat", () => {
    expect(MEXT_FOODS.filter(({ fat, saturatedFat }) => saturatedFat !== null && saturatedFat > fat + 0.05)).toEqual([]);
  });

  it.each(["code", "nameVi", "nameJa"] as const)("has another %s for every food", (key) => {
    const seen = new Set<string>();
    expect(MEXT_FOODS.map((row) => row[key].toLowerCase()).filter((name) => !name || seen.size === seen.add(name).size)).toEqual([]);
  });

  it("has names a list can show", () => {
    const wrong = MEXT_FOODS.filter(({ nameVi, nameJa, also }) =>
      /[぀-ヿ一-鿿]/.test(nameVi) || !/[぀-ヿ一-鿿]/.test(nameJa) ||
      [nameVi, nameJa, ...also].some((name) => /^\s|\s$|\s\s|[|\n;]/.test(name) || !foldText(name)));
    expect(wrong).toEqual([]);
  });
});

describe("the ingredients", () => {
  it("are foods of the table", () => {
    const codes = new Set(MEXT_FOODS.map(({ code }) => code));
    expect([...INGREDIENT_CODES].filter((code) => !codes.has(code))).toEqual([]);
    expect(INGREDIENT_CODES.size).toBe(1204);
  });

  it("have every meat, fish and egg that is raw or not cooked yet", () => {
    const wrong = MEXT_FOODS.filter(({ code, group, nameVi, original }) =>
      ["10", "11", "12"].includes(group) && !INGREDIENT_CODES.has(code) &&
      // 生干し 焼き was dried half and then grilled.
      (/(^|\s)生(?!干し 焼き$)/.test(original) || /(^|\s)sống($|[\s,)])|chưa (nướng|nấu|chiên|rim)/.test(nameVi)));
    expect(wrong).toEqual([]);
  });

  it("have meat, fish and roe that were salted, dried, smoked or put in vinegar but never cooked", () => {
    const uncooked = /(開き|丸|みりん)干し|塩蔵|塩漬|塩辛|甘酢漬|すり身|生ハム|ベーコン|[べに][にし].* くん製|イクラ|すじこ|めんたいこ|しめさば|うるか|めふん|塩(ます|だら|ほっけ|さば|ざけ)|(粒|練り)うに|からすみ|このわた|がん漬|ふなずし|アンチョビ/;
    const wrong = MEXT_FOODS.filter(({ code, group, original }) =>
      ["10", "11"].includes(group) && !INGREDIENT_CODES.has(code) && uncooked.test(original) && !/焼|ゆで|いため/.test(original));
    expect(wrong).toEqual([]);
  });

  it("have every food that is still to be cooked, mixed or thinned", () => {
    const wrong = MEXT_FOODS.filter(({ code, nameVi }) =>
      !INGREDIENT_CODES.has(code) && /chưa (nướng|nấu|chiên|rim|luộc|pha|hấp|xả)|cần pha/.test(nameVi));
    expect(wrong).toEqual([]);
  });

  it.each([
    ["01083", true], ["01088", false], // rice, cooked rice
    ["12004", true], ["12005", false], // raw egg, boiled egg
    ["12008", true], // liquid egg with sugar, which is raw
    ["10134", true], ["10136", false], // salmon, grilled
    ["10253", true], // tuna, though it is eaten as sashimi
    ["11181", true], ["11175", false], // raw ham, boiled ham
    ["10140", true], ["10204", true], ["10151", true], // salted roe, roe with chili, smoked salmon
    ["06182", false], ["06312", false], ["06267", true], // tomato and lettuce, raw spinach
    ["04032", false], ["07148", false], ["13003", false], // tofu, apple, milk
    ["17007", true], ["14001", true], ["03003", true], // soy sauce, olive oil, sugar
    ["18007", true], ["18018", false], // croquette before and after frying
  ])("say of %s: %p", (code, ingredient) => {
    expect(toFoodRow(food(code)).isIngredient).toBe(ingredient);
  });
});

describe("toFoodRow", () => {
  it("makes the row of the Food table", () => {
    expect(toFoodRow(food("01088"))).toMatchObject({
      sourceCode: "MEXT:01088",
      foodName: "Cơm trắng (ごはん 精白米)",
      nameVi: "Cơm trắng",
      nameJa: "ごはん（精白米）",
      calories: 156, sodium: 1, sugars: 0.1, saturatedFat: 0.1,
      servingSize: 100, servingUnit: "g", isVerified: true, userId: null, category: null, fdcId: null,
    });
  });

  it("keeps every name to search by between bars, the one of the table included", () => {
    const { searchNames } = toFoodRow(food("01088"));
    expect(searchNames).toMatch(/^\|Cơm trắng\|ごはん（精白米）\|.*\|$/);
    for (const name of ["cơm", "ご飯", "こめ 精白米 うるち米"]) expect(searchNames).toContain(`|${name}|`);
  });

  const foodsNamed = (word: string) =>
    MEXT_FOODS.filter((food) => toFoodRow(food).searchNames!.toLowerCase().includes(`|${word}|`)).map(({ code }) => code);

  it.each([
    ["カレイ", "10100"], ["かつおぶし", "10092"], ["ヤクルト", "13028"], ["カルピス", "13029"], ["スパム", "11317"], ["干し芋", "02009"],
    ["ホルモン", "11098"], ["lòng lợn", "11169"], ["タイ米", "01152"], ["hạt óc chó", "05014"], ["うぐいすきな粉", "04096"], ["テラピア", "10212"],
  ])("knows %s, an everyday word the table does not use", (word, code) => {
    expect(foodsNamed(word)).toContain(code);
  });

  it.each([["おはぎ", "06300"], ["さけ", "10140"], ["たら", "10207"], ["まめ", "11093"], ["なめたけ", "08020"]])(
    "does not find by %s food %s, which a note of the table calls so", (word, code) => {
      expect(foodsNamed(word)).not.toContain(code);
    });

  it("leaves sugars that were not measured unknown", () => {
    expect(toFoodRow(food("10134")).sugars).toBeNull();
  });

  it("writes 0 for a fibre that was not measured, because the column needs a number", () => {
    expect(food("10390").fiber).toBeNull();
    expect(toFoodRow(food("10390")).fiber).toBe(0);
  });
});
