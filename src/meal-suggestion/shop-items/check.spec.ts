import { allergyGroup } from "../../food-labels/allergens";
import type { AllergenKey } from "../../food-labels/types";
import { good as salmon } from "./__fixtures__/shop-items.fixture";
import { findItemProblems, findListProblems, findSimpleProblems, namesRawOrAlcohol } from "./check";
import { ALLERGY_LABELS } from "./ingredients";
import type { MainMeal, ShopItem, SimpleItem } from "./types";

const MEALS: MainMeal[] = ["breakfast", "lunch", "dinner"];
const readOn = "2026-12-30";
const source = (ref: string, date = readOn) => ({ ref, readOn: date });

const good: ShopItem = { ...salmon, meals: MEALS, sources: [source("https://example.com/a"), source("https://example.com/b")] };

const problemsWith = (change: Partial<ShopItem>) => findItemProblems({ ...good, ...change });
const only = (problem: string) => [`${good.code}: ${problem}`];
const figures = (change: Partial<ShopItem["nutrients"]>) => ({ nutrients: { ...good.nutrients, ...change } });
const named = (language: "vi" | "ja" | "en", value: string) => ({ name: { ...good.name, [language]: value } });
/** Every allergen listed, so that a new name brings no allergen problem of its own. */
const renamed = (vi: string) => ({ ...named("vi", vi), allergens: [...new Set(ALLERGY_LABELS.flatMap(allergyGroup))] });

describe("findItemProblems", () => {
  it("accepts a good item", () => expect(findItemProblems(good)).toEqual([]));

  it.each<[string, Partial<ShopItem>]>([
    ["bad code", { code: "SHOP:Onigiri" }],
    ["missing text", { portion: { ...good.portion, en: " " } }],
    ["bad figure", figures({ saltG: NaN })],
    ["energy does not match", figures({ calories: 300 })],
    ["more saturated fat than fat", figures({ saturatedFatG: 3 })],
    ["no meals", { meals: [] }],
    ["bad sources", { sources: [good.sources[0], good.sources[0]] }],
    ["bad sources", { sources: [source("MEXT:99999")] }],
    ["allergens of the name are missing: fish", { allergens: ["soy"] }],
    ["potassium food not marked", { name: { vi: "Cơm nắm khoai lang", ja: "さつまいもおにぎり", en: "Sweet potato rice ball" } }],
    ["raw or alcohol", { name: { vi: "Cơm cá ngừ", ja: "ねぎとろ丼", en: "Tuna bowl" } }],
    ["two servings", { role: "protein" }],
    ["vegetable not marked", { role: "vegetable", maxServings: 1 }],
    ["full meal without protein", { role: "full_meal", maxServings: 1 }],
  ])("finds: %s", (problem, change) => expect(problemsWith(change)).toEqual([`${change.code ?? good.code}: ${problem}`]));

  it.each(["SHOP:", "SCAN:1", "SHOP:a b", "xSHOP:a"])("refuses the code %s", (code) =>
    expect(problemsWith({ code: code as ShopItem["code"] })).toEqual([`${code}: bad code`]));

  it.each(["vi", "ja", "en"] as const)("wants the name and the portion in %s", (language) => {
    expect(problemsWith(named(language, ""))).toEqual(only("missing text"));
    expect(problemsWith({ portion: { ...good.portion, [language]: " " } })).toEqual(only("missing text"));
  });

  const nutrientKeys = ["calories", "proteinG", "fatG", "carbsG", "saltG", "saturatedFatG"] as const;
  it.each(nutrientKeys.flatMap((key) => [NaN, Infinity, -1].map((value) => [key, value] as const)))(
    "refuses %s of %s",
    (key, value) => expect(problemsWith(figures({ [key]: value }))).toContain(`${good.code}: bad figure`),
  );

  it.each([NaN, Infinity, -1, 0])("refuses a portion of %s grams", (portionGrams) =>
    expect(problemsWith({ portionGrams })).toEqual(only("bad figure")));

  it("refuses no energy, but not other nutrients of zero or an unknown saturated fat", () => {
    expect(problemsWith(figures({ calories: 0, proteinG: 0, fatG: 0, carbsG: 0 }))).toEqual(only("bad figure"));
    expect(problemsWith(figures({ saltG: 0, saturatedFatG: 0 }))).toEqual([]);
    expect(problemsWith(figures({ saturatedFatG: null }))).toEqual([]);
  });

  // 4 × 5.5 + 9 × 2.5 + 4 × 37 = 192.5, so 150 to 250 kcal is close enough.
  it.each([[149, false], [150, true], [250, true], [251, false]])("compares %s kcal with the nutrients", (calories, fits) =>
    expect(problemsWith(figures({ calories }))).toEqual(fits ? [] : only("energy does not match")));

  it("allows saturated fat above the fat only by the rounding", () => {
    expect(problemsWith(figures({ saturatedFatG: 2.55 }))).toEqual([]);
    expect(problemsWith(figures({ saturatedFatG: 2.56 }))).toEqual(only("more saturated fat than fat"));
  });

  it.each<[string, ShopItem["sources"]]>([
    ["one MEXT food", [source("MEXT:01088")]],
    ["two photos", [source("PHOTO:a"), source("PHOTO:b")]],
    ["two labels and a MEXT food", [...good.sources, source("MEXT:01088")]],
  ])("accepts as sources %s", (_, sources) => expect(problemsWith({ sources })).toEqual([]));

  it.each<[string, ShopItem["sources"]]>([
    ["none", []],
    ["a single label", [source("https://example.com/a")]],
    ["one label beside a MEXT food", [source("PHOTO:a"), source("MEXT:01088")]],
    ["a page without https", [...good.sources, source("http://example.com/c")]],
    ["an empty page address", [...good.sources, source("https://")]],
    ["a photo without a name", [...good.sources, source("PHOTO:")]],
    ["some other text", [...good.sources, source("a label")]],
    ["a MEXT code that is not five digits", [source("MEXT:1088")]],
    ["a MEXT code with text after it", [source("MEXT:01088 rice")]],
    ["a day written the other way", [source("MEXT:01088", "30-12-2026")]],
    ["a month that does not exist", [source("MEXT:01088", "2026-13-01")]],
    ["a day that does not exist", [source("MEXT:01088", "2026-02-30")]],
    ["a time after the day", [source("MEXT:01088", "2026-12-30T00:00")]],
  ])("refuses as sources: %s", (_, sources) => expect(problemsWith({ sources })).toEqual(only("bad sources")));

  it("lists every allergen the names tell and the item leaves out", () =>
    expect(problemsWith({ ...named("en", "Salmon rice ball with egg"), allergens: [] }))
      .toEqual(only("allergens of the name are missing: egg, fish")));

  it.each(["vi", "ja", "en"] as const)("looks for potassium food in the %s name", (language) => {
    const banana = named(language, { vi: "Chuối", ja: "バナナ", en: "Banana" }[language]);
    expect(problemsWith(banana)).toEqual(only("potassium food not marked"));
    expect(problemsWith({ ...banana, highPotassium: true })).toEqual([]);
  });

  it.each([
    "刺身", "さしみ", "寿司", "すし", "鮨", "海鮮丼", "ねぎとろ", "ネギトロ", "たたき", "ユッケ", "いくら", "イクラ", "明太子", "生卵",
    "生たまご", "生玉子", "生タマゴ", "なま卵", "卵かけ", "温泉卵", "半熟", "ビール", "酒", "ワイン", "チューハイ", "ハイボール", "ﾋﾞｰﾙ",
  ])("finds raw food or alcohol in Japanese: %s", (word) =>
    expect(problemsWith(named("ja", `鮭の${word}セット`))).toContain(`${good.code}: raw or alcohol`));

  it.each([
    "Cá sống", "Cá hồi sống", "Trứng sống", "Trứng gà sống", "CÁ SỐNG", "Cá sống".normalize("NFD"), "Rượu gạo", "Bia lon",
    "Cơm sushi", "Sashimi cá hồi", "Set (sushi)",
  ])("finds raw food or alcohol by the word: %s", (name) =>
    expect(problemsWith(renamed(name))).toEqual(only("raw or alcohol")));

  it.each([
    "Cơm cá hồi ăn kèm bìa đậu", "Mì Biang", "Sushirito cá", "Rau sống", "Cá và giá sốngsánh", "Cà chua sống",
  ])("does not take a part of a word for one: %s", (name) => expect(problemsWith(renamed(name))).toEqual([]));

  it("allows two servings of rice starch only", () => {
    expect(problemsWith({ style: "bread" })).toEqual(only("two servings"));
    expect(problemsWith({ style: "bread", maxServings: 1 })).toEqual([]);
  });

  it("accepts a marked vegetable item", () =>
    expect(problemsWith({ role: "vegetable", hasVegetables: true, maxServings: 1 })).toEqual([]));

  it.each([[9.9, false], [10, true]])("asks 10 g of protein of a full meal: %s g", (proteinG, enough) =>
    expect(problemsWith({ role: "full_meal", maxServings: 1, ...figures({ proteinG }) }))
      .toEqual(enough ? [] : only("full meal without protein")));
});

describe("namesRawOrAlcohol", () => {
  it.each([
    "まぐろ刺身", "卵かけごはん", "ねぎとろ丼", "缶ビール", "芋焼酎", "レモンサワー", "Sushi cá hồi", "Trứng sống", "Bia lon", "Red wine",
    "Raw egg bowl",
    "酎ハイ", "カクテル", "ウイスキー", "ウィスキー", "まぐろ丼", "マグロ丼", "サーモン丼", "鯛のカルパッチョ", "生食用かき", "Beer", "Beers",
    "Whisky", "Whiskey", "Highball", "Highballs", "Cocktail", "Cocktails", "Vodka", "Raw fish", "Raw salmon", "Raw tuna",
    "生食", "サワー", "Raw eggs", "Wine", "Wine sauce", "ワインソース", "アルコール飲料", "Đồ uống chứa cồn",
  ])("finds %s", (name) => expect(namesRawOrAlcohol(name)).toBe(true));

  it.each([
    "鮭おにぎり", "サワークリームパン", "ゆでたまご", "Salad rau sống", "Bánh mì", "Boiled egg", "Ginger", "Twine", "Strawberry",
    "生食パン", "生食感チョコ", "サワードウ", "サワードゥ", "サワードーのパン", "サワーチェリー", "Raw eggplant", "Wine vinegar",
    "Wine-vinegar dressing", "ワインビネガー", "ワインビネガーのサラダ",
  ])("lets %s pass", (name) => expect(namesRawOrAlcohol(name)).toBe(false));

  it.each([
    "温泉たまご",
    "温泉玉子",
    "温泉タマゴ",
    "温玉うどん",
    "たまごかけご飯",
    "玉子かけご飯",
    "月見うどん",
    "月見そば",
    "月見とろろ",
    "Raw quail egg",
    "Trứng lòng đào",
    "Trứng onsen",
    "温玉ねぎ塩豚丼",
    "温玉ねぎまみれ牛丼",
    "元気温玉丼",
  ])("finds raw egg: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(true));

  it.each([
    "刺し身",
    "鉄火丼",
    "鉄火巻",
    "まぐろのお造り",
    "生がき",
    "生牡蠣",
    "生かき",
    "生うに丼",
    "生ウニ",
    "生えび",
    "生エビ",
    "生海老",
    "生サーモン",
    "Gỏi cá",
    "Hàu sống",
    "Tôm sống",
    "Hải sản sống",
    "Mực sống",
    "Cá sống",
    "Cá hồi sống",
    "Tuna tartare",
    "Ceviche",
  ])("finds raw fish and seafood: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(true));

  it.each([
    "海鮮ちらし", "ちらし丼", "特選ちらし", "ばらちらし", "ちらしずし", "漬け丼", "漬丼", "まぐろのづけ丼", "ヅケ丼", "漬けまぐろ", "しめ鯖", "しめさば", "シメサバ", "にぎり寿し",
    "〆さば", "締め鯖", "炙りしめ鯖寿し", "馬刺し", "馬刺", "牛刺し", "鶏刺し", "レバ刺し", "イカ刺し", "とろたく巻", "トロタク手巻", "トロたく", "生しらす丼", "生シラス",
    "ポキ", "ﾎﾟｷ", "サーモンポキ丼", "アヒポキ", "ポケ丼", "Poke bowl", "Ahi poke", "Poké bowl", "Cơm poke cá hồi", "Chirashi", "Chirashizushi",
    "Chirashi-don", "Basashi", "Shime saba",
    // A seasoning, which is no food of a meal either.
    "ちらし寿司の素",
  ])("finds raw fish and meat: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(true));

  it.each([
    "漬け物", "漬物", "白菜の漬け物", "しめじ", "ぶなしめじ", "豚のみそ漬け丼", "豚の味噌漬け丼", "豚のみそづけ丼", "西京漬け丼", "高菜漬け丼", "鯖の塩焼き", "ポキッと", "ポキッとチョコ",
    "ポキポキ", "ポキポキ食感", "ポッキー", "トッポキ", "ラポキ", "チーズトッポキ", "ポケモンパン", "釜揚げしらす丼", "しらす干し", "串刺し", "牛肉の串刺し", "目刺し",
    "とろとろたくさんチーズ", "お茶漬け", "Poked", "Pokeno", "Pokémon", "Poke cake", "Stick biscuits", "Bánh que", "Pocky",
  ])("does not take for raw fish or meat: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(false));

  it.each([
    "ウォッカ",
    "ウオッカ",
    "レモンハイ",
    "ウーロンハイ",
    "緑茶ハイ",
    "ジントニック",
    "マッコリ",
    "梅酒",
    "レモンサワー ドーナツ",
    "Wines",
    "White wines",
    "Whiskies",
    "Shochu",
    "Rum",
    "Champagne",
    "Lager",
    "Sake",
    "Non-alcoholic beer",
    "Đồ uống có cồn",
    "Nước trái cây có cồn",
    "Alcoholic drink",
    "Alcohol 5%",
  ])("finds alcohol: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(true));

  it.each([
    "月見バーガー",
    "生かき揚げ",
    "フルーツカクテル",
    "カクテルソース",
    "サワー種パン",
    "サワーグミ",
    "サワードーブレッド",
    "レモンハイチュウ",
    "Bún cá rau sống",
    "Cá kho, rau sống",
    "生ハム",
    "低温玉ねぎ",
    "レモンハイビスカスティー",
    "緑茶ハイカテキン",
  ])("lets an everyday food pass: %s", (name) => expect(namesRawOrAlcohol(name)).toBe(false));
});

type Change = Partial<Omit<ShopItem, "nutrients">> & Partial<ShopItem["nutrients"]>;

function changed(item: ShopItem, change: Change): ShopItem {
  const { calories, proteinG, fatG, carbsG, saltG, saturatedFatG, ...rest } = change;
  const given = Object.entries({ calories, proteinG, fatG, carbsG, saltG, saturatedFatG }).filter(([, value]) => value !== undefined);
  return { ...item, ...rest, nutrients: { ...item.nutrients, ...Object.fromEntries(given) } };
}

/** As many items of one kind, coded and named after the group. */
function group(name: string, count: number, change: Change): ShopItem[] {
  return Array.from({ length: count }, (_, i) => changed(good, {
    code: `SHOP:${name}-${i}`,
    name: { vi: `${name} ${i}`, ja: `${name} ${i}`, en: `${name} ${i}` },
    role: "soup", style: "other", maxServings: 1, hasVegetables: false, allergens: [],
    calories: 130, proteinG: 5, saltG: 0.3, saturatedFatG: 0.5, ...change,
  }));
}

/** A list with just enough of everything, filled up with soups to 45 items. */
const enough: ShopItem[] = [
  ...group("rice", 3, { role: "starch", style: "rice" }),
  ...group("bread", 3, { role: "starch", style: "bread" }),
  ...group("protein", 12, { role: "protein", proteinG: 15 }),
  ...group("vegetable", 10, { role: "vegetable", hasVegetables: true }),
  ...group("fruit", 3, { role: "fruit_dairy" }),
  ...group("soup", 14, {}),
];

/** `enough` with the items of these codes changed. */
const withChange = (codes: string[], change: Change) =>
  enough.map((item) => (codes.includes(item.code.slice("SHOP:".length)) ? changed(item, change) : item));
const codes = (name: string, from: number, to: number) => Array.from({ length: to - from }, (_, i) => `${name}-${from + i}`);
const starches = [...codes("rice", 0, 3), ...codes("bread", 0, 3)];
const forEveryMeal = (problem: (meal: MainMeal) => string) => MEALS.map(problem);

describe("findListProblems", () => {
  it("accepts a list with just enough of everything, without noodles", () => {
    expect(enough).toHaveLength(45);
    expect(findListProblems(enough)).toEqual([]);
  });

  it("counts what the list must have", () => {
    const problems = findListProblems([good, good]);
    expect(problems).toEqual(expect.arrayContaining(["duplicate SHOP:onigiri-salmon", "duplicate 鮭おにぎり", "items: 2 not 45-66",
      "protein: 0 of 12", "vegetable: 0 of 10", "bread: 0 of 3", "small starch: 0 of 1", "breakfast without Fish starch: 0 of 2",
      "lunch for the heart starch: 0 of 3"]));
  });

  it("wants 45 to 66 items", () => {
    expect(findListProblems(enough.slice(0, -1))).toEqual(["items: 44 not 45-66"]);
    expect(findListProblems([...enough, ...group("more", 21, {})])).toEqual([]);
    expect(findListProblems([...enough, ...group("more", 22, {})])).toEqual(["items: 67 not 45-66"]);
  });

  it("finds a code or a Japanese name used twice, and names it once", () => {
    expect(findListProblems(withChange(["soup-1", "soup-2"], { code: "SHOP:soup-0" }))).toEqual(["duplicate SHOP:soup-0"]);
    const name = { vi: "x", ja: "soup 0", en: "x" };
    expect(findListProblems(withChange(["soup-1", "soup-2"], { name }))).toEqual(["duplicate soup 0"]);
  });

  it.each<[string, ShopItem[]]>([
    ["protein: 11 of 12", withChange(["protein-0"], { proteinG: 14.9 })],
    ["vegetable: 9 of 10", withChange(["vegetable-0"], { role: "soup" })],
    ["rice: 2 of 3", withChange(["rice-0"], { style: "other" })],
    ["rice: 2 of 3", withChange(["rice-0"], { role: "soup" })],
    ["bread: 2 of 3", withChange(["bread-0"], { style: "other" })],
    ["plain fruit: 2 of 3", withChange(["fruit-0"], { saltG: 0.31 })],
    ["plain fruit: 2 of 3", withChange(["fruit-0"], { highPotassium: true })],
    ["plain starch: 2 of 3", withChange(starches.slice(2), { saltG: 0.61 })],
  ])("finds: %s", (problem, list) => expect(findListProblems(list)).toEqual([problem]));

  it("counts a full meal as rice or bread", () =>
    expect(findListProblems(withChange(["rice-0", "bread-0"], { role: "full_meal", proteinG: 10 }))).toEqual([]));

  it("does not count a plain starch that is rich in potassium", () =>
    expect(findListProblems(withChange(starches.slice(2), { highPotassium: true }))).toContain("plain starch: 2 of 3"));

  it("accepts a plain starch up to 0.6 g of salt", () =>
    expect(findListProblems(withChange(starches.slice(1), { saltG: 0.6 }))).toEqual([]));

  describe("small starch", () => {
    const [first, ...others] = starches;
    const oneSmall = withChange(others, { calories: 141 });
    const breakIt = (change: Change) => oneSmall.map((item) => (item.code === `SHOP:${first}` ? changed(item, change) : item));

    it("is met by one item of 140 kcal and 0.3 g of salt", () =>
      expect(findListProblems(breakIt({ calories: 140, saltG: 0.3 }))).toEqual([]));

    it.each<[string, Change]>([
      ["more energy", { calories: 141 }],
      ["more salt", { saltG: 0.31 }],
      ["wheat", { allergens: ["wheat"] }],
      ["much potassium", { highPotassium: true }],
    ])("is not met with %s", (_, change) => expect(findListProblems(breakIt(change))).toEqual(["small starch: 0 of 1"]));
  });

  const allergies = ALLERGY_LABELS.flatMap((label) => allergyGroup(label).map((key) => [label, key] as const));
  it.each(allergies)("leaves two of each kind for every meal without %s: %s", (label, key) => {
    const allergens = [key];
    const list = enough.map((item) => {
      const [name, i] = item.code.slice("SHOP:".length).split("-");
      const kept = (name === "rice" || name === "protein" || name === "vegetable") && i === "0";
      return kept || name === "fruit" || name === "soup" ? item : changed(item, { allergens });
    });
    expect(findListProblems(list)).toEqual(expect.arrayContaining(MEALS.flatMap((meal) =>
      ["starch", "protein", "vegetable"].map((kind) => `${meal} without ${label} ${kind}: 1 of 2`))));
  });

  it("asks nothing more once two of a kind are left", () =>
    expect(findListProblems(withChange(starches.slice(2), { allergens: ["soy"] }))).toEqual([]));

  it("counts a soup with vegetables as the vegetables of a meal", () => {
    const oneLeft = withChange(codes("vegetable", 1, 10), { allergens: ["soy"] });
    expect(findListProblems(oneLeft))
      .toEqual(forEveryMeal((meal) => `${meal} without Soy vegetable: 1 of 2`));
    const list = oneLeft.map((item) => (item.code === "SHOP:soup-0" ? changed(item, { hasVegetables: true }) : item));
    expect(findListProblems(list)).toEqual([]);
  });

  it("counts a full meal as starch and as protein", () => {
    const list = withChange([...starches.slice(1), ...codes("protein", 1, 12)], { allergens: ["soy"] })
      .map((item) => (item.code === "SHOP:soup-0" ? changed(item, { role: "full_meal", proteinG: 10 }) : item));
    expect(findListProblems(list)).toEqual([]);
  });

  it("counts an item only for its own meals", () => {
    const list = withChange(codes("protein", 1, 12), { meals: ["breakfast", "lunch"] });
    expect(findListProblems(list)).toEqual([
      ...ALLERGY_LABELS.map((label) => `dinner without ${label} protein: 1 of 2`),
      "dinner for the heart protein: 1 of 3",
    ]);
  });

  it.each<[string, Change]>([
    ["no saturated fat figure", { saturatedFatG: null }],
    ["a saturated fat that is no number", { saturatedFatG: NaN }],
    ["much potassium", { highPotassium: true }],
  ])("leaves out of the heart meals an item with %s", (_, change) => {
    expect(findListProblems(withChange(codes("protein", 3, 12), change))).toEqual([]);
    expect(findListProblems(withChange(codes("protein", 2, 12), change)))
      .toEqual(forEveryMeal((meal) => `${meal} for the heart protein: 2 of 3`));
    expect(findListProblems(withChange(codes("vegetable", 2, 10), change)))
      .toEqual(forEveryMeal((meal) => `${meal} for the heart vegetable: 2 of 3`));
  });
});

describe("findSimpleProblems", () => {
  const toast: SimpleItem = {
    code: "SHOP:toast",
    name: { vi: "Bánh mì gối", ja: "食パン", en: "Sliced bread" },
    portion: { vi: "2 lát", ja: "2枚", en: "2 slices" },
    role: "starch", style: "bread", meals: ["breakfast"], hasVegetables: false, maxServings: 1,
    mext: "01026", grams: 120, addedOn: "2026-12-30",
  };

  it.each<[string, string, AllergenKey[] | undefined, boolean]>([
    ["a ready dish without it", "18033", undefined, true],
    ["a ready dish with none", "18033", [], true],
    ["a ready dish", "18033", ["soy"], false],
    ["a bun without it", "15035", undefined, true],
    ["a bun with none", "15035", [], true],
    ["a salted food without it", "10164", undefined, true],
    ["a salted food looked at", "06180", [], false],
    ["a plain food", "01088", undefined, false],
  ])("asks for allergens written by hand: %s", (_, mext, contains, missing) =>
    expect(findSimpleProblems({ ...toast, mext, contains })).toEqual(missing ? ["SHOP:toast: contains is missing"] : []));
});
