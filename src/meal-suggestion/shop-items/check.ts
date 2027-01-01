import { matcher, toText } from "../../advice/advice-text";
import { allergyGroup } from "../../food-labels/allergens";
import { MEXT_FOODS, MEXT_SOURCE_PREFIX } from "../../meal-planning/mext-foods/mext-foods";
import { sodiumMgToSaltG } from "../../nutrition/japan-limits";
import { mextFood } from "./combine";
import { ALLERGY_LABELS, allergensOfNames, namesPotassiumFood } from "./ingredients";
import type { MainMeal, ShopItem, SimpleItem } from "./types";

const MEALS: MainMeal[] = ["breakfast", "lunch", "dinner"];

const rawOrAlcohol = matcher({
  ja: [
    // Raw or soft egg.
    "生卵", "生たまご", "生玉子", "生タマゴ", "なま卵", "卵かけ", "玉子かけ", "たまごかけ", "タマゴかけ", "温泉卵", "温泉玉子",
    "温泉たまご", "温泉タマゴ", "(?<![低常室高保])温玉", "半熟", "月見(?:うどん|そば|蕎麦|とろろ)",
    // Raw fish, seafood and meat.
    "刺身", "刺し身", "さしみ", "お造り", "寿[司し]", "すし", "鮨", "ちらし", "海鮮丼", "鉄火(?:丼|巻)", "まぐろ丼", "マグロ丼", "サーモン丼",
    "ねぎとろ", "ネギトロ", "たたき", "ユッケ", "いくら", "イクラ", "明太子", "カルパッチョ", "生食(?!パン|感)",
    "生(?:がき|ガキ|牡蠣|(?:かき|カキ)(?!揚|あげ|氷))", "生(?:うに|ウニ|えび|エビ|海老|サーモン|しらす|シラス)",
    // Meat in miso and the like is cooked.
    "(?<!味噌|みそ|西京|粕|麹|高菜)(?:漬け?|づけ|ヅケ)丼", "漬け(?:まぐろ|マグロ|鮪)",
    "(?:[しシ][めメ]|〆|締め)(?:鯖|さば|サバ)", "[馬牛鶏鳥鹿]刺", "(?:レバー?|イカ|いか|タコ|たこ)刺し", "(?:とろ|トロ)(?:たく|タク)(?!さん)",
    // Raw fish in cubes, and not トッポキ, which is rice cake, or the sound of a snack.
    "(?<![ットラ]|ポキ)ポキ(?!ッ|ポキ)", "ポケ(?:丼|ボウル)",
    // Alcohol.
    "酒", "焼酎", "アルコール飲料", "ビール", "ワイン(?!ビネガー)", "ウイスキー", "ウィスキー", "ウ[ォオ]ッカ", "ジントニック",
    "マッコリ", "(?<!フルーツ)カクテル(?!ソース)",
    "ハイボール", "チューハイ", "酎ハイ", "(?:レモン|ウーロン|緑茶)ハイ(?!チュウ|ビスカス|カテキン)",
    // "ドー(?!ナ)" is sourdough, but not the start of ドーナツ.
    "サワー(?!クリーム|チェリー|グミ|種|ドウ|ドゥ|ドー(?!ナ))",
  ],
  latin: [
    // "sống" means raw only after these, and not in "rau sống", which is salad.
    "(?:cá|trứng|hàu|tôm|mực|hải sản) (?:.* )?(?<!rau )sống",
    // Raw or soft egg.
    "trứng (?:.* )?(?:lòng đào|onsen)", "raw (?:quail )?eggs?",
    // Raw fish and seafood.
    "gỏi cá", "sushi", "sashimi", "ceviche", "raw (?:fish|salmon|tuna)", "(?:tuna|salmon) tartare",
    "pok[eé](?! cakes?)", "chirashi(?:zushi)?", "shime ?saba", "basashi",
    // Alcohol. "sake" is also salmon in romaji: leaving that out is the safe side.
    "rượu", "(?:có|chứa) cồn", "alcohol(?:ic)?", "bia", "beers?", "lager", "wines?(?! vinegar)", "champagne", "sake", "shochu",
    "vodka", "rum", "whisk(?:e?ys?|ies)", "highballs?", "cocktails?",
  ],
});

const EGG = "(?:卵|たまご|タマゴ|玉子)";
// Two lines of a list are joined, and 落花生 before 食塩 or 卵 is no raw food.
const RAW = "(?<!落花)生";
// What tells of a drink, of raw or soft egg, or of raw fish. 酒, ワイン, リキュール and the like are usual in sauces and
// cakes, and アルコール alone keeps food fresh, so they may pass: a drink made of them is known by its name.
const rawOrAlcoholIngredient = new RegExp([
  "ウ[ォオ][ッツ]カ", "スピリッツ", "ホップ", "焼酎", "アルコール(?:分|度数|[(:]?\\d)",
  `${RAW}の?鶏?${EGG}`, `${EGG}[黄白]?\\(生\\)`, `温泉${EGG}`, "半熟", "いくら", "イクラ", `${RAW}食(?!パン|感|塩)`, "刺し?身", "さしみ",
].join("|"));

/** Whether a food name tells of raw fish, raw egg or alcohol, which are never suggested. */
export function namesRawOrAlcohol(text: string): boolean {
  return rawOrAlcohol(toText(text.normalize("NFKC")));
}

/** The same of an ingredient list, which comes without spaces and as evenJapanese writes it. */
export function listsRawOrAlcohol(ingredients: string): boolean {
  return rawOrAlcoholIngredient.test(ingredients);
}

function hasBadFigure({ nutrients, portionGrams }: ShopItem): boolean {
  const { saturatedFatG, ...required } = nutrients;
  const figures = [...Object.values(required), portionGrams, ...(saturatedFatG === null ? [] : [saturatedFatG])];
  return figures.some((figure) => !Number.isFinite(figure) || figure < 0) || portionGrams === 0 || nutrients.calories === 0;
}

function energyDiffers({ calories, proteinG, fatG, carbsG }: ShopItem["nutrients"]): boolean {
  return Math.abs(calories - (4 * proteinG + 9 * fatG + 4 * carbsG)) > 20 + 0.15 * calories;
}

/** A real day written YYYY-MM-DD. */
function isDay(text: string): boolean {
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

const isLabel = (ref: string) => /^(?:https:\/\/|PHOTO:)./.test(ref);

function isMextFood(ref: string): boolean {
  if (!ref.startsWith(MEXT_SOURCE_PREFIX)) return false;
  const code = ref.slice(MEXT_SOURCE_PREFIX.length);
  return /^\d{5}$/.test(code) && MEXT_FOODS.some((food) => food.code === code);
}

function hasBadSources(sources: ShopItem["sources"]): boolean {
  const labels = new Set(sources.map((source) => source.ref).filter(isLabel));
  return sources.length === 0
    || labels.size === 1
    || sources.some(({ ref, readOn }) => !(isLabel(ref) || isMextFood(ref)) || !isDay(readOn));
}

/** What is wrong with one item; empty when nothing is. */
export function findItemProblems(item: ShopItem): string[] {
  const { nutrients, role } = item;
  const names = Object.values(item.name);
  const missing = allergensOfNames(item.name).filter((key) => !item.allergens.includes(key));
  const checks: [boolean, string][] = [
    [!/^SHOP:[a-z0-9-]+$/.test(item.code), "bad code"],
    [[...names, ...Object.values(item.portion)].some((text) => !text.trim()), "missing text"],
    [hasBadFigure(item), "bad figure"],
    [energyDiffers(nutrients), "energy does not match"],
    [nutrients.saturatedFatG !== null && nutrients.saturatedFatG > nutrients.fatG + 0.05, "more saturated fat than fat"],
    [item.meals.length === 0, "no meals"],
    [hasBadSources(item.sources), "bad sources"],
    [missing.length > 0, `allergens of the name are missing: ${missing.join(", ")}`],
    [!item.highPotassium && names.some(namesPotassiumFood), "potassium food not marked"],
    [names.some(namesRawOrAlcohol), "raw or alcohol"],
    [item.maxServings === 2 && !(role === "starch" && item.style === "rice"), "two servings"],
    [role === "vegetable" && !item.hasVegetables, "vegetable not marked"],
    [role === "full_meal" && nutrients.proteinG < 10, "full meal without protein"],
  ];
  return checks.filter(([wrong]) => wrong).map(([, problem]) => `${item.code}: ${problem}`);
}

// Ready dishes and confectionery of the table, which hold ingredients that their names do not tell.
const COMPOSED_GROUPS = ["15", "18"];
// Grams per 100 g. A food of another group with more has been seasoned or processed.
const PLAIN_MAX_SALT = 0.3;

/** Whether the allergens that the table cannot tell were written by hand where they must be. */
export function findSimpleProblems(item: SimpleItem): string[] {
  const { group, sodium } = mextFood(item.code, item.mext);
  const missing = COMPOSED_GROUPS.includes(group)
    ? !item.contains?.length
    : sodiumMgToSaltG(sodium) > PLAIN_MAX_SALT && item.contains === undefined;
  return missing ? [`${item.code}: contains is missing`] : [];
}

type Test = (item: ShopItem) => boolean;

const isStarch: Test = ({ role }) => role === "starch" || role === "full_meal";
const isProtein: Test = ({ role }) => role === "protein" || role === "full_meal";
const hasVegetables: Test = (item) => item.hasVegetables;
const MEAL_PARTS: [string, Test][] = [["starch", isStarch], ["protein", isProtein], ["vegetable", hasVegetables]];

function tooFew(what: string, items: readonly ShopItem[], counts: Test, needed: number): string[] {
  const count = items.filter(counts).length;
  return count < needed ? [`${what}: ${count} of ${needed}`] : [];
}

/** The meal must have enough of each part among the items that pass. */
function tooFewForMeal(what: string, items: readonly ShopItem[], passes: Test, needed: number): string[] {
  return MEALS.flatMap((meal) => {
    const left = items.filter((item) => item.meals.includes(meal) && passes(item));
    return MEAL_PARTS.flatMap(([part, counts]) => tooFew(`${meal} ${what} ${part}`, left, counts, needed));
  });
}

const repeated = (values: string[]) => [...new Set(values.filter((value, i) => values.indexOf(value) !== i))];

/** What the list as a whole lacks; empty when it is wide enough. The items are checked by findItemProblems. */
export function findListProblems(items: readonly ShopItem[]): string[] {
  const duplicates = [...repeated(items.map((item) => item.code)), ...repeated(items.map((item) => item.name.ja))];
  const plain = (item: ShopItem, maxSaltG: number) => item.nutrients.saltG <= maxSaltG && !item.highPotassium;
  return [
    ...duplicates.map((value) => `duplicate ${value}`),
    // More than this makes putting meals together slow.
    ...(items.length < 45 || items.length > 66 ? [`items: ${items.length} not 45-66`] : []),
    ...tooFew("protein", items, (item) => item.nutrients.proteinG >= 15, 12),
    ...tooFew("vegetable", items, (item) => item.role === "vegetable", 10),
    // No noodles: the MEXT table has none that is a meal and not too salty. They come from scanned foods.
    ...(["rice", "bread"] as const).flatMap((style) =>
      tooFew(style, items, (item) => item.style === style && isStarch(item), 3)),
    ...tooFew("plain fruit", items, (item) => item.role === "fruit_dairy" && plain(item, 0.3), 3),
    ...tooFew("plain starch", items, (item) => item.role === "starch" && plain(item, 0.6), 3),
    ...tooFew("small starch", items, (item) => item.role === "starch" && item.nutrients.calories <= 140
      && plain(item, 0.3) && !item.allergens.includes("wheat"), 1),
    ...ALLERGY_LABELS.flatMap((label) => {
      const excluded = allergyGroup(label);
      return tooFewForMeal(`without ${label}`, items, (item) => !item.allergens.some((key) => excluded.includes(key)), 2);
    }),
    ...tooFewForMeal("for the heart", items,
      (item) => Number.isFinite(item.nutrients.saturatedFatG) && !item.highPotassium, 3),
  ];
}
