import { FIXTURE, pick } from "./__fixtures__/items";
import {
  badPair, brokenRule, isNatto, isOver, mainOf, type MealNeed, rebuild, toOption, usableItems, withoutAllergens,
} from "./meal-rules";
import type { ShopItemRole, ShopItemStyle, SuggestItem } from "./shop-items/types";
import type { Pick } from "./types";

const NAM: MealNeed = {
  meal: "lunch",
  portion: { energy: { min: 472.5, relaxedMin: 378, max: 693 }, proteinG: 44.1, maxSaltG: 2.8, maxSaturatedFatG: 4.9 },
  allergies: [],
  avoidPotassium: false,
  avoidNatto: false,
  needsSaturatedFat: false,
};

const needWith = (changes: Partial<MealNeed> = {}, portion: Partial<MealNeed["portion"]> = {}): MealNeed =>
  ({ ...NAM, ...changes, portion: { ...NAM.portion, ...portion } });

const SANDWICH = [pick("sandwich-chicken-egg"), pick("tuna-egg-salad"), pick("yogurt-plain"), pick("banana")];

/** A sample food with some of it changed. */
const changed = (slug: string, changes: Partial<SuggestItem>, servings: 1 | 2 = 1): Pick =>
  ({ item: { ...pick(slug).item, ...changes }, servings });

const withNutrients = (slug: string, nutrients: Partial<SuggestItem["nutrients"]>): Pick =>
  changed(slug, { nutrients: { ...pick(slug).item.nutrients, ...nutrients } });

const named = (ja: string, role: ShopItemRole = "protein", style: ShopItemStyle = "other"): SuggestItem =>
  ({ ...pick("tofu-150").item, code: `SHOP:${ja}`, name: { vi: ja, ja, en: ja }, role, style });

const byCode = (items: readonly SuggestItem[]) => new Map(items.map((item) => [item.code as string, item]));

const codes = (items: readonly SuggestItem[]) => items.map((item) => item.code.replace("SHOP:", ""));

it.each<[Pick[], [number, number, number], string | null]>([
  [[pick("cup-noodle"), pick("onigiri-salmon")], [525, 15, 6], "salt"],
  [[pick("onigiri-salmon"), pick("tonjiru"), pick("tuna-egg-salad")], [386, 20, 4.1], "salt"],
  // The spec says this one passes; the shared rules ask for a protein food.
  [[pick("onigiri-salmon", 2), pick("tuna-egg-salad"), pick("yogurt-plain"), pick("banana")], [574, 19, 2.6], "protein"],
  [SANDWICH, [485, 29, 2], null],
])("knows the meals of the spec", (picks, [calories, proteinG, saltG], rule) => {
  expect(toOption(picks).totals).toMatchObject({ calories, proteinG, saltG });
  expect(brokenRule(picks, NAM)).toBe(rule);
});

it("describes a meal by its foods sorted by code, and leaves saturated fat unknown when one food has none", () => {
  const option = toOption([pick("yogurt-plain"), pick("tuna-egg-salad"), pick("sandwich-chicken-egg"), pick("banana")]);

  expect(option.key).toBe("SHOP:bananax1+SHOP:sandwich-chicken-eggx1+SHOP:tuna-egg-saladx1+SHOP:yogurt-plainx1");
  expect(option.items.map(({ code, servings }) => `${code}x${servings}`).join("+")).toBe(option.key);
  expect(option.totals.saturatedFatG).toBeNull();
});

it("rounds the totals and counts the servings", () => {
  const option = toOption([pick("onigiri-salmon", 2), pick("tofu-150"), pick("green-salad")]);

  expect(option.key).toBe("SHOP:green-saladx1+SHOP:onigiri-salmonx2+SHOP:tofu-150x1");
  expect(option.totals).toEqual({ calories: 462, proteinG: 17.5, saltG: 2.1, saturatedFatG: 1.4 });
});

it.each<[string, Partial<MealNeed>, Partial<MealNeed["portion"]>, string]>([
  ["an allergy to eggs", { allergies: ["Eggs"] }, {}, "allergen"],
  ["potassium to avoid", { avoidPotassium: true }, {}, "potassium"],
  ["saturated fat needed", { needsSaturatedFat: true }, {}, "saturated_fat"],
  ["less saturated fat allowed", {}, { maxSaturatedFatG: 4 }, "saturated_fat"],
])("refuses the sandwich meal with %s", (_, changes, portion, rule) => {
  expect(brokenRule(SANDWICH, needWith(changes, portion))).toBe(rule);
});

it.each<[string, Pick[], MealNeed, string | null]>([
  ["cold soba at breakfast", [pick("soba-cold"), pick("tofu-150"), pick("green-salad")], needWith({ meal: "breakfast" }), "meal"],
  ["one food alone", [pick("bento-chicken")], NAM, "count"],
  ["more servings than allowed", [pick("rice-150", 2), pick("tofu-150"), pick("green-salad")], NAM, "count"],
  ["five foods", [...SANDWICH, pick("mikan")], NAM, "count"],
  ["the same food twice", [pick("tofu-150"), pick("tofu-150"), pick("green-salad")], NAM, "count"],
  ["no starch", [pick("salad-chicken"), pick("green-salad")], NAM, "base"],
  ["no protein", [pick("onigiri-salmon", 2), pick("green-salad")], NAM, "protein"],
  ["no vegetable", [pick("sandwich-chicken-egg"), pick("yogurt-plain")], NAM, "vegetable"],
  ["rice with bread", [pick("sandwich-chicken-egg"), pick("rice-150"), pick("green-salad")], NAM, "mismatch"],
  ["bread with natto", [pick("sandwich-chicken-egg"), pick("natto"), pick("green-salad")], NAM, "mismatch"],
  ["bread with natto that its names do not tell", [
    pick("sandwich-chicken-egg"), changed("tofu-150", { natto: true }), pick("green-salad"),
  ], NAM, "mismatch"],
  ["two starches of one portion", [pick("onigiri-salmon"), pick("rice-150"), pick("tofu-150"), pick("green-salad")], NAM, "mismatch"],
  ["noodles with a rice ball", [pick("soba-cold"), pick("onigiri-salmon"), pick("green-salad")], needWith({}, { maxSaltG: 4 }), null],
  ["too little energy", [pick("onigiri-salmon"), pick("tofu-150"), pick("green-salad")], NAM, "energy"],
  ["enough energy", [pick("onigiri-salmon", 2), pick("tofu-150"), pick("green-salad")], NAM, null],
  ["too much energy", [pick("onigiri-salmon", 2), pick("tofu-150"), pick("green-salad")],
    needWith({}, { energy: { min: 300, relaxedMin: 300, max: 461 } }), "energy"],
])("checks a meal: %s", (_, picks, need, rule) => {
  expect(brokenRule(picks, need)).toBe(rule);
});

it("takes the least energy it is given instead of the relaxed one", () => {
  expect(brokenRule([pick("onigiri-salmon", 2), pick("tofu-150"), pick("green-salad")], NAM, 472.5)).toBe("energy");
});

const WIDE = needWith({}, { energy: { min: 0, relaxedMin: 0, max: 2000 }, maxSaltG: 20, maxSaturatedFatG: 40 });
const PLAIN = { meals: ["lunch" as const], allergens: [] };
const extra = (slug: string, changes: Partial<SuggestItem>): Pick =>
  changed(slug, { ...PLAIN, code: `SHOP:other-${slug}`, ...changes });

it.each<[string, Pick[]]>([
  ["two full meals", [pick("bento-chicken"), extra("soba-cold", { maxServings: 2 })]],
  ["three portions of starch", [pick("onigiri-salmon", 2), extra("onigiri-salmon", {}), pick("tofu-150"), pick("green-salad")]],
  ["two kinds of one-portion starch", [pick("soba-cold"), pick("rice-150"), pick("green-salad")]],
  ["two soups", [pick("rice-150"), pick("tofu-150"), pick("tonjiru"), extra("tonjiru", {})]],
  ["three protein foods", [pick("rice-150"), pick("tofu-150"), pick("salad-chicken"), extra("green-salad", { role: "protein" })]],
  ["three vegetables", [pick("sandwich-chicken-egg"), pick("green-salad"), pick("tuna-egg-salad"), extra("green-salad", {})]],
  ["three fruit or dairy", [pick("bento-chicken"), pick("yogurt-plain"), pick("banana"), pick("mikan")]],
  ["bread with pork miso soup", [pick("sandwich-chicken-egg"), extra("tonjiru", { name: { vi: "canh", ja: "豚汁", en: "soup" } })]],
  ["bread with miso soup by its English name",
    [pick("sandwich-chicken-egg"), extra("tonjiru", { name: { vi: "canh", ja: "汁物", en: "Miso soup" } })]],
  ["a bad pair", [pick("rice-150"), pick("tofu-150"), pick("green-salad"), extra("yogurt-plain", { name: { vi: "sữa", ja: "牛乳", en: "milk" } })]],
])("calls it a mismatch: %s", (_, picks) => {
  expect(brokenRule(picks, WIDE)).toBe("mismatch");
});

it.each<[string, Pick[], MealNeed, string]>([
  ["salt that is not a number", [withNutrients("sandwich-chicken-egg", { saltG: NaN }), pick("green-salad")], NAM, "salt"],
  ["a salt limit that is not a number", SANDWICH, needWith({}, { maxSaltG: NaN }), "salt"],
  ["saturated fat that is not a number",
    [withNutrients("sandwich-chicken-egg", { saturatedFatG: NaN }), pick("green-salad")], NAM, "saturated_fat"],
  ["a saturated fat limit that is not a number", SANDWICH, needWith({}, { maxSaturatedFatG: NaN }), "saturated_fat"],
  ["energy that is not a number", [withNutrients("sandwich-chicken-egg", { calories: NaN }), pick("green-salad")], NAM, "energy"],
  ["a least energy that is not a number", SANDWICH,
    needWith({}, { energy: { min: NaN, relaxedMin: NaN, max: 693 } }), "energy"],
  ["a most energy that is not a number", SANDWICH,
    needWith({}, { energy: { min: 378, relaxedMin: 378, max: NaN } }), "energy"],
])("never passes %s", (_, picks, need, rule) => {
  expect(brokenRule(picks, need)).toBe(rule);
});

const BREAD = named("食パン", "starch", "bread");
const rice = (ja: string) => named(ja, "starch", "rice");
const BUN = named("肉まん", "full_meal");
/** Natto by its ingredients, with a name that does not tell. */
const HIDDEN_NATTO: SuggestItem = { ...named("金のつぶ"), code: "SCAN:1", natto: true };

it.each<[SuggestItem | string, SuggestItem | string, boolean]>([
  ["麻婆豆腐", "厚揚げ", true],
  ["さば水煮缶", "鮭水煮缶", true],
  ["絹ごし豆腐", "納豆", true],
  ["千切りキャベツ", "絹ごし豆腐", true],
  ["ゆで卵", "親子丼の具", true],
  ["調製豆乳", "低脂肪の加工乳", true],
  [BREAD, "ひじき煮", true],
  ["クリームシチュー", "ひじき煮", true],
  [BUN, rice("ごはん"), true],
  [BUN, "ツナ水煮缶", true],
  [BUN, "ハンバーグ", true],
  [rice("ごはん"), "低脂肪牛乳", true],
  [rice("ごはん"), "低脂肪の加工乳", true],
  [rice("ごはん"), "プロセスチーズ", true],
  [rice("ごはん"), "クリームスープ", true],
  [rice("塩むすび"), "親子丼の具", true],
  [rice("おかゆ"), "ハンバーグ", true],
  [rice("チャーハン"), "納豆", true],
  [rice("チャーハン"), "ツナ水煮缶", true],
  ["調製豆乳", "厚揚げ", true],
  [rice("チャーハン"), HIDDEN_NATTO, true],
  ["絹ごし豆腐", HIDDEN_NATTO, true],
  ["納豆", HIDDEN_NATTO, true],
  [HIDDEN_NATTO, { ...HIDDEN_NATTO, code: "SCAN:2" }, true],
  ["調製豆乳", HIDDEN_NATTO, true],
  [BREAD, HIDDEN_NATTO, true],
  [rice("ごはん"), HIDDEN_NATTO, false],
  ["温泉卵", HIDDEN_NATTO, false],
  [BREAD, "ツナ水煮缶", false],
  [rice("ごはん"), "さば水煮缶", false],
  [rice("鮭おにぎり"), "さば水煮缶", false],
  [rice("ごはん"), "親子丼の具", false],
  [BREAD, "豆腐ハンバーグ", false],
])("%#: says whether two foods are a bad pair, in either order", (first, second, bad) => {
  const item = (food: SuggestItem | string) => (typeof food === "string" ? named(food) : food);

  expect(badPair(item(first), item(second))).toBe(bad);
  expect(badPair(item(second), item(first))).toBe(bad);
});

it("rebuilds a stored meal only when every food is there with the same figures", () => {
  const option = toOption(SANDWICH);
  const banana = pick("banana").item;

  expect(rebuild(option, byCode(FIXTURE))).toHaveLength(4);
  expect(toOption(rebuild(option, byCode(FIXTURE))!)).toEqual(option);
  expect(rebuild(option, byCode(FIXTURE.filter((item) => item.code !== banana.code)))).toBeNull();
  expect(rebuild(option, byCode([...FIXTURE, withNutrients("banana", { calories: 83 }).item]))).toBeNull();
  // A figure that was unknown when stored and is known now is a change too.
  expect(rebuild(option, byCode([...FIXTURE, withNutrients("tuna-egg-salad", { saturatedFatG: 0 }).item]))).toBeNull();
});

it("counts a full meal as protein from 10 g", () => {
  const need = needWith({}, { energy: { min: 300, relaxedMin: 300, max: 693 } });
  const meal = (proteinG: number) => [withNutrients("soba-cold", { proteinG }), pick("green-salad")];

  expect(brokenRule(meal(9.9), need)).toBe("protein");
  expect(brokenRule(meal(10), need)).toBeNull();
});

it("takes every allergen of a group", () => {
  expect(codes(withoutAllergens(FIXTURE, ["Shellfish"]))).not.toContain("cup-noodle");
  expect(codes(withoutAllergens(FIXTURE, ["Wheat or gluten"]))).toEqual([
    "rice-150", "salad-chicken", "tofu-150", "green-salad", "tuna-egg-salad", "yogurt-plain", "banana", "mikan",
  ]);
});

it("leaves out the foods a person must not have, or that do not suit the meal", () => {
  const without = (changes: Partial<MealNeed>) => {
    const kept = new Set(codes(usableItems(FIXTURE, needWith(changes))));
    return codes(FIXTURE).filter((code) => !kept.has(code));
  };

  expect(without({})).toEqual([]);
  expect(without({ meal: "breakfast" })).toEqual(["soba-cold", "bento-chicken"]);
  expect(without({ allergies: ["Milk or lactose"] })).toEqual(["sandwich-chicken-egg", "cup-noodle", "yogurt-plain"]);
  expect(without({ avoidPotassium: true })).toEqual(["banana"]);
  expect(without({ avoidNatto: true })).toEqual(["natto"]);
  expect(without({ needsSaturatedFat: true })).toEqual(["tuna-egg-salad"]);
});

it("never offers natto to someone who must avoid it", () => {
  const meal = [pick("green-salad"), pick("natto"), pick("onigiri-salmon", 2)];

  expect(brokenRule(meal, NAM)).toBeNull();
  expect(brokenRule(meal, needWith({ avoidNatto: true }))).toBe("natto");
});

it.each<[Partial<SuggestItem["name"]>, boolean]>([
  [{ ja: "納豆" }, true],
  [{ ja: "ひきわり納豆" }, true],
  [{ ja: "納豆巻き" }, true],
  [{ ja: "なっとう" }, true],
  [{ ja: "ナットウ" }, true],
  [{ ja: "ﾅｯﾄｳ" }, true],
  [{ vi: "Cơm cuộn natto" }, true],
  [{ en: "NATTO roll" }, true],
  [{ en: "Nattō roll" }, true],
  [{ vi: "NATTŌ" }, true],
  [{ en: "Natto\u0304" }, true],
  [{ en: "Mizkan natto" }, true],
  [{ en: "Cheddar with annatto" }, false],
  [{ en: "ANNATTO cheese" }, false],
  [{ ja: "豆腐" }, false],
])("knows natto by any of its names: %j", (name, natto) => {
  const tofu = pick("tofu-150").item;

  expect(isNatto({ ...tofu, name: { ...tofu.name, ...name } })).toBe(natto);
});

it("knows a food as natto that is marked so", () => {
  expect(isNatto({ ...pick("tofu-150").item, natto: true })).toBe(true);
  expect(isNatto({ ...pick("natto").item, natto: false })).toBe(true);
});

it("takes the full meal as the main dish, or else the starch with the most energy eaten", () => {
  const main = (...picks: Pick[]) => codes([mainOf(picks)])[0];
  const twin = changed("onigiri-salmon", { code: "SHOP:onigiri-plum" });

  expect(main(pick("rice-150"), pick("sandwich-chicken-egg"))).toBe("sandwich-chicken-egg");
  expect(main(pick("rice-150"), pick("onigiri-salmon"), pick("tofu-150"))).toBe("rice-150");
  expect(main(pick("rice-150"), pick("onigiri-salmon", 2))).toBe("onigiri-salmon");
  expect(main(pick("onigiri-salmon"), twin)).toBe("onigiri-plum");
});

it.each<[string, string[]]>([
  ["a label the app does not know", ["Celery"]],
  ["an unknown label next to a known one", ["Eggs", "Celery"]],
  ["an empty label", [""]],
  ["a blank label next to a known one", ["Fish", "  "]],
])("offers nothing with %s", (_, allergies) => {
  // A meal that holds neither eggs nor fish.
  const meal = [pick("rice-150"), pick("salad-chicken"), pick("tofu-150"), pick("green-salad")];
  expect(brokenRule(meal, WIDE)).toBeNull();

  expect(brokenRule(meal, { ...WIDE, allergies })).toBe("allergen");
  expect(withoutAllergens(FIXTURE, allergies)).toEqual([]);
  expect(usableItems(FIXTURE, needWith({ allergies }))).toEqual([]);
});

it("takes nothing away when no allergy is declared", () => {
  expect(brokenRule(SANDWICH, NAM)).toBeNull();
  expect(withoutAllergens(FIXTURE, [])).toEqual(FIXTURE);
  expect(usableItems(FIXTURE, NAM)).toEqual(FIXTURE);
});

it("treats a saturated fat figure that is missing like one that is unknown", () => {
  // A food read back without the figure at all, which the types do not allow.
  const tofu = withNutrients("tofu-150", { saturatedFatG: undefined as unknown as null });
  const meal = [pick("onigiri-salmon", 2), tofu, pick("green-salad")];
  const needsFat = needWith({ needsSaturatedFat: true });

  expect(toOption(meal).totals.saturatedFatG).toBeNull();
  expect(brokenRule(meal, NAM)).toBeNull();
  expect(brokenRule(meal, needsFat)).toBe("saturated_fat");
  expect(usableItems([tofu.item], NAM)).toEqual([tofu.item]);
  expect(usableItems([tofu.item], needsFat)).toEqual([]);
});

it.each([0, -1, 1.5, 3, NaN])("never passes or rebuilds a food with %p servings", (wrong) => {
  const servings = wrong as 1 | 2;
  const meal = [pick("onigiri-salmon", servings), pick("tofu-150"), pick("green-salad")];

  expect(brokenRule(meal, needWith({}, { energy: { min: 0, relaxedMin: 0, max: 2000 } }))).not.toBeNull();
  expect(rebuild(toOption(meal), byCode(FIXTURE))).toBeNull();
});

it("says a wrong number of servings breaks the count", () => {
  const meal = [pick("onigiri-salmon"), pick("tofu-150", 0 as 1), pick("green-salad")];

  expect(brokenRule(meal, WIDE)).toBe("count");
});

it.each<[string, string]>([
  ["ｷｬﾍﾞﾂ", "絹ごし豆腐"],
  ["ｻﾊﾞ水煮缶", "鮭水煮缶"],
])("reads half-width names of a pair: %s with %s", (first, second) => {
  expect(badPair(named(first), named(second))).toBe(true);
});

it("reads full-width names of miso soup next to bread", () => {
  const soup = extra("tonjiru", { name: { vi: "canh", ja: "汁物", en: "ＭＩＳＯ soup" } });

  expect(brokenRule([pick("sandwich-chicken-egg"), soup], WIDE)).toBe("mismatch");
});

it("names the first rule a meal breaks", () => {
  const meal = [pick("cup-noodle"), pick("soba-cold"), pick("banana"), pick("natto")];
  let need = needWith({ meal: "breakfast", allergies: ["Eggs"], avoidPotassium: true, avoidNatto: true });
  const relax = (changes: Partial<MealNeed>, portion: Partial<MealNeed["portion"]> = {}) => {
    need = { ...need, ...changes, portion: { ...need.portion, ...portion } };
    return brokenRule(meal, need);
  };

  expect(brokenRule(meal, need)).toBe("allergen");
  expect(relax({ allergies: [] })).toBe("salt");
  expect(relax({}, { maxSaltG: 20 })).toBe("saturated_fat");
  expect(relax({}, { maxSaturatedFatG: 40 })).toBe("potassium");
  expect(relax({ avoidPotassium: false })).toBe("natto");
  expect(relax({ avoidNatto: false })).toBe("meal");
});

// Figures a broken row could carry. The types allow none of them.
const BAD_FIGURES: unknown[] = [null, "", "1", -1, NaN, undefined];
const UNKNOWN: unknown[] = [null, undefined];
const FIGURES = [
  ["saltG", "salt"], ["calories", "energy"], ["proteinG", "protein"], ["saturatedFatG", "saturated_fat"],
] as const;

const goodMeal = (tofu: Pick = pick("tofu-150")) => [pick("onigiri-salmon", 2), tofu, pick("green-salad")];

describe.each(FIGURES)("a food with a bad %s", (figure, rule) => {
  // Saturated fat may be unknown; nothing else may be.
  const bad = figure === "saturatedFatG" ? BAD_FIGURES.filter((value) => !UNKNOWN.includes(value)) : BAD_FIGURES;

  it.each(bad)("breaks its rule, gives no total and cannot be rebuilt: %p", (value) => {
    const tofu = withNutrients("tofu-150", { [figure]: value as number });
    const meal = goodMeal(tofu);

    expect(brokenRule(goodMeal(), NAM)).toBeNull();
    expect(brokenRule(meal, NAM)).toBe(rule);
    expect(toOption(meal).totals[figure]).toBeNaN();
    expect(rebuild(toOption(goodMeal()), byCode([...FIXTURE, tofu.item]))).toBeNull();
    expect(rebuild(toOption(meal), byCode([...FIXTURE, tofu.item]))).toBeNull();
    // A bad saturated fat figure is left to brokenRule.
    expect(usableItems([tofu.item], NAM)).toEqual(figure === "saturatedFatG" ? [tofu.item] : []);
  });
});

it("does not call a total unknown when one of its figures is wrong", () => {
  const meal = [
    pick("tuna-egg-salad"), withNutrients("tofu-150", { saturatedFatG: -1 }), pick("onigiri-salmon", 2),
  ];

  expect(toOption(meal).totals.saturatedFatG).toBeNaN();
});

const BAD_LIMITS: unknown[] = ["2", null, NaN];
const portionWith = (name: string, value: unknown): MealNeed => name.startsWith("energy.")
  ? needWith({}, { energy: { ...NAM.portion.energy, [name.slice("energy.".length)]: value as number } })
  : needWith({}, { [name]: value as number });

describe.each([
  ["maxSaltG", "salt"], ["maxSaturatedFatG", "saturated_fat"], ["proteinG", "protein"],
  ["energy.min", "energy"], ["energy.relaxedMin", "energy"], ["energy.max", "energy"],
])("a bad %s", (name, rule) => {
  it.each(BAD_LIMITS)("breaks its rule: %p", (value) => {
    expect(brokenRule(goodMeal(), portionWith(name, value))).toBe(rule);
  });
});

it.each(BAD_LIMITS)("breaks the energy rule with a least energy of %p", (value) => {
  expect(brokenRule(goodMeal(), NAM, value as number)).toBe("energy");
});

it("takes energy bounds below zero, but no salt or saturated fat limit below zero", () => {
  const energy = { min: -50, relaxedMin: -100, max: 693 };

  expect(brokenRule(goodMeal(), needWith({}, { energy }))).toBeNull();
  expect(brokenRule(goodMeal(), needWith({}, { maxSaltG: -1 }))).toBe("salt");
  expect(brokenRule(goodMeal(), needWith({}, { maxSaturatedFatG: -1 }))).toBe("saturated_fat");
});

it.each<[number, number, boolean]>([
  [2.8, 2.8, false], [0.1 + 0.2, 0.3, false], [2.81, 2.8, true], [NaN, 2.8, true], [2.8, NaN, true],
])("says whether %p is over a limit of %p: %p", (total, limit, over) => {
  expect(isOver(total, limit)).toBe(over);
});
