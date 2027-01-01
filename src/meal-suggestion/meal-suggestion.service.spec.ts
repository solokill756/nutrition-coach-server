import { ConflictException, Logger, NotFoundException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { Repository } from "typeorm";
import { isDeepStrictEqual } from "util";
import type { DiaryEntry } from "../advice/advice-facts";
import type { AdviceFactsService } from "../advice/advice-facts.service";
import { adviceGate } from "../advice/advice-gate";
import type { AdviceProfileService } from "../advice/advice-profile.service";
import type { AdviceProfile } from "../advice/types";
import type { AppUserEntity } from "../auth/entities/app-user.entity";
import type { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { FIXTURE, LISTED } from "./__fixtures__/items";
import { type Scan, scan, type ScanChange, scannedFoods } from "./__fixtures__/scans";
import { mainOf, rebuild } from "./meal-rules";
import type { MealSuggestionStoreService, NewSuggestion, StoredSuggestion } from "./meal-suggestion-store.service";
import { MealSuggestionService } from "./meal-suggestion.service";
import type { Language, MainMeal, ShopItem, SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";
import type { MealOption, MealSuggestionResponse } from "./types";

const USER = 7;
const TODAY = "2026-12-30";
const NOON = new Date("2026-12-30T03:00:00Z");
const TOKYO = 540;
const REQUEST = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";
const FIRST = "SHOP:rice-150x1+SHOP:salad-chickenx1+SHOP:tofu-150x1+SHOP:tuna-egg-saladx1";
const ALL_ALLERGIES = ["Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten",
  "Sesame", "Buckwheat (soba)"];

const PROFILE: AdviceProfile = { age: 28, sex: "male", heightCm: 170, weightKg: 70, conditions: [], allergies: [] };
const PHO: DiaryEntry = {
  id: 1, meal: "breakfast", dayKey: TODAY, foodId: null, name: "Phở", savedMeal: false, calories: 388, proteinG: 19,
  sodiumMg: 591, saturatedFatG: 3, hasSaturatedFat: true, incompleteNutrients: [],
  loggedCreatedAt: new Date("2026-12-29T23:00:00Z"), label: null, labelScannedAt: null,
};

const threshold = (nutrient: string, minAmount: number, maxAmount: number) =>
  ({ nutrient, minAmount, maxAmount }) as UserNutritionalThresholdEntity;
const THRESHOLDS = [threshold("protein", 110.9, 141.1), threshold("carbs", 180, 220), threshold("fat", 45, 55)];

/** What comes back from a jsonb column: a copy with its keys in another order. */
const jsonb = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_key, part) =>
  part && typeof part === "object" && !Array.isArray(part)
    ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)))
    : part));
const stored = (row: NewSuggestion): NewSuggestion => ({ ...row, options: jsonb(row.options), facts: jsonb(row.facts) });

type Person = {
  profile: AdviceProfile; entries: DiaryEntry[]; targetCalories: number | null; mealSplits: unknown;
  limits: Awaited<ReturnType<AdviceFactsService["loadInput"]>>["limits"]; thresholds: UserNutritionalThresholdEntity[];
};

/**
 * Nam, 28, at noon, with a store and a diary in memory. Tests change `person`, `foods`, `scans` and `rows` as they go.
 */
function setup({ access = "all", listed = LISTED, scans = [], ...changes }: Partial<Person> & {
  access?: string; listed?: readonly ShopItem[]; scans?: Scan[];
} = {}) {
  const person: Person = {
    profile: PROFILE, entries: [PHO], targetCalories: 1738, mealSplits: null,
    limits: { salt: null, saturatedFat: null }, thresholds: THRESHOLDS, ...changes,
  };
  const foods = new Map<string, number>(FIXTURE.map(({ code, foodId }) => [code, foodId]));
  const rows: StoredSuggestion[] = [];
  let nextId = 10;

  const add = (dateKey: string, meal: MainMeal, row: NewSuggestion): StoredSuggestion => {
    const added = { ...stored(row), id: nextId++, dateKey, meal, aiReason: null, eatenKey: null, eatenLogIds: [] };
    rows.push(added);
    return added;
  };
  const own = (userId: number, id: number) => (userId === USER ? rows.find((row) => row.id === id) : undefined);

  const store = {
    recent: jest.fn(async (_userId: number, fromKey: string) =>
      rows.filter(({ dateKey }) => dateKey >= fromKey).map((row) => ({ ...row }))),
    insert: jest.fn(async (_userId: number, dateKey: string, meal: MainMeal, row: NewSuggestion) =>
      ({ ...(rows.find((other) => other.dateKey === dateKey && other.meal === meal) ?? add(dateKey, meal, row)) })),
    /** Like the SQL: writes only when the row is still as it was read. */
    replace: jest.fn(async (userId: number, was: StoredSuggestion, row: NewSuggestion) => {
      const now = own(userId, was.id)!;
      const compared = ["options", "profileKey", "selectedKey", "selectedByUser", "eatenKey", "eatenLogIds"] as const;
      if (!compared.every((field) => isDeepStrictEqual(now[field], was[field]))) return false;
      Object.assign(now, stored(row), { aiReason: null });
      return true;
    }),
    find: jest.fn(async (userId: number, id: number) => own(userId, id) ?? null),
    select: jest.fn(async (userId: number, id: number, key: string) => {
      const row = own(userId, id);
      if (!row?.options.some((option) => option.key === key)) return false;
      Object.assign(row, { selectedKey: key, selectedByUser: true });
      return true;
    }),
    eat: jest.fn(async (
      userId: number, id: number, key: string, _requestId: string, items: ReadonlyMap<string, SuggestItem>,
    ) => {
      const row = own(userId, id)!;
      const picks = rebuild(row.options.find((option) => option.key === key)!, items);
      if (!picks) throw new ConflictException();
      const entries = picks.map(({ item: { foodId, name, nutrients }, servings }): DiaryEntry => ({
        ...PHO, id: nextId++, meal: row.meal, foodId, name: name.vi, calories: nutrients.calories * servings,
        proteinG: nutrients.proteinG * servings, sodiumMg: 100, saturatedFatG: 1,
      }));
      person.entries = [...person.entries, ...entries];
      const ids = entries.map((entry) => entry.id);
      Object.assign(row, { eatenKey: key, eatenLogIds: ids, selectedKey: key, selectedByUser: true });
      return { ids, dateKey: row.dateKey };
    }),
    measuredFoodIds: jest.fn(async (ids: number[]) =>
      new Set(ids.filter((id) => FIXTURE.some(({ foodId }) => foodId === id)))),
  };
  const readDiary = async (_userId: number, todayKey: string, _tzOffsetMinutes: number) => ({
    items: person.entries, todayKey, profile: person.profile, gate: adviceGate(person.profile),
    diaryKey: "diary", targetCalories: person.targetCalories, limits: person.limits, weights: [], water: [],
    waterTargetMl: 2000, exercise: [], thresholds: person.thresholds,
  });
  const facts = { loadInput: jest.fn(readDiary) };
  /** Something that happens once the next `get` has read the diary and the profile, and before it writes. */
  const duringNextGet = (happens: () => Promise<unknown>) =>
    facts.loadInput.mockImplementationOnce(async (...asked) => {
      const read = await readDiary(...asked);
      await happens();
      return read;
    });
  const scanned = { forUser: jest.fn(scannedFoods(scans).forUser) };
  const service = new MealSuggestionService(
    facts as unknown as AdviceFactsService,
    { load: async () => person.profile } as unknown as AdviceProfileService,
    new SuggestItemsService(listed, { foodIds: async () => new Map(foods) }, scanned),
    store as unknown as MealSuggestionStoreService,
    new NutritionCalculatorService(),
    { findOne: async () => ({ id: USER, mealSplits: person.mealSplits }) } as unknown as Repository<AppUserEntity>,
    { get: (name: string) => (name === "MEAL_SUGGESTION_ACCESS" ? access : undefined) } as unknown as ConfigService,
  );

  const get = (language: Language = "vi", now = NOON, tzOffsetMinutes = TOKYO) =>
    service.get(USER, now, tzOffsetMinutes, language);
  /** For when a meal must be offered. */
  const offer = async (language?: Language) => mealOf(await get(language));
  const declare = (profile: Partial<AdviceProfile>) => { person.profile = { ...person.profile, ...profile }; };
  return { service, person, foods, scans, scanned, rows, store, facts, duringNextGet, add, get, offer, declare };
}

type Offer = Extract<MealSuggestionResponse, { state: "meal" }>;
function mealOf(response: MealSuggestionResponse): Offer {
  expect(response.state).toBe("meal");
  return response as Offer;
}

const keysOf = (options: { key: string }[]) => options.map(({ key }) => key);
const codesOf = ({ options }: Offer) => options.flatMap(({ items }) => items.map(({ code }) => code));
const codesWith = (allergen: SuggestItem["allergens"][number]): string[] =>
  FIXTURE.filter(({ allergens }) => allergens.includes(allergen)).map(({ code }) => code);
const SOY = codesWith("soy");
/** Neither shown nor stored. */
function expectNoSoy(lunch: Offer, row: StoredSuggestion) {
  expect(codesOf(lunch).filter((code) => SOY.includes(code))).toEqual([]);
  expect(keysOf(row.options)).toEqual(keysOf(lunch.options));
  expect(row.selectedKey).toBe(lunch.selectedKey);
}
const mostSaltOf = ({ options }: Offer) => Math.max(...options.map(({ totals }) => totals.saltG));
const byCode = new Map<string, SuggestItem>(FIXTURE.map((item) => [item.code, item]));
const mainCodeOf = ({ key, items, totals }: Offer["options"][number]) =>
  mainOf(rebuild({ key, items, totals } as MealOption, byCode)!).code;

async function expectRefused(action: Promise<unknown>, type: typeof NotFoundException | typeof ConflictException) {
  const error: any = await action.catch((thrown) => thrown);
  expect(error).toBeInstanceOf(type);
  const name = type === NotFoundException ? "notFound" : "changed";
  expect(error.getResponse()).toMatchObject({ errorKey: `mealSuggestion.errors.${name}` });
}

describe("MealSuggestionService.get", () => {
  it("offers Nam a lunch", async () => {
    const { offer, rows, facts, store } = setup();

    const lunch = await offer();

    expect(lunch).toMatchObject({
      meal: "lunch", dateKey: TODAY, id: rows[0].id, selectedKey: FIRST,
      notes: { saltUnknown: false, saturatedFatUnknown: false, checkLabels: false },
      ai: { enabled: false, consent: null, canAsk: false },
    });
    expect(lunch.options).toHaveLength(10);
    expect(mostSaltOf(lunch)).toBeLessThanOrEqual(2.8);
    expect(lunch.options[0]).toEqual({
      key: FIRST,
      items: [["rice-150", 102], ["salad-chicken", 106], ["tofu-150", 107], ["tuna-egg-salad", 110]].map(([slug, foodId]) => ({
        code: `SHOP:${slug}`, foodId, name: slug, nameJa: `ja ${slug}`, portion: "1 phần", servings: 1, scanned: false,
      })),
      totals: { calories: 508, proteinG: 40.8, saltG: 1.7, saturatedFatG: null },
      reason: "Trong các bữa gợi ý, bữa này ít muối nhất.", reasonBy: "app",
    });
    expect(facts.loadInput).toHaveBeenCalledWith(USER, TODAY, TOKYO);
    expect(store.recent).toHaveBeenCalledWith(USER, "2026-12-27");
  });

  it("gives the same meals ten times, and writes once", async () => {
    const { offer, rows, store } = setup();
    const first = await offer();
    const aiReason = { key: FIRST, text: "Ngon và đủ chất.", factIds: ["R2"], language: "vi" as const };
    rows[0].aiReason = aiReason;

    for (let times = 1; times < 10; times += 1) expect(await offer()).toEqual(first);
    expect(keysOf((await offer("en")).options)).toEqual(keysOf(first.options));

    expect(store.insert).toHaveBeenCalledTimes(1);
    expect(store.replace).not.toHaveBeenCalled();
    expect(rows[0].aiReason).toEqual(aiReason);
  });

  it("answers off and reads nothing without access", async () => {
    const { service, get, facts, store } = setup({ access: "3, 77" });

    await expect(get()).resolves.toEqual({ state: "off" });
    await expectRefused(service.select(USER, 10, FIRST), NotFoundException);
    await expectRefused(service.eat(USER, 10, FIRST, REQUEST), NotFoundException);

    expect(facts.loadInput).not.toHaveBeenCalled();
    for (const method of Object.values(store)) expect(method).not.toHaveBeenCalled();
  });

  it("offers nothing to a person who may not get suggestions, and stores nothing", async () => {
    const { get, store } = setup({ profile: { ...PROFILE, conditions: ["diabetes"] } });

    await expect(get()).resolves.toEqual({ state: "ineligible", reason: "condition" });
    expect(store.insert).not.toHaveBeenCalled();
    expect(store.replace).not.toHaveBeenCalled();
  });

  it("is done at night, and once dinner is eaten", async () => {
    const { get, person, store } = setup();
    await expect(get("vi", new Date("2026-12-30T13:00:00Z"))).resolves.toEqual({ state: "done_today" });

    const evening = new Date("2026-12-30T10:00:00Z");
    expect(mealOf(await get("vi", evening)).meal).toBe("dinner");
    person.entries = [PHO, { ...PHO, id: 2, meal: "dinner", calories: 600 }];
    await expect(get("vi", evening)).resolves.toEqual({ state: "done_today" });
    expect(store.insert).toHaveBeenCalledTimes(1);
  });

  it.each<[string, string, number, MealSuggestionResponse["state"], MainMeal | undefined, string]>([
    ["at 7:00 in Japan, still yesterday in UTC", "2026-12-29T22:00:00Z", TOKYO, "meal", "breakfast", "2026-12-30"],
    ["a minute before midnight in Japan", "2026-12-30T14:59:00Z", TOKYO, "done_today", undefined, "2026-12-30"],
    ["at midnight in Japan", "2026-12-30T15:00:00Z", TOKYO, "done_today", undefined, "2026-12-31"],
    ["in the evening in New York, already tomorrow in UTC", "2026-12-31T00:30:00Z", -300, "meal", "dinner", "2026-12-30"],
  ])("goes by the person's own day and clock %s", async (_when, now, tzOffsetMinutes, state, meal, dateKey) => {
    const { get, facts, rows } = setup({ entries: [] });

    const answer = await get("vi", new Date(now), tzOffsetMinutes);

    expect(answer.state).toBe(state);
    expect(facts.loadInput).toHaveBeenCalledWith(USER, dateKey, tzOffsetMinutes);
    if (meal) expect(answer).toMatchObject({ meal, dateKey });
    expect(rows.map((row) => [row.meal, row.dateKey])).toEqual(meal ? [[meal, dateKey]] : []);
  });

  it("takes a meal away as soon as its allergy is added", async () => {
    const { offer, declare, rows } = setup();
    expect(codesOf(await offer())).toContain("SHOP:tofu-150");
    const { profileKey } = rows[0];

    declare({ allergies: ["Soy"] });
    const lunch = await offer();

    expectNoSoy(lunch, rows[0]);
    expect(lunch.notes.checkLabels).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0].profileKey).not.toBe(profileKey);
  });

  it("takes a meal away when its food left the list, and replaces options and facts together", async () => {
    const { offer, foods, store } = setup();
    await offer();

    foods.delete("SHOP:tofu-150");
    const lunch = await offer();

    expect(codesOf(lunch)).not.toContain("SHOP:tofu-150");
    expect(store.replace).toHaveBeenCalledTimes(1);
    const [, was, { options, facts }] = store.replace.mock.calls[0];
    expect(was.id).toBe(lunch.id);
    expect(keysOf(options)).toEqual(keysOf(lunch.options));
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.flatMap(({ mealKeys }) => mealKeys).filter((key) => !keysOf(options).includes(key))).toEqual([]);
  });

  it("keeps the chosen meal when something else changes", async () => {
    const { service, offer, person, rows, store } = setup();
    const { id, options } = await offer();
    const { key } = options[2];
    await service.select(USER, id, key);
    expect(await offer()).toMatchObject({ selectedKey: key, options });

    person.targetCalories = 1800;
    const lunch = await offer();

    expect(lunch.selectedKey).toBe(key);
    expect(lunch.options[0].key).toBe(key);
    expect(store.replace).toHaveBeenCalledTimes(1);
    expect(rows[0]).toMatchObject({ selectedKey: key, selectedByUser: true });
  });

  it("offers ten meals again, the chosen one first, after a snack that leaves no room for some", async () => {
    const { service, offer, person, rows, store } = setup();
    const { id, options } = await offer();
    const key = "SHOP:nattox1+SHOP:rice-150x1+SHOP:salad-chickenx1+SHOP:tuna-egg-saladx1";
    await service.select(USER, id, key);

    person.entries = [PHO, { ...PHO, id: 2, meal: "snack", name: "Bánh", calories: 100, sodiumMg: 500, saturatedFatG: 1 }];
    const lunch = await offer();

    expect(keysOf(lunch.options)).not.toEqual(keysOf(options));
    expect(lunch.options).toHaveLength(10);
    expect(lunch.options[0].key).toBe(key);
    expect(lunch.selectedKey).toBe(key);
    expect(rows[0]).toMatchObject({ selectedKey: key, selectedByUser: true });
    expect(await offer()).toEqual(lunch);
    expect(store.replace).toHaveBeenCalledTimes(1);
  });

  it("forgets that the person chose once the chosen meal is gone", async () => {
    const { service, offer, foods, rows } = setup();
    const { id, options } = await offer();
    await service.select(USER, id, FIRST);

    foods.delete("SHOP:tofu-150");
    const lunch = await offer();

    expect(keysOf(options)).toContain(FIRST);
    expect(lunch.selectedKey).toBe(lunch.options[0].key);
    expect(rows[0]).toMatchObject({ selectedKey: lunch.selectedKey, selectedByUser: false });
  });

  it("builds a smaller meal after a snack in the same meal", async () => {
    const { offer, person } = setup();
    await offer();

    person.entries = [PHO, { ...PHO, id: 2, meal: "lunch", name: "Bánh", calories: 200, sodiumMg: 197, saturatedFatG: 0 }];
    const { options } = await offer();

    // 35 of the 75 % still to come of 1,350 kcal is 630. After the snack 430 is left, and 110 % of that is 473.
    expect(Math.max(...options.map(({ totals }) => totals.calories))).toBeLessThanOrEqual(473);
  });

  /** Nam ate the first lunch by the button, and then wrote down smaller amounts: 250 kcal in all. */
  async function afterLightLunch() {
    const all = setup();
    const { id } = await all.offer();
    const { ids } = await all.service.eat(USER, id, FIRST, REQUEST);
    all.person.entries = all.person.entries.map((entry) =>
      (ids.includes(entry.id) ? { ...entry, calories: 250 / ids.length } : entry));
    const remove = (...gone: number[]) => {
      all.person.entries = all.person.entries.filter((entry) => !gone.includes(entry.id));
    };
    return { ...all, ids, remove };
  }

  it("moves to dinner after a light meal was eaten by the button, and back when all of it is deleted", async () => {
    const { offer, ids, remove } = await afterLightLunch();
    expect((await offer()).meal).toBe("dinner");

    remove(ids[0]);
    expect((await offer()).meal).toBe("dinner");

    remove(...ids);
    expect(await offer()).toMatchObject({ meal: "lunch", selectedKey: FIRST });
  });

  it("counts an entry moved to dinner as the eaten lunch", async () => {
    const { offer, person, ids, remove } = await afterLightLunch();
    remove(...ids.slice(1));
    person.entries = person.entries.map((entry) => (entry.id === ids[0] ? { ...entry, meal: "dinner" } : entry));

    expect((await offer()).meal).toBe("dinner");
  });

  describe("with a meal chosen on another day", () => {
    async function offerAfter(dateKey: string, listed = LISTED) {
      const { add, offer, rows } = setup({ listed });
      const before = setup();
      await before.offer();
      add(dateKey, "dinner", before.rows[0]);
      return { lunch: await offer(), yesterday: rows[0] };
    }

    it("does not offer the meal chosen yesterday first", async () => {
      const { lunch, yesterday } = await offerAfter("2026-12-29");

      expect(yesterday.selectedKey).toBe(FIRST);
      expect(keysOf(lunch.options)).not.toContain(FIRST);
      // Another main dish comes first too.
      expect(mainCodeOf(lunch.options[0])).not.toBe("SHOP:rice-150");
    });

    it("still offers meals when nothing in yesterday's meal is a main dish any more", async () => {
      const listed = LISTED.map((item) => (item.code === "SHOP:rice-150" ? { ...item, role: "protein" as const } : item));

      const { lunch, yesterday } = await offerAfter("2026-12-29", listed);

      expect(yesterday.selectedKey).toBe(FIRST);
      expect(lunch.options.length).toBeGreaterThan(0);
      expect(keysOf(lunch.options)).not.toContain(FIRST);
    });

    it("does not look at a day after today", async () => {
      expect((await offerAfter("2026-12-31")).lunch.selectedKey).toBe(FIRST);
    });
  });

  it("says when salt is not known", async () => {
    const { offer } = setup({ entries: [{ ...PHO, name: "Mì ly", sodiumMg: 0 }] });

    const lunch = await offer();

    expect(lunch.notes).toMatchObject({ saltUnknown: true, saturatedFatUnknown: false });
    expect(mostSaltOf(lunch)).toBeLessThanOrEqual(2.625);
  });

  it("says when saturated fat is not known", async () => {
    const { offer } = setup({ entries: [{ ...PHO, saturatedFatG: 0, hasSaturatedFat: false }] });

    expect((await offer()).notes).toMatchObject({ saltUnknown: false, saturatedFatUnknown: true });
  });

  it("knows the style of a shop food eaten before, also of one it would not offer now", async () => {
    const sandwich: DiaryEntry = { ...PHO, foodId: 103, name: "A" };
    const { offer } = setup({
      entries: [sandwich, { ...sandwich, id: 2, meal: "dinner", dayKey: "2026-12-29" }],
      profile: { ...PROFILE, allergies: ["Eggs"] },
    });

    expect((await offer()).options[0].reason)
      .toBe("Mấy bữa gần đây bạn hay ăn bánh mì, nên lần này mình chọn món khác kiểu.");
  });

  it("trusts the salt 0 of a shop food in the diary", async () => {
    const rice: DiaryEntry = { ...PHO, foodId: 102, name: "rice-150", sodiumMg: 0 };
    const { offer, store } = setup({ entries: [rice, { ...rice, id: 2, foodId: 107, dayKey: "2026-12-29" }] });

    expect((await offer()).notes.saltUnknown).toBe(false);
    // Only today's foods matter.
    expect(store.measuredFoodIds).toHaveBeenCalledWith([102]);
  });

  it("never gives an underweight person less than the usual lunch", async () => {
    const { offer } = setup({ profile: { ...PROFILE, weightKg: 45 } });

    const { options } = await offer();

    expect(Math.min(...options.map(({ totals }) => totals.calories))).toBeGreaterThanOrEqual(608.3);
  });

  it("answers in Japanese, with the food names of the list", async () => {
    const { options } = await setup().offer("ja");

    const items = options.flatMap((option) => option.items);
    expect(items.filter(({ name, nameJa }) => name !== nameJa)).toEqual([]);
    expect(items[0]).toMatchObject({ name: "ja rice-150", portion: "1人前" });
    expect(options[0].reason).toBe("おすすめの中で、塩分がいちばん少ない食事です。");
  });

  describe("without a meal that fits", () => {
    /** The list has only foods with allergens, and Nam declares every allergy. */
    const withAllergensOnly = () => {
      const all = setup();
      FIXTURE.filter(({ allergens }) => allergens.length === 0).forEach(({ code }) => all.foods.delete(code));
      return all;
    };

    it("answers none, and forgets the old meals", async () => {
      const { get, offer, declare, rows } = withAllergensOnly();
      const before = await offer();

      declare({ allergies: ALL_ALLERGIES });
      await expect(get()).resolves.toEqual({ state: "none", meal: "lunch" });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ options: [], facts: [], selectedKey: "", selectedByUser: false });

      declare({ allergies: [] });
      await expect(offer()).resolves.toEqual(before);
      expect(rows).toHaveLength(1);
      expect(rows[0].selectedKey).toBe(before.selectedKey);
    });

    it("stores nothing when there was no meal before", async () => {
      const { get, declare, store } = withAllergensOnly();
      declare({ allergies: ALL_ALLERGIES });

      await expect(get()).resolves.toEqual({ state: "none", meal: "lunch" });
      expect(store.insert).not.toHaveBeenCalled();
      expect(store.replace).not.toHaveBeenCalled();
    });
  });

  describe("two requests at the same moment", () => {
    it("end with one row, which both answers show", async () => {
      const { get, rows, store } = setup();

      const [one, other] = (await Promise.all([get(), get()])).map(mealOf);

      expect(store.insert).toHaveBeenCalledTimes(2);
      expect(rows).toHaveLength(1);
      expect(one).toEqual(other);
      expect(one).toMatchObject({ id: rows[0].id, selectedKey: rows[0].selectedKey });
      expect(keysOf(one.options)).toEqual(keysOf(rows[0].options));
    });

    it("never show meals that the other one stored before an allergy was added", async () => {
      const before = setup();
      await before.offer();
      const { add, offer, rows, store } = setup({ profile: { ...PROFILE, allergies: ["Soy"] } });
      store.insert.mockImplementationOnce(async (_userId, dateKey, meal) => ({ ...add(dateKey, meal, before.rows[0]) }));

      expectNoSoy(await offer(), rows[0]);
    });
  });

  describe("when something happens while it runs", () => {
    /** Nam has a stored lunch, and his new target means that the next `get` has something to write. */
    const withNewTarget = async () => {
      const all = setup();
      const lunch = await all.offer();
      all.person.targetCalories = 1800;
      return { ...all, lunch };
    };

    it("keeps a meal that is chosen meanwhile", async () => {
      const { service, duringNextGet, offer, rows, lunch } = await withNewTarget();
      const { profileKey } = rows[0];
      const { key } = lunch.options[2];
      duringNextGet(() => service.select(USER, lunch.id, key));

      const now = await offer();

      expect(now.selectedKey).toBe(key);
      expect(rows[0]).toMatchObject({ selectedKey: key, selectedByUser: true });
      expect(keysOf(rows[0].options)).toEqual(keysOf(now.options));
      // The new target counts as well.
      expect(rows[0].profileKey).not.toBe(profileKey);
    });

    it("keeps what a newer request stored with a newer profile", async () => {
      const { duringNextGet, declare, offer, rows } = await withNewTarget();
      let newer: Offer | undefined;
      duringNextGet(async () => {
        declare({ allergies: ["Soy"] });
        newer = await offer();
      });

      const lunch = await offer();

      expect(lunch).toEqual(newer);
      expectNoSoy(lunch, rows[0]);
    });

    it("keeps what a newer request stored first with a newer profile", async () => {
      const { duringNextGet, declare, offer, rows } = setup();
      duringNextGet(async () => {
        declare({ allergies: ["Soy"] });
        await offer();
      });

      expectNoSoy(await offer(), rows[0]);
      expect(rows).toHaveLength(1);
    });

    it("keeps what a newer request made of a newer diary", async () => {
      const { duringNextGet, person, offer, rows, foods } = setup();
      await offer();
      foods.delete("SHOP:natto");
      duringNextGet(async () => {
        person.entries = [PHO, { ...PHO, id: 2, meal: "snack", name: "Bánh", calories: 100, sodiumMg: 600 }];
        await offer();
      });

      const lunch = await offer();

      expect(mostSaltOf(lunch)).toBeLessThanOrEqual(((7.5 - 3.01) * 0.35) / 0.75);
      expect(keysOf(rows[0].options)).toEqual(keysOf(lunch.options));
    });

    it("leaves a meal alone that is eaten meanwhile, and goes on to the next one", async () => {
      const { service, duringNextGet, offer, rows, lunch } = await withNewTarget();
      const { options, profileKey } = rows[0];
      duringNextGet(() => service.eat(USER, lunch.id, FIRST, REQUEST));

      expect((await offer()).meal).toBe("dinner");

      expect(rows[0]).toMatchObject({ options, profileKey, selectedKey: FIRST, eatenKey: FIRST });
    });

    it("leaves a meal alone that is eaten for the second time meanwhile", async () => {
      const { service, duringNextGet, offer, person, rows, foods } = setup();
      const { id } = await offer();
      await service.eat(USER, id, FIRST, REQUEST);
      person.entries = [PHO];
      foods.delete("SHOP:natto");
      const { options } = rows[0];
      duringNextGet(() => service.eat(USER, id, FIRST, REQUEST.replace(/1$/, "2")));

      expect((await offer()).meal).toBe("dinner");

      expect(rows[0].options).toEqual(options);
    });

    it("answers from the last read, without writing, when it always comes too late", async () => {
      const { declare, offer, rows, store, facts } = await withNewTarget();
      const before = structuredClone(rows[0]);
      store.replace.mockImplementation(async () => {
        if (store.replace.mock.calls.length === 3) declare({ allergies: ["Soy"] });
        return false;
      });
      facts.loadInput.mockClear();

      const lunch = await offer();

      expect(codesOf(lunch).filter((code) => SOY.includes(code))).toEqual([]);
      expect(keysOf(lunch.options)).toContain(lunch.selectedKey);
      expect(lunch.notes.checkLabels).toBe(true);
      expect(store.replace).toHaveBeenCalledTimes(3);
      expect(facts.loadInput).toHaveBeenCalledTimes(4);
      expect(rows).toEqual([before]);
    });
  });

  describe("the profile key", () => {
    const base = { profile: { ...PROFILE, conditions: ["Heart disease", "hypertension"], allergies: ["Eggs", "Fish"] } };
    const keyAfter = async (changes: Partial<Person>) => {
      const all = setup(base);
      await all.offer();
      Object.assign(all.person, changes);
      const before = all.rows[0].profileKey;
      await all.get();
      return { before, after: all.rows[0].profileKey };
    };
    const profileWith = (changes: Partial<AdviceProfile>) => ({ profile: { ...base.profile, ...changes } });

    it.each<[string, Partial<Person>]>([
      ["a condition less", profileWith({ conditions: ["heart_disease"] })],
      ["an allergy more", profileWith({ allergies: ["Eggs", "Fish", "Sesame"] })],
      ["an unknown weight", profileWith({ weightKg: null })],
      ["another target", { targetCalories: 1800 }],
      ["another protein target", { thresholds: [threshold("protein", 100, 120), ...THRESHOLDS.slice(1)] }],
      ["an own salt limit", { limits: { salt: { grams: 5, source: "custom" }, saturatedFat: null } }],
      // The same row counts in another way when the person set it: 6 % of energy does not cap it.
      ["an own saturated fat limit", { limits: { salt: null, saturatedFat: { grams: 13.5, source: "custom" } } }],
      ["another split of the day", { mealSplits: { breakfast: 20, lunch: 40, dinner: 30, snack: 10 } }],
    ])("changes with %s", async (_change, changes) => {
      const { before, after } = await keyAfter(changes);
      expect(after).not.toBe(before);
    });

    it.each<[string, Partial<Person>]>([
      ["another spelling or order of the conditions", profileWith({ conditions: ["Hypertension ", " HEART  disease", " "] })],
      ["another spelling or order of the allergies", profileWith({ allergies: ["fish", " ", "EGGS ", "Eggs"] })],
      ["something new in the diary", { entries: [PHO, { ...PHO, id: 2, meal: "snack", calories: 50, sodiumMg: 10 }] }],
      ["the default split written out", { mealSplits: { snack: 10, breakfast: 25, lunch: 35, dinner: 30 } }],
    ])("stays with %s", async (_change, changes) => {
      const { before, after } = await keyAfter(changes);
      expect(after).toBe(before);
    });
  });

  it.each([0, null, NaN])("uses the default target and its protein when the target is %p", async (targetCalories) => {
    const usual = await setup({ targetCalories: 2300, thresholds: [] }).offer();

    expect((await setup({ targetCalories, thresholds: [] }).offer()).options).toEqual(usual.options);
  });
});

describe("MealSuggestionService.select and eat", () => {
  it("does not choose an old meal with a new allergy, but still logs one that was eaten", async () => {
    const { service, offer, declare, person, store } = setup();
    const { id } = await offer();

    declare({ allergies: ["Soy"] });
    await expectRefused(service.select(USER, id, FIRST), ConflictException);
    declare({ allergies: [], conditions: ["diabetes"] });
    await expectRefused(service.select(USER, id, FIRST), ConflictException);
    expect(store.select).not.toHaveBeenCalled();

    declare({ allergies: ["Soy"] });
    await expect(service.eat(USER, id, FIRST, REQUEST)).resolves.toMatchObject({ dateKey: TODAY });
    expect(store.eat).toHaveBeenCalledWith(USER, id, FIRST, REQUEST, expect.any(Map));
    expect(person.entries.slice(1).map(({ foodId }) => foodId)).toEqual([102, 106, 107, 110]);
  });

  it("chooses a meal although a blank allergy is declared", async () => {
    const { service, offer, declare, rows } = setup();
    const { id } = await offer();
    declare({ allergies: [" "] });

    await service.select(USER, id, FIRST);

    expect(rows[0]).toMatchObject({ selectedKey: FIRST, selectedByUser: true });
  });

  it("refuses a meal that is not offered, and a suggestion that is not there", async () => {
    const { service, offer, foods, store } = setup();
    const { id } = await offer();

    await expectRefused(service.select(USER, id, "SHOP:cup-noodlex1"), ConflictException);
    await expectRefused(service.select(USER, id + 1, FIRST), NotFoundException);
    store.select.mockResolvedValueOnce(false);
    await expectRefused(service.select(USER, id, FIRST), NotFoundException);
    foods.delete("SHOP:tofu-150");
    await expectRefused(service.select(USER, id, FIRST), ConflictException);
  });
});

describe("with a food that the person scanned", () => {
  const SCANNED = "SCAN:12";
  const CUP_NOODLES: ScanChange = {
    nameJa: "カップ麺", nameVi: "Mì ly", nameEn: "Cup noodles", ingredientsJa: "油揚げめん、食塩、しょうゆ",
    allergens: [{ key: "wheat", evidence: "めん", level: "contains" }],
    basis: { packageAmount: 77 }, nutrients: { calories: 350, proteinG: 8, saltG: 1.5, saturatedFatG: 2 },
  };
  const BANANA: ScanChange = {
    nameJa: "バナナ", nameVi: "Chuối", nameEn: "Banana", ingredientsJa: "バナナ", allergens: [],
    nutrients: { calories: 90, proteinG: 1, saltG: 0, saturatedFatG: 0 },
    kind: { role: "fruit_dairy", style: "other", hasVegetables: false, by: "ai" },
  };
  const mealsWithScan = ({ options }: Offer) => options.filter(({ items }) => items.some(({ code }) => code === SCANNED));
  /** Few foods, so that every meal that keeps the rules is among the ten. */
  const withFew = (slugs: string[], changes: Parameters<typeof setup>[0]) =>
    setup({ ...changes, listed: LISTED.filter(({ code }) => slugs.includes(code.slice("SHOP:".length))) });

  it.each<[string, string[], string[][]]>([
    ["once without an allergy", [], [[]]],
    ["once with a blank allergy", [" "], [[]]],
    // What was eaten before may be a food that is barred now.
    ["also without the allergies, if there are any", ["Eggs"], [["Eggs"], []]],
  ])("reads the scanned foods %s", async (_times, allergies, reads) => {
    const { offer, scanned } = setup({ scans: [scan()], profile: { ...PROFILE, allergies } });

    await offer();

    expect(scanned.forUser.mock.calls).toHaveLength(reads.length);
    expect(scanned.forUser.mock.calls).toEqual(expect.arrayContaining(reads.map((read) => [USER, read])));
  });

  it("warns once when the scanned foods cannot be read", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { offer, scanned } = setup();
    scanned.forUser.mockRejectedValue(new Error("the connection was lost"));

    const lunch = await offer();

    const { calls } = warn.mock;
    warn.mockRestore();
    expect(lunch.selectedKey).toBe(FIRST);
    expect(calls).toEqual([["Scanned foods could not be read"]]);
  });

  it("says which food was scanned", async () => {
    const lunch = await setup({ scans: [scan()] }).offer();

    const items = lunch.options.flatMap((option) => option.items);
    expect(items.find(({ code }) => code === SCANNED)).toEqual({
      code: SCANNED, foodId: 12, name: "Cơm nắm cá hồi", nameJa: "鮭おにぎり", portion: "1 gói (110 g)", servings: 1,
      scanned: true,
    });
    const listed = items.filter(({ code }) => code !== SCANNED);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter(({ scanned }) => scanned !== false)).toEqual([]);
  });

  it.each<[string, (all: ReturnType<typeof setup>) => void]>([
    ["deleted", ({ scans }) => scans.pop()],
    ["with an allergen of a new allergy", ({ declare }) => declare({ allergies: ["Fish"] })],
    ["with other numbers", ({ scans }) => { scans[0] = scan({ nutrients: { saltG: 6 } }); }],
    ["that the person wants no suggestions of", ({ scans }) => {
      scans[0] = scan({ kind: { role: "none", style: "other", hasVegetables: false, by: "person" } });
    }],
  ])("no longer shows a stored meal with a food now %s", async (_change, change) => {
    const all = setup({ scans: [scan()] });
    const before = await all.offer();
    const { key } = mealsWithScan(before)[0];
    await all.service.select(USER, before.id, key);

    change(all);
    const lunch = await all.offer();

    expect(codesOf(lunch)).not.toContain(SCANNED);
    expect(keysOf(all.rows[0].options)).toEqual(keysOf(lunch.options));
    expect(all.rows[0].selectedKey).toBe(lunch.selectedKey);
    await expectRefused(all.service.select(USER, lunch.id, key), ConflictException);
  });

  it.each<[string, (scans: Scan[]) => void]>([
    ["deleted", (scans) => scans.pop()],
    ["with other numbers", (scans) => { scans[0] = scan({ nutrients: { calories: 260 } }); }],
  ])("does not log a meal with a food that is %s between the card and the button", async (_change, change) => {
    const { service, offer, person, rows, scans } = setup({ scans: [scan()] });
    const lunch = await offer();

    change(scans);

    await expect(service.eat(USER, lunch.id, mealsWithScan(lunch)[0].key, REQUEST)).rejects.toBeInstanceOf(ConflictException);
    expect(person.entries).toEqual([PHO]);
    expect(rows[0].eatenKey).toBeNull();
  });

  it("logs a scanned food that was eaten although its allergy was declared since", async () => {
    const { service, offer, person, declare } = setup({ scans: [scan()] });
    const lunch = await offer();
    declare({ allergies: ["Fish"] });

    await service.eat(USER, lunch.id, mealsWithScan(lunch)[0].key, REQUEST);

    expect(person.entries.map(({ foodId }) => foodId)).toContain(12);
  });

  it("a wrong kind never brings in too much salt", async () => {
    const offerWithSalt = (saltG: number) => withFew(["rice-150", "salad-chicken", "tofu-150", "green-salad"], {
      scans: [scan({
        ...CUP_NOODLES, nutrients: { ...CUP_NOODLES.nutrients, saltG },
        kind: { role: "vegetable", style: "other", hasVegetables: true, by: "ai" },
      })],
    }).offer();

    expect(mealsWithScan(await offerWithSalt(0.5)).length).toBeGreaterThan(0);
    const lunch = await offerWithSalt(4.9);
    expect(mealsWithScan(lunch)).toEqual([]);
    expect(mostSaltOf(lunch)).toBeLessThanOrEqual(2.8);
  });

  it("keeps bananas away from a person with high blood pressure", async () => {
    const offerTo = (profile: AdviceProfile) =>
      withFew(["rice-150", "salad-chicken", "tofu-150", "green-salad"], { profile, scans: [scan(BANANA)] }).offer();

    expect(mealsWithScan(await offerTo(PROFILE)).length).toBeGreaterThan(0);
    expect(mealsWithScan(await offerTo({ ...PROFILE, conditions: ["hypertension"] }))).toEqual([]);
  });

  it.each<[string, ScanChange]>([
    ["金のつぶ", { nameJa: "金のつぶ たれたっぷり", nameEn: "Fermented soybeans", nameVi: "Đậu nành lên men" }],
    ["国産ひきわり", { nameJa: "国産ひきわり", nameEn: "Crushed fermented soybeans", nameVi: "Đậu nành nghiền" }],
    ["renamed", { nameJa: "金のつぶ", nameEn: "Kin no Tsubu natto", nameVi: "Kin no Tsubu" }],
    ["おかめ納豆 over two lines", { nameJa: "おかめ納\n豆", nameEn: "Okame", nameVi: "Okame" }],
  ])("keeps natto away from a person with heart disease: %s", async (label, names) => {
    const natto = scan({
      ...names, ingredientsJa: "大豆（アメリカ）、米粉、納豆菌、（添付たれ）砂糖混合ぶどう糖果糖液糖、しょうゆ", allergens: [],
      nutrients: { calories: 90, proteinG: 7.5, saltG: 0.5, saturatedFatG: 0.6 },
      kind: { role: "protein", style: "other", hasVegetables: false, by: "ai" },
    });
    if (label === "renamed") natto.food.foodName = "Món của tôi";
    const offerTo = (profile: AdviceProfile) =>
      withFew(["rice-150", "salad-chicken", "tofu-150", "green-salad"], { profile, scans: [natto] }).offer();

    expect(mealsWithScan(await offerTo(PROFILE)).length).toBeGreaterThan(0);
    expect(mealsWithScan(await offerTo({ ...PROFILE, conditions: ["hypertension"] })).length).toBeGreaterThan(0);
    expect(mealsWithScan(await offerTo({ ...PROFILE, conditions: ["Heart disease"] }))).toEqual([]);
  });

  it("never puts hidden natto beside other natto or tofu", async () => {
    const natto = (id: string) => {
      const { food, row } = scan({
        nameJa: `金のつぶ${id}`, nameEn: "Kin no Tsubu", nameVi: "Kin no Tsubu", ingredientsJa: "大豆、納豆菌", allergens: [],
        nutrients: { calories: 90, proteinG: 7.5, saltG: 0.5, saturatedFatG: 0.6 },
        kind: { role: "protein", style: "other", hasVegetables: false, by: "ai" },
      });
      return { food: { ...food, id }, row: { ...row, foodId: id } } as unknown as Scan;
    };
    const listed = LISTED.filter(({ code }) => ["SHOP:rice-150", "SHOP:tofu-150", "SHOP:tuna-egg-salad", "SHOP:green-salad"].includes(code))
      .map((item) => (item.code === "SHOP:tofu-150" ? { ...item, name: { ...item.name, ja: "木綿豆腐" } } : item));

    const { options } = await setup({ listed, scans: [natto("12"), natto("13")] }).offer();

    expect(options.some(({ items }) => items.some(({ scanned }) => scanned))).toBe(true);
    for (const { items } of options) {
      expect(items.filter((item) => item.scanned || item.code === "SHOP:tofu-150").length).toBeLessThanOrEqual(1);
    }
  });

  it("asks for protein beside a scanned full meal with 8 g of it", async () => {
    const lunch = await withFew(["tofu-150", "green-salad", "tuna-egg-salad", "mikan", "yogurt-plain"], {
      scans: [scan({ ...CUP_NOODLES, kind: { role: "full_meal", style: "noodle", hasVegetables: false, by: "ai" } })],
    }).offer();

    const meals = mealsWithScan(lunch);
    expect(meals.length).toBeGreaterThan(0);
    const withoutProtein = meals.filter(({ items }) => !items.some(({ code }) => {
      const food = byCode.get(code);
      return food?.role === "protein" || (food?.role === "full_meal" && food.nutrients.proteinG >= 10);
    }));
    expect(withoutProtein).toEqual([]);
  });
});

describe("without a shop food in the database", () => {
  const warnings = () => jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  afterEach(() => jest.restoreAllMocks());

  it("warns once, and says nothing of the person", async () => {
    const warn = warnings();
    const { get, foods } = setup();
    foods.clear();

    await expect(Promise.all([get(), get()])).resolves.toEqual([{ state: "none", meal: "lunch" }, { state: "none", meal: "lunch" }]);
    await get();

    expect(warn.mock.calls).toEqual([["[MEAL-SUGGESTION] reason=no_shop_foods"]]);
  });

  it("does not warn without access, or when only this person may have none of the foods", async () => {
    const warn = warnings();
    const closed = setup({ access: "off" });
    closed.foods.clear();

    await expect(closed.get()).resolves.toEqual({ state: "off" });

    const allergic = setup({ profile: { ...PROFILE, allergies: ALL_ALLERGIES } });
    FIXTURE.filter(({ allergens }) => allergens.length === 0).forEach(({ code }) => allergic.foods.delete(code));
    await expect(allergic.get()).resolves.toMatchObject({ state: "none" });

    expect(warn).not.toHaveBeenCalled();
  });
});

it("logs no food, reason or figure", async () => {
  const spies = [
    ...(["log", "error", "warn", "debug", "verbose", "fatal"] as const).map((name) =>
      jest.spyOn(Logger.prototype, name).mockImplementation(() => undefined)),
    ...(["log", "info", "warn", "error", "debug"] as const).map((name) =>
      jest.spyOn(console, name).mockImplementation(() => undefined)),
  ];
  const { service, offer, declare, get } = setup();
  const { id } = await offer();
  await service.select(USER, id, FIRST);
  await service.eat(USER, id, FIRST, REQUEST);
  declare({ allergies: ["Soy"] });
  await service.select(USER, id, FIRST).catch(() => undefined);
  await get();

  const calls = spies.flatMap((spy) => spy.mock.calls as unknown[][]);
  spies.forEach((spy) => spy.mockRestore());
  expect(calls).toEqual([]);
});
