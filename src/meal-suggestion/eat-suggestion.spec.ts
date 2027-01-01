import { ConflictException, NotFoundException } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { LogFoodService } from "../nutrition/log-food.service";
import { FIXTURE, LISTED, pick } from "./__fixtures__/items";
import { type Scan, scan, type ScanChange, scannedFoods } from "./__fixtures__/scans";
import { toOption } from "./meal-rules";
import { MealSuggestionStoreService } from "./meal-suggestion-store.service";
import type { SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";
import type { MealOption } from "./types";

const USER = 7;
const FOODS = [pick("onigiri-salmon", 2), pick("tofu-150"), pick("green-salad")];
const MEAL_A: MealOption = {
  ...toOption(FOODS),
  items: FOODS.map(({ item, servings }) => ({ code: item.code, servings })),
};
const MEAL_B = toOption([pick("rice-150"), pick("salad-chicken"), pick("green-salad")]);

const requestId = (n: number) => `6f1f7a3e-0b0e-4c55-9d2a-00000000000${n}`;

/** Today's foods by code, with some changed, or gone when null. */
function itemsWith(changes: Record<string, Partial<SuggestItem> | null> = {}): Map<string, SuggestItem> {
  return new Map(FIXTURE.flatMap((item): [string, SuggestItem][] => {
    const change = changes[item.code];
    return change === null ? [] : [[item.code, { ...item, ...change }]];
  }));
}

/**
 * Suggestion 5 and the diary of its owner in memory. What a transaction writes is seen by others only after it
 * commits, and a read with FOR UPDATE waits for the transaction that holds the row. Nothing works outside of one.
 */
function setup() {
  const suggestion = {
    Id: "5", DateKey: "2026-12-30", Meal: "lunch", Options: [MEAL_A, MEAL_B], Facts: [], SelectedKey: MEAL_B.key,
    SelectedByUser: false, AiReason: null, EatenKey: null as string | null, EatenLogIds: null as number[] | null,
    ProfileKey: "profile",
  };
  const logs: any[] = [];
  const foods: any[] = FIXTURE.map(({ foodId, name, nutrients }) => ({
    id: String(foodId), foodName: name.vi, calories: nutrients.calories, servingSize: 1, servingUnit: "serving",
  }));
  let uncommitted: Partial<typeof suggestion> = {};
  const fail = { eatenUpdate: false };

  const answer = async (sql: string, parameters: any[], hold: (key: string) => Promise<void>) => {
    if (sql.includes('"MealSuggestion"')) {
      const own = parameters[0] === USER && parameters[1] === 5;
      if (sql.includes('UPDATE "MealSuggestion"')) {
        const [, , key, ids] = parameters;
        if (own) uncommitted = { EatenKey: key, EatenLogIds: JSON.parse(ids), SelectedKey: key, SelectedByUser: true };
        if (fail.eatenUpdate) throw new Error("the connection was lost");
        return [[], own ? 1 : 0];
      }
      if (/FOR UPDATE\s*$/.test(sql)) await hold("suggestion 5");
      uncommitted = {};
      return own ? [{ ...suggestion }] : [];
    }
    if (sql.includes('FROM "LogFood"')) {
      const [userId, ids] = parameters;
      return logs
        .filter((row) => row.userId === userId && ids.includes(Number(row.id)))
        .filter((row) => !sql.includes('"DelFlag" = false') || !row.delFlag)
        .map((row) => ({ Id: row.id }));
    }
    return undefined;
  };

  const foodRepo = onlyInTransaction({
    findOne: async ({ where }: any) => foods.find((food) => Number(food.id) === where.id) ?? null,
  });
  const db = requestDb({
    answer,
    inTransaction: (repo) => (repo === foodRepo.outside ? foodRepo.inside : repo),
    onCommit: (saved) => { logs.push(...saved); Object.assign(suggestion, uncommitted); },
  });
  const logFood = new LogFoodService(
    { manager: db.manager, create: (row: object) => ({ ...row }) } as any, foodRepo.outside as any, {} as any,
  );
  // A transaction that fails takes its changes with it.
  const manager = {
    transaction: (work: any) => db.manager.transaction(work).catch((error) => {
      uncommitted = {};
      throw error;
    }),
  };
  const store = new MealSuggestionStoreService({ manager } as unknown as DataSource, logFood);
  const eat = ({ userId = USER, id = 5, key = MEAL_A.key, request = 1, items = itemsWith() } = {}) =>
    store.eat(userId, id, key, requestId(request), items);
  const remove = (...ids: number[]) =>
    logs.filter((row) => ids.includes(Number(row.id))).forEach((row) => { row.delFlag = true; });
  return { ...db, eat, remove, logs, foods, suggestion, fail };
}

const FIRST = { ids: [100, 101, 102], dateKey: "2026-12-30" };

async function expectChanged(eaten: Promise<unknown>) {
  const error: any = await eaten.catch((e) => e);
  expect(error).toBeInstanceOf(ConflictException);
  expect(error.getResponse()).toMatchObject({ errorKey: "mealSuggestion.errors.changed" });
}

describe("MealSuggestionStoreService.eat", () => {
  it("logs every food of the meal, on its day and in its meal", async () => {
    const { eat, logs, suggestion } = setup();
    await expect(eat()).resolves.toEqual(FIRST);

    expect(logs.map((row) => [Number(row.id), row.foodId, row.numberOfServings]))
      .toEqual(FOODS.map(({ item, servings }, i) => [100 + i, item.foodId, String(servings)]));
    expect(logs.map((row) => row.numberOfServings)).toEqual(["2", "1", "1"]);
    for (const row of logs) {
      expect(row).toMatchObject({ userId: USER, meal: 2, mealType: "lunch", delFlag: false });
      expect(row.loggedAt.toISOString()).toBe("2026-12-30T12:00:00.000Z");
    }
    // The diary shows the energy that the card showed.
    expect(logs.reduce((total, row) => total + Number(row.calories), 0)).toBe(MEAL_A.totals.calories);
    expect(suggestion).toMatchObject({
      EatenKey: MEAL_A.key, EatenLogIds: [100, 101, 102], SelectedKey: MEAL_A.key, SelectedByUser: true,
    });
  });

  it("answers a used request id with the first ids, also after the entries were deleted, and logs nothing", async () => {
    const { eat, remove, logs } = setup();
    await eat();
    await expect(eat()).resolves.toEqual(FIRST);
    remove(100, 101, 102);
    await expect(eat()).resolves.toEqual(FIRST);
    expect(logs).toHaveLength(3);
  });

  it("logs nothing for a new request id while one entry is still in the diary", async () => {
    const { eat, remove, logs, suggestion } = setup();
    await eat();
    remove(100, 101);
    await expect(eat({ request: 2 })).resolves.toEqual({ ids: [102], dateKey: "2026-12-30" });
    // Another meal of the same suggestion, and a food that is gone since, make no difference.
    await expect(eat({ request: 3, key: MEAL_B.key, items: new Map() })).resolves.toMatchObject({ ids: [102] });
    expect(logs).toHaveLength(3);
    expect(suggestion).toMatchObject({ EatenKey: MEAL_A.key, EatenLogIds: [100, 101, 102], SelectedKey: MEAL_A.key });
  });

  it("logs again for a new request id once every entry is deleted", async () => {
    const { eat, remove, logs, suggestion } = setup();
    await eat();
    remove(100, 101, 102);
    await expect(eat({ request: 2 })).resolves.toEqual({ ids: [103, 104, 105], dateKey: "2026-12-30" });
    expect(logs).toHaveLength(6);
    expect(suggestion.EatenLogIds).toEqual([103, 104, 105]);
  });

  it("logs one meal when two phones press at the same moment", async () => {
    const { eat, logs, claims } = setup();
    const [first, second] = await Promise.all([eat({ request: 1 }), eat({ request: 2 })]);
    expect(first).toEqual(FIRST);
    expect(second).toEqual(first);
    expect(logs).toHaveLength(3);
    expect(claims.size).toBe(2);
  });

  it("logs one meal when one phone sends the same request many times at once", async () => {
    const { eat, logs } = setup();
    await expect(Promise.all(Array.from({ length: 5 }, () => eat()))).resolves.toEqual(Array(5).fill(FIRST));
    expect(logs).toHaveLength(3);
  });

  it("logs all or nothing", async () => {
    const { eat, logs, foods, suggestion, claims } = setup();
    const third = foods.findIndex((food) => Number(food.id) === FOODS[2].item.foodId);
    const [gone] = foods.splice(third, 1);

    await expect(eat()).rejects.toBeInstanceOf(NotFoundException);
    expect(logs).toHaveLength(0);
    expect(suggestion).toMatchObject({ EatenKey: null, EatenLogIds: null, SelectedKey: MEAL_B.key, SelectedByUser: false });
    expect(claims.size).toBe(0);

    foods.push(gone);
    await expect(eat()).resolves.toMatchObject({ ids: [expect.any(Number), expect.any(Number), expect.any(Number)] });
    expect(logs).toHaveLength(3);
  });

  it("logs nothing when the meal cannot be marked as eaten after its entries were saved", async () => {
    const { eat, logs, suggestion, claims, statements, fail } = setup();
    fail.eatenUpdate = true;

    await expect(eat()).rejects.toThrow("the connection was lost");
    expect(statements.some((sql) => sql.includes('UPDATE "MealSuggestion"'))).toBe(true);
    expect(logs).toHaveLength(0);
    expect(suggestion).toMatchObject({ EatenKey: null, EatenLogIds: null, SelectedKey: MEAL_B.key, SelectedByUser: false });
    expect(claims.size).toBe(0);

    fail.eatenUpdate = false;
    await expect(eat()).resolves.toMatchObject({ ids: [expect.any(Number), expect.any(Number), expect.any(Number)] });
    expect(logs).toHaveLength(3);
    expect(suggestion.EatenKey).toBe(MEAL_A.key);
  });

  it.each([
    ["an unknown key", { key: "SHOP:cup-noodlex1" }],
    ["a food that is gone", { items: itemsWith({ "SHOP:tofu-150": null }) }],
    // The card and the diary would show different figures.
    ["a food with other figures", {
      items: itemsWith({ "SHOP:tofu-150": { nutrients: { ...pick("tofu-150").item.nutrients, calories: 90 } } }),
    }],
  ])("answers 409 to a meal that is no longer offered: %s", async (_name, over) => {
    const { eat, logs, suggestion, claims } = setup();
    await expectChanged(eat(over));
    expect(logs).toHaveLength(0);
    expect(suggestion.EatenLogIds).toBeNull();
    expect(claims.size).toBe(0);
  });

  it("still answers a request that was logged before its meal changed", async () => {
    const { eat, logs, suggestion } = setup();
    await eat();
    suggestion.Options = [];
    await expect(eat({ items: new Map() })).resolves.toEqual(FIRST);
    expect(logs).toHaveLength(3);
  });

  it("passes the serving size of an item that has one", async () => {
    const { eat, logs, foods } = setup();
    // The label gives its figures for 65 g, and the card shows a portion of 130 g.
    Object.assign(foods.find((food) => Number(food.id) === pick("tofu-150").item.foodId), { servingSize: 65, calories: 42 });
    await eat({ items: itemsWith({ "SHOP:tofu-150": { servingSize: 130 } }) });
    expect(logs.map((row) => [row.servingSize, row.calories])).toEqual([["1", "356"], ["130", "84"], ["1", "22"]]);
  });

  it("answers 404 to the suggestion of someone else", async () => {
    const { eat, logs, claims } = setup();
    for (const over of [{ userId: 8 }, { id: 6 }]) {
      const error = await eat(over).catch((e) => e);
      expect(error).toBeInstanceOf(NotFoundException);
      expect(error.getResponse()).toMatchObject({ errorKey: "mealSuggestion.errors.notFound" });
    }
    expect(logs).toHaveLength(0);
    expect(claims.size).toBe(0);
  });

  it("refuses a request id that was used for another meal", async () => {
    const { eat, remove, logs } = setup();
    await eat();
    remove(100, 101, 102);
    const error = await eat({ key: MEAL_B.key }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ errorKey: "common.errors.requestIdReused" });
    expect(logs).toHaveLength(3);
  });

  it("holds the account and the request id before the suggestion", async () => {
    const { eat, statements } = setup();
    await eat();
    const first = (words: string) => statements.findIndex((sql) => sql.includes(words));
    expect(first('"AppUser"')).toBe(0);
    expect(first('INSERT INTO "LogFoodCopy"')).toBe(1);
    expect(first("FOR UPDATE")).toBeGreaterThan(1);
    expect(statements[first("FOR UPDATE")]).toMatch(/WHERE "UserId" = \$1 AND "Id" = \$2 FOR UPDATE$/);
  });
});

describe("MealSuggestionStoreService.eat with a scanned food", () => {
  /** A salad of 130 g whose label gives its figures for 100 g. */
  const SALAD: ScanChange = {
    nameJa: "グリーンサラダ", nameVi: "Salad", nameEn: "Green salad", ingredientsJa: "レタス、キャベツ", allergens: [],
    basis: { kind: "100g", packageAmount: 130 },
    nutrients: { calories: 25, proteinG: 1.2, fatG: 0.3, carbsG: 4.6, saltG: 0.1, saturatedFatG: 0.1 },
    kind: { role: "vegetable", style: "other", hasVegetables: true, by: "ai" },
  };

  /** The suggestion holds one meal: the scanned salad with rice and chicken. Every press reads today's foods. */
  async function setupScanned() {
    const all = setup();
    const scans: Scan[] = [];
    const removeFood = () => scans.splice(0).forEach(({ food }) => all.foods.splice(all.foods.indexOf(food), 1));
    const save = (saved: Scan) => {
      removeFood();
      scans.push(saved);
      all.foods.push(saved.food);
    };
    save(scan(SALAD));
    const foodIds = new Map<string, number>(FIXTURE.map(({ code, foodId }) => [code, foodId]));
    const service = new SuggestItemsService(LISTED, { foodIds: async () => foodIds }, scannedFoods(scans));
    const itemsNow = async () =>
      new Map<string, SuggestItem>((await service.forUser(USER, [])).map((item) => [item.code, item]));

    const salad = (await itemsNow()).get("SCAN:12")!;
    const meal = toOption([{ item: salad, servings: 1 }, pick("rice-150"), pick("salad-chicken")]);
    all.suggestion.Options = [meal];
    const press = async () => all.eat({ key: meal.key, items: await itemsNow() });
    return { ...all, scans, save, removeFood, press, meal, salad };
  }

  it("logs what the card shows", async () => {
    const { press, logs, meal, salad } = await setupScanned();

    await press();

    expect(toOption([{ item: salad, servings: 1 }]).totals).toMatchObject({ calories: 32.5, saltG: 0.13 });
    expect(logs).toHaveLength(3);
    expect(logs.find((row) => row.foodId === 12)).toMatchObject({
      numberOfServings: "1", servingSize: "130", calories: "32.5", sodiumMg: "51.18",
    });
    expect(logs.reduce((total, row) => total + Number(row.calories), 0)).toBe(meal.totals.calories);
  });

  it.each<[string, (all: Awaited<ReturnType<typeof setupScanned>>) => void]>([
    ["deleted", ({ removeFood }) => removeFood()],
    ["with other numbers", ({ save }) => save(scan({ ...SALAD, nutrients: { ...SALAD.nutrients, calories: 60 } }))],
    ["in a package of another size", ({ save }) => save(scan({ ...SALAD, basis: { ...SALAD.basis, packageAmount: 150 } }))],
    ["with other numbers than its label", ({ scans }) => { scans[0].food.sodium = 400; }],
  ])("does not log a stored meal with a food now %s", async (_change, change) => {
    const all = await setupScanned();
    change(all);

    await expectChanged(all.press());

    expect(all.logs).toHaveLength(0);
    expect(all.suggestion).toMatchObject({ EatenKey: null, EatenLogIds: null });
    expect(all.claims.size).toBe(0);
  });
});
