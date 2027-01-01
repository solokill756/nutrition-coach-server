import { FIXTURE } from "./__fixtures__/items";
import {
  buildMeals, compareRank, cutItems, forEachMeal, MAX_SCANNED, type Rank, type RankInput, spreadMains, varyMeals,
} from "./build-meals";
import { brokenRule, mainOf, type MealNeed, toOption } from "./meal-rules";
import type { SuggestItem } from "./shop-items/types";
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

const NO_HISTORY: RankInput = { recentStyles: [], recentMains: new Set(), excludedKeys: new Set() };

const only = (...slugs: string[]) => FIXTURE.filter((item) => slugs.includes(item.code.replace("SHOP:", "")));

/** Keys without the SHOP: prefix, to keep the expected values short. */
const keyOf = (picks: Pick[]) => toOption(picks).key.replace(/SHOP:/g, "");
const keysOf = (need: MealNeed, rank: Partial<RankInput> = {}, items: readonly SuggestItem[] = FIXTURE) =>
  buildMeals(items, need, { ...NO_HISTORY, ...rank }).map(keyOf);

/** Every set of 2 to 4 different foods, in every number of servings. */
function everyCombination(items: readonly SuggestItem[], from = 0, picks: Pick[] = []): Pick[][] {
  const here = picks.length >= 2 ? [picks] : [];
  if (picks.length === 4) return here;
  return here.concat(items.slice(from).flatMap((item, offset) => ([1, 2] as const)
    .filter((servings) => servings <= item.maxServings)
    .flatMap((servings) => everyCombination(items, from + offset + 1, [...picks, { item, servings }]))));
}

const found = (items: readonly SuggestItem[], need: MealNeed, minCalories: number) => {
  const keys: string[] = [];
  forEachMeal(items, need, minCalories, (picks) => keys.push(keyOf(picks)));
  return keys.sort();
};

it("finds exactly the meals that trying every combination finds", () => {
  const all = everyCombination(FIXTURE);
  const accepted = all.filter((picks) => brokenRule(picks, NAM, 472.5) === null).map(keyOf).sort();

  expect(all).toHaveLength(2394);
  expect(accepted).toHaveLength(45);
  expect(found(FIXTURE, NAM, 472.5)).toEqual(accepted);
});

it("does not add to a set that can no longer get enough energy", () => {
  // The richest of the others has 110 kcal and three may follow: 508 kcal at most with one onigiri, 686 with two.
  const items = only("onigiri-salmon", "salad-chicken", "tofu-150", "natto", "green-salad", "mikan");
  const tried = (minCalories: number) => forEachMeal(items, needWith({}, { maxSaltG: 9 }), minCalories, () => {});

  // One onigiri and two are tried, and nothing is added to either.
  expect(tried(690)).toBe(2);
  // Nothing is added to one onigiri.
  expect(tried(600)).toBeLessThan(tried(472.5));
});

it("keeps a meal whose totals are exactly the limits", () => {
  // 234 + 110 kcal, 0 + 1.2 g salt and 0.1 + 0.4 g saturated fat.
  const need = needWith({ meal: "breakfast" }, {
    energy: { min: 344, relaxedMin: 344, max: 344 }, maxSaltG: 1.2, maxSaturatedFatG: 0.5,
  });

  expect(found(only("rice-150", "salad-chicken"), need, 344)).toEqual(["rice-150x1+salad-chickenx1"]);
});

it("puts the best meal of each main dish first", () => {
  const keys = keysOf(NAM);

  expect(keys).toHaveLength(10);
  expect(keys.slice(0, 5)).toEqual([
    "rice-150x1+salad-chickenx1+tofu-150x1+tuna-egg-saladx1",
    "bananax1+green-saladx1+salad-chickenx1+sandwich-chicken-eggx1",
    "bento-chickenx1+mikanx1",
    "green-saladx1+nattox1+onigiri-salmonx2+yogurt-plainx1",
    "green-saladx1+soba-coldx1+tofu-150x1+yogurt-plainx1",
  ]);
});

it("keeps three different main dishes in front after meals were taken out", () => {
  const sides = ["salad-chicken", "tofu-150", "natto", "green-salad"];
  const meal = (main: string, side: string) => only(main, side).map((item): Pick => ({ item, servings: 1 }));
  const [a1, a2, b, a3, c] = [
    meal("rice-150", sides[0]), meal("rice-150", sides[1]), meal("soba-cold", sides[3]),
    meal("rice-150", sides[2]), meal("bento-chicken", sides[1]),
  ];

  const spread = spreadMains([a1, a2, b, a3, c]);

  expect(spread.map((picks) => mainOf(picks).code)).toEqual(
    ["rice-150", "soba-cold", "bento-chicken", "rice-150", "rice-150"].map((slug) => `SHOP:${slug}`),
  );
  expect(spread).toEqual([a1, b, c, a2, a3]);
});

it("does not repeat a meal of the last days", () => {
  const [first] = keysOf(NAM);
  const excludedKeys = new Set([toOption(buildMeals(FIXTURE, NAM, NO_HISTORY)[0]).key]);

  const keys = keysOf(NAM, { excludedKeys });

  expect(keys).not.toContain(first);
  expect(keys[0]).toBe("nattox1+rice-150x1+salad-chickenx1+tuna-egg-saladx1");
});

it("repeats rather than offer nothing", () => {
  const excludedKeys = new Set(["SHOP:bento-chickenx1+SHOP:green-saladx1"]);

  expect(keysOf(NAM, { excludedKeys }, only("bento-chicken", "green-salad"))).toEqual(["bento-chickenx1+green-saladx1"]);
});

it("repeats a meal before going down to 60 %", () => {
  const items = only("bento-chicken", "green-salad", "rice-150", "salad-chicken");
  const need = needWith({}, { energy: { min: 472.5, relaxedMin: 360, max: 693 } });
  const repeated = "bento-chickenx1+green-saladx1";
  const lighter = "green-saladx1+rice-150x1+salad-chickenx1";
  expect(found(items, need, need.portion.energy.min)).toEqual([repeated]);
  expect(found(items, need, need.portion.energy.relaxedMin)).toEqual([repeated, lighter]);

  const excludedKeys = new Set(["SHOP:bento-chickenx1+SHOP:green-saladx1"]);

  expect(keysOf(need, { excludedKeys }, items)).toEqual([repeated]);
});

it("searches a second time only when that allows less energy", () => {
  let reads = 0;
  const [rice, chicken] = only("rice-150", "salad-chicken");
  const counted: SuggestItem = { ...rice, get maxServings() { reads += 1; return 1 as const; } };
  const readsWith = (relaxedMin: number) => {
    reads = 0;
    const need = needWith({}, { energy: { min: 600, relaxedMin, max: 700 } });
    expect(buildMeals([counted, chicken], need, NO_HISTORY)).toEqual([]);
    return reads;
  };

  const once = readsWith(600);

  expect(once).toBeGreaterThan(0);
  expect(readsWith(599)).toBe(2 * once);
});

it("lets scanned foods that cannot be used take no place", () => {
  const [chicken] = only("salad-chicken");
  const scanned = Array.from({ length: MAX_SCANNED + 1 }, (_, index): SuggestItem =>
    ({ ...chicken, code: `SCAN:${index + 1}`, meals: index < MAX_SCANNED ? ["breakfast"] : ["lunch"] }));
  const need = needWith({}, { energy: { min: 360, relaxedMin: 360, max: 693 } });

  expect(keysOf(need, {}, [...scanned, ...only("rice-150", "green-salad")])).toEqual([`SCAN:${MAX_SCANNED + 1}x1+green-saladx1+rice-150x1`]);
});

it.each<[string, Partial<SuggestItem["nutrients"]>]>([
  ["salt", { saltG: 4.9 }], ["saturated fat", { saturatedFatG: 9 }], ["energy", { calories: 900 }],
])("lets scanned foods with too much %s for any meal take no place", (_what, nutrients) => {
  const [chicken] = only("salad-chicken");
  const scanned = Array.from({ length: MAX_SCANNED + 1 }, (_, index): SuggestItem => ({
    ...chicken, code: `SCAN:${index + 1}`,
    nutrients: { ...chicken.nutrients, ...(index < MAX_SCANNED ? nutrients : {}) },
  }));
  const need = needWith({}, { energy: { min: 360, relaxedMin: 360, max: 693 } });

  expect(keysOf(need, {}, [...scanned, ...only("rice-150", "green-salad")]))
    .toEqual([`SCAN:${MAX_SCANNED + 1}x1+green-saladx1+rice-150x1`]);
});

it("keeps a food that fills a limit to the last bit", () => {
  const need = needWith({ meal: "breakfast" }, {
    energy: { min: 344, relaxedMin: 344, max: 344 }, maxSaltG: 1.2, maxSaturatedFatG: 0.5,
  });
  const [rice, chicken] = only("rice-150", "salad-chicken");
  const filling = { ...chicken, nutrients: { ...chicken.nutrients, saltG: 1.2049, saturatedFatG: 0.4049 } };

  expect(keysOf(need, {}, [rice, filling])).toEqual(["rice-150x1+salad-chickenx1"]);
});

it("goes down to 60 % only when nothing fits", () => {
  const items = only("onigiri-salmon", "tofu-150", "green-salad");

  const meals = buildMeals(items, NAM, NO_HISTORY);

  expect(meals.map((picks) => toOption(picks).totals.calories)).toEqual([462]);
  expect(buildMeals(items, needWith({}, { energy: { min: 608.3, relaxedMin: 608.3, max: 729.96 } }), NO_HISTORY))
    .toEqual([]);
});

it("keeps saltier meals away after cup noodles", () => {
  const need = needWith({}, {
    energy: { min: 424.55, relaxedMin: 364.98, max: 622.67 }, maxSaltG: 1.575, maxSaturatedFatG: 3.5,
  });

  const salt = buildMeals(FIXTURE, need, NO_HISTORY).map((picks) => toOption(picks).totals.saltG);

  expect(salt).toHaveLength(10);
  expect(Math.max(...salt)).toBeLessThanOrEqual(1.575);
});

it("still has a light dinner after a day of too much", () => {
  const need = needWith({ meal: "dinner" }, {
    energy: { min: 312.84, relaxedMin: 312.84, max: 344.12 }, maxSaltG: 1.35, maxSaturatedFatG: 2.43, proteinG: 37.8,
  });

  const calories = buildMeals(FIXTURE, need, NO_HISTORY).map((picks) => toOption(picks).totals.calories);

  expect(calories).toHaveLength(3);
  expect(Math.min(...calories)).toBeGreaterThanOrEqual(329);
  expect(Math.max(...calories)).toBeLessThanOrEqual(341);
});

it("leaves out bananas and foods without saturated fat for heart disease", () => {
  const keys = keysOf(needWith({ avoidPotassium: true, needsSaturatedFat: true }));

  expect(keys).toHaveLength(10);
  expect(keys.join()).not.toMatch(/banana|tuna-egg-salad/);
});

const rank = (proteinStep: number, repeats: number, energyStep: number, saltG: number, key: string): Rank =>
  ({ proteinStep, repeats, energyStep, saltG, key });

it.each<[string, Rank, Rank]>([
  ["protein", rank(0, 9, 9, 9, "b"), rank(1, 0, 0, 0, "a")],
  ["repeats", rank(1, 0, 9, 9, "b"), rank(1, 1, 0, 0, "a")],
  ["energy", rank(1, 1, 0, 9, "b"), rank(1, 1, 1, 0, "a")],
  ["salt", rank(1, 1, 1, 0.5, "b"), rank(1, 1, 1, 0.6, "a")],
  // By code units, where capitals come first whatever the language of the machine.
  ["the key", rank(1, 1, 1, 0.5, "B"), rank(1, 1, 1, 0.5, "a")],
])("ranks by %s before what follows", (_, better, worse) => {
  expect(compareRank(better, worse)).toBeLessThan(0);
  expect(compareRank(worse, better)).toBeGreaterThan(0);
  expect(compareRank(better, { ...better })).toBe(0);
});

it("moves a style of the last meals behind another with the same protein", () => {
  expect(keysOf(NAM, { recentStyles: ["rice"] })[0]).toBe("bananax1+green-saladx1+salad-chickenx1+sandwich-chicken-eggx1");
  expect(keysOf(NAM, { recentStyles: ["other"] })).toEqual(keysOf(NAM));
});

it("moves a main dish of the last meals behind another with the same protein", () => {
  expect(keysOf(NAM, { recentMains: new Set(["SHOP:rice-150"]) })[0])
    .toBe("bananax1+green-saladx1+salad-chickenx1+sandwich-chicken-eggx1");
});

it("gives the same meals whatever the order of the foods", () => {
  expect(keysOf(NAM, {}, [...FIXTURE].reverse())).toEqual(keysOf(NAM));
});

it("tries few enough sets of foods with 40 scanned ones", () => {
  const copies = ["", "-2", "-3", "-4"].flatMap((suffix) => FIXTURE.map((item): SuggestItem =>
    ({ ...item, code: `${item.code}${suffix}` as SuggestItem["code"] })));
  const scanned = Array.from({ length: 40 }, (_, index): SuggestItem =>
    ({ ...FIXTURE[index % FIXTURE.length], code: `SCAN:${index + 1}` }));
  const items = [...scanned, ...copies];

  const cut = cutItems(items);
  expect(cut).toHaveLength(72);
  expect(cut[cut.length - 1].code).toBe("SCAN:12");
  // The count guards the speed, as it is the same on every machine: 195,033 when this was written. A clock here would
  // measure the other tests running beside it. The real time is measured against a running server, where a first answer
  // takes about 0.1 s.
  expect(forEachMeal(cut, NAM, NAM.portion.energy.min, () => {})).toBeLessThan(215_000);
  expect(buildMeals(items, NAM, NO_HISTORY)).toHaveLength(10);
});

/** A meal of a main dish and side foods, `gapG` grams of protein away from the target, that repeats nothing. */
const candidate = (gapG: number, ...slugs: string[]) =>
  ({ gapG, rank: { repeats: 0 }, picks: slugs.map((slug): Pick => ({ item: only(slug)[0], servings: 1 })) });
/** The same of a main dish eaten lately. */
const repeated = (...args: Parameters<typeof candidate>) => ({ ...candidate(...args), rank: { repeats: 1 } });
const variedOf = (...meals: ReturnType<typeof candidate>[]) =>
  varyMeals(meals).map((picks) => picks.map(({ item }) => item.code.replace("SHOP:", "")).join("+"));

it("puts the meal with other protein and vegetable next", () => {
  expect(variedOf(
    candidate(0, "rice-150", "salad-chicken", "green-salad"),
    candidate(0, "soba-cold", "salad-chicken", "green-salad"),
    candidate(0, "bento-chicken", "tofu-150", "tuna-egg-salad"),
  )).toEqual([
    "rice-150+salad-chicken+green-salad",
    "bento-chicken+tofu-150+tuna-egg-salad",
    "soba-cold+salad-chicken+green-salad",
  ]);
});

it("counts a side food once for every earlier meal that holds it", () => {
  expect(variedOf(
    candidate(0, "rice-150", "salad-chicken", "tofu-150"),
    candidate(0, "soba-cold", "salad-chicken", "green-salad"),
    // Salad chicken is in two meals by now; tofu in one.
    candidate(0, "bento-chicken", "salad-chicken"),
    candidate(0, "onigiri-salmon", "tofu-150"),
  ).slice(2)).toEqual(["onigiri-salmon+tofu-150", "bento-chicken+salad-chicken"]);
});

it("takes the better ranked of two meals that share as many side foods", () => {
  expect(variedOf(
    candidate(0, "rice-150", "salad-chicken"),
    candidate(0, "soba-cold", "tofu-150"),
    candidate(0, "bento-chicken", "natto"),
  )).toEqual(["rice-150+salad-chicken", "soba-cold+tofu-150", "bento-chicken+natto"]);
});

it.each<[number, string]>([[12, "bento-chicken+tofu-150"], [12.1, "soba-cold+salad-chicken"]])(
  "takes a different meal only up to 10 g further from the protein target: %p g", (gapG, second) => {
    expect(variedOf(
      candidate(0, "rice-150", "salad-chicken"),
      candidate(2, "soba-cold", "salad-chicken"),
      candidate(gapG, "bento-chicken", "tofu-150"),
    )[1]).toBe(second);
  });

it("puts every unused main dish before a used one, however different", () => {
  expect(variedOf(
    candidate(0, "rice-150", "salad-chicken"),
    candidate(0, "rice-150", "tofu-150"),
    candidate(0, "soba-cold", "salad-chicken"),
  )).toEqual(["rice-150+salad-chicken", "soba-cold+salad-chicken", "rice-150+tofu-150"]);
});

it("counts a main dish eaten lately like a shared side food, but not for the first meal", () => {
  expect(variedOf(
    repeated(0, "rice-150", "salad-chicken"),
    repeated(0, "soba-cold", "tofu-150"),
    candidate(0, "bento-chicken", "natto"),
  )).toEqual(["rice-150+salad-chicken", "bento-chicken+natto", "soba-cold+tofu-150"]);
});

it("does not bring a main dish eaten lately forward for being different", () => {
  const items = FIXTURE.filter(({ code }) => code !== "SHOP:rice-150");

  const meals = buildMeals(items, NAM, { ...NO_HISTORY, recentMains: new Set(["SHOP:onigiri-salmon"]) });

  expect(meals.slice(0, 3).map((picks) => mainOf(picks).code))
    .toEqual(["SHOP:sandwich-chicken-egg", "SHOP:bento-chicken", "SHOP:soba-cold"]);
});

it("still has ten meals with few foods", () => {
  const items = only("rice-150", "salad-chicken", "tofu-150", "natto", "green-salad", "tuna-egg-salad",
    "yogurt-plain", "mikan", "onigiri-salmon");

  expect(keysOf(NAM, {}, items)).toHaveLength(10);
});

it("keeps a built list in its order when main dishes are spread", () => {
  const meals = buildMeals(FIXTURE, NAM, NO_HISTORY);

  expect(spreadMains(meals)).toEqual(meals);
});
