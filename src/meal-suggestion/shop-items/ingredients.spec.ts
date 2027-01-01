import { isKnownAllergy } from "../../food-labels/allergens";
import { ALLERGY_LABELS, allergensOfNames, namesPotassiumFood, readIngredients } from "./ingredients";

describe("ALLERGY_LABELS", () => {
  it("holds the ten allergies of the profile, each one known to the app", () => {
    expect(ALLERGY_LABELS).toEqual([
      "Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame", "Buckwheat (soba)",
    ]);
    expect(ALLERGY_LABELS.filter((label) => !isKnownAllergy(label))).toEqual([]);
  });
});

describe("readIngredients", () => {
  it.each([
    ["鶏むね肉、食塩、馬鈴薯でん粉、（一部に鶏肉を含む）", [], false],
    ["豚肉、ばれいしょ、味噌、（一部に豚肉・大豆・卵を含む）", ["egg", "soy"], true],
    ["食塩\n本品製造工場では、えびを含む製品を製造しています。", ["shrimp"], false],
    ["フライドポテト", [], true],
    ["春雨、食塩、塩化Ｋ", [], true],
  ])("reads %s", (text, allergens, potassiumFood) => expect(readIngredients(text)).toEqual({ allergens, potassiumFood }));

  it.each(["塩化カリ\nウム", "塩化\nカリウム", "塩化 K"])("finds potassium salt split by white space: %j", (text) => {
    expect(readIngredients(text).potassiumFood).toBe(true);
  });

  it("lists allergens by the alphabet, not in the order of the detector", () => {
    expect(readIngredients("えび、小麦、卵").allergens).toEqual(["egg", "shrimp", "wheat"]);
  });
});

describe("namesPotassiumFood", () => {
  it.each([
    "Bánh chuối", "Canh khoai tây", "Banana", "Sweet potatoes", "Potato chips", "バナナ", "さつま芋の甘煮", "焼き芋", "ﾎﾟﾃﾄサラダ",
    "ばれいしょ", "バレイショ", "かんしょ", "カンショ", "甘藷",
    "ばれいしょでん粉、じゃがいも",
  ])("finds one in %s", (text) => expect(namesPotassiumFood(text)).toBe(true));

  it.each([
    "馬鈴しょ", "馬鈴藷", "ばれい薯", "バレイ薯", "甘しょ", "薩摩芋", "馬れいしょ", "紫いも", "紫芋", "干しいも", "干し芋", "ほしいも",
  ])("knows %s, but not its starch", (tuber) => {
    expect(namesPotassiumFood(tuber)).toBe(true);
    expect(namesPotassiumFood(`${tuber}でん粉`)).toBe(false);
  });

  it.each([
    "甘しょ", "甘しょ、食塩", "甘しょ（国産）", "蒸し甘しょ", "甘\nしょ", "甘し\nょ", "甘しょうゆ、甘しょ",
    "甘しょ（糖漬け）", "甘しょ（糖液漬け）", "甘しょ\n糖類", "甘しょ糖蜜漬け", "甘しょ（うがい）",
  ])(
    "takes %j for sweet potato",
    (text) => expect(namesPotassiumFood(text)).toBe(true),
  );

  it.each(["甘しょうゆ", "甘しょう油", "甘しょうが", "甘しょ糖", "甘しょ糖、食塩"])("does not take %s for sweet potato", (text) => {
    expect(namesPotassiumFood(text)).toBe(false);
  });

  it.each([
    "Bánh khoai mì", "Chè khoai môn", "Cơm trắng",
    "馬鈴薯でん粉", "ばれいしょでんぷん", "じゃがいも澱粉", "甘藷デンプン", "ポテトでん粉",
  ])("finds none in %s", (text) => expect(namesPotassiumFood(text)).toBe(false));
});

describe("allergensOfNames", () => {
  it("finds what the name alone tells, in any language", () => {
    expect(allergensOfNames({ vi: "Cơm nắm cá hồi", ja: "おにぎり", en: "Rice ball" })).toEqual(["fish"]);
    expect(allergensOfNames({ vi: "Bánh mì gối", ja: "食パン", en: "Sliced bread" })).toEqual(["barley_rye", "milk", "soy", "wheat"]);
  });

  it("reads the Japanese name as ingredient text too", () => {
    // Only the detector of ingredient text knows 海老.
    expect(allergensOfNames({ vi: "Cơm nắm", ja: "海老おにぎり", en: "Rice ball" })).toEqual(["shrimp"]);
  });
});
