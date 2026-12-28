import { MEXT_FOODS, toFoodRow } from "../meal-planning/mext-foods/mext-foods";
import { findAllergens } from "./allergen-match";

describe("findAllergens", () => {
  it.each([
    ["Trứng gà", ["Eggs"], ["Eggs"]],
    ["Trứng gà", [" eggs "], [" eggs "]],
    ["Trứng gà".normalize("NFD"), ["Eggs"], ["Eggs"]],
    ["Cá hồi", ["Fish"], ["Fish"]],
    ["Cà chua", ["Fish"], []],
    ["Cám gạo", ["Fish"], []],
    ["Sữa chua", ["Milk or lactose"], ["Milk or lactose"]],
    ["Peanut butter", ["Peanuts"], ["Peanuts"]],
    ["Trứng vịt", ["Trứng"], ["Trứng"]],
    ["Thịt heo", ["Eggs", "Fish"], []],
    ["Nuts, almonds", ["Tree nuts"], ["Tree nuts"]],
    ["Prawns", ["Shellfish"], ["Shellfish"]],
    ["Soybeans, mature seeds", ["Soy"], ["Soy"]],
    ["Ice creams, vanilla", ["Milk or lactose"], ["Milk or lactose"]],
    ["Nước mắm", ["Fish"], ["Fish"]],
    ["Bánh mì", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Catfish, cooked", ["Fish"], ["Fish"]],
    ["Sardines, canned", ["Fish"], ["Fish"]],
    ["Nuts, mixed nuts", ["Tree nuts"], ["Tree nuts"]],
    ["Nuts, macadamia", ["Tree nuts"], ["Tree nuts"]],
    ["Buttermilk", ["Milk or lactose"], ["Milk or lactose"]],
    ["Kem vani", ["Milk or lactose"], ["Milk or lactose"]],
    ["Spaghetti, cooked", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Barley, pearled", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Soymilk, original", ["Soy"], ["Soy"]],
    ["Mollusks, scallop", ["Shellfish"], ["Shellfish"]],
    ["Eggplant", ["Eggs"], []],
    ["Mì soba", ["Buckwheat (soba)"], ["Buckwheat (soba)"]],
    ["Yakisoba", ["Buckwheat (soba)"], []],
  ])("%s with %j -> %j", (food, allergies, expected) => {
    expect(findAllergens(food, allergies)).toEqual(expected);
  });
});

/** The recipe maker takes foods out by their names, so the names of the food table must give the allergen away. */
describe("findAllergens on the MEXT foods", () => {
  const foods = MEXT_FOODS.map(toFoodRow).map(({ foodName, sourceCode }) => ({ foodName, code: sourceCode!.slice(5) }));
  const unseen = (label: string, codes: RegExp) =>
    foods.filter(({ code, foodName }) => codes.test(code) && findAllergens(foodName, [label]).length === 0)
      .map(({ foodName }) => foodName);

  it.each([
    ["Eggs", /^12/],
    // Milk products, and butter.
    ["Milk or lactose", /^13|^1401[789]/],
    ["Fish", /^10([01]|2[0-6])/],
    // Shellfish, prawns, crabs, squid and octopus.
    ["Shellfish", /^10(2[89]|3[0-5])/],
    ["Soy", /^040(2[3-9]|[3-5])/],
    ["Wheat or gluten", /^010(1[5-9]|[2-7])/],
    ["Peanuts", /^050(3[4-7]|4[45])/],
    ["Sesame", /^0501[789]/],
    ["Buckwheat (soba)", /^011(2[2-9]|30)/],
  ])("sees %s", (label, codes) => {
    expect(unseen(label, codes)).toEqual([]);
  });

  it("sees the wheat of dishes and cakes, and nuts", () => {
    const names = (words: string[]) => foods.filter(({ foodName }) => words.some((word) => foodName.includes(word)));
    const missed = (label: string, words: string[]) =>
      names(words).filter(({ foodName }) => findAllergens(foodName, [label]).length === 0).map(({ foodName }) => foodName);
    expect(missed("Wheat or gluten", ["うどん", "餃子", "ピザ", "ケーキ", "天ぷら", "とんかつ", "コロッケ", "クッキー"])).toEqual([]);
    expect(missed("Tree nuts", ["アーモンド", "くるみ", "カシュー", "ヘーゼル", "ピスタチオ", "マカダミア", "ペカン"])).toEqual([]);
  });

  it.each([
    ["Quả bơ (アボカド)", "Milk or lactose"], ["Dưa hấu đỏ (すいか 赤肉・生)", "Shellfish"],
    ["Dứa tươi (パイナップル 生)", "Wheat or gluten"], ["Nước cốt dừa (ココナッツミルク)", "Tree nuts"],
    ["Cơm trắng (ごはん 精白米)", "Wheat or gluten"], ["Cà rốt bỏ vỏ sống (にんじん 皮なし・生)", "Fish"],
  ])("leaves %s to a person who avoids %s", (foodName, label) => {
    expect(findAllergens(foodName, [label])).toEqual([]);
  });
});
