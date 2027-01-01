import { BadRequestException, HttpException, NotFoundException } from "@nestjs/common";
import { DataSource, getMetadataArgsStorage } from "typeorm";
import { requestDb } from "../common/database/__fixtures__/request-db";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { FoodLabelEntity } from "./entities/food-label.entity";
import { foodValuesOf, FoodLabelsService, parseFoodName, SaveLabelInput } from "./food-labels.service";
import type { ChosenKind, SavedKind } from "./types";

type Food = Record<string, any>;
type Label = Record<string, any>;

const USER = 7;
const BARCODE = "4901930017310";

/** As Postgres does for an upsert: a column without a value keeps the stored one, or is empty in a new row. */
const merged = (stored: Label | undefined, row: Label): Label => ({
  ...(stored ?? { kind: null }),
  ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)),
});

/** In-memory stand-in for the transaction's entity manager. Like pg, it returns bigint ids as strings. */
function fakeDatabase({ foods = [] as Food[], labels = [] as Label[], allergies = null as string[] | null } = {}) {
  const queries: string[] = [];
  let nextId = 100;
  const manager = {
    query: jest.fn(async (sql: string, [userId, barcode]: [number, string]) => {
      queries.push(sql);
      if (sql.includes("pg_advisory_xact_lock")) return [];
      return labels
        .filter((label) => label.barcode === barcode)
        .filter((label) => foods.some((f) =>
          Number(f.id) === Number(label.foodId) && f.userId === userId && !f.delFlag))
        .sort((a, b) => b.scannedAt - a.scannedAt)
        .map((label) => ({ id: String(label.foodId) }));
    }),
    findOne: jest.fn(async (entity: unknown, { where }: { where: Food; select?: Food }) => {
      if (entity === AppUserEntity) return { id: String(USER), allergies };
      if (entity === FoodLabelEntity) return labels.find((label) => Number(label.foodId) === where.foodId) ?? null;
      expect(entity).toBe(FoodNutritionEntity);
      return foods.find((f) => Number(f.id) === where.id && f.userId === where.userId && f.delFlag === where.delFlag)
        ?? null;
    }),
    create: jest.fn((_entity: unknown, values: Food) => ({ ...values })),
    save: jest.fn(async (entity: unknown, food: Food) => {
      expect(entity).toBe(FoodNutritionEntity);
      if (food.id === undefined) {
        food.id = String(nextId++);
        foods.push(food);
      }
      return food;
    }),
    upsert: jest.fn(async (entity: unknown, row: Label, conflictPaths: string[]) => {
      expect(entity).toBe(FoodLabelEntity);
      expect(conflictPaths).toEqual(["foodId"]);
      const at = labels.findIndex((label) => Number(label.foodId) === row.foodId);
      if (at < 0) labels.push(merged(undefined, row));
      else labels[at] = merged(labels[at], row);
    }),
    update: jest.fn(async (entity: unknown, { foodId }: { foodId: number }, change: Label) => {
      expect(entity).toBe(FoodLabelEntity);
      labels.filter((label) => Number(label.foodId) === foodId).forEach((label) => Object.assign(label, change));
    }),
  };
  const transaction = jest.fn(async (run: (m: typeof manager) => unknown) => run(manager));
  const service = new FoodLabelsService({ transaction, manager } as unknown as DataSource);
  return { service, manager, transaction, foods, labels, queries };
}

const input = (over: Partial<SaveLabelInput> = {}): SaveLabelInput => ({
  nameJa: "鮭おにぎり", nameVi: "Cơm nắm cá hồi", nameEn: "Salmon rice ball", brand: "セブン",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: 110, amountUnit: "g" },
  nutrients: {
    calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1, sugarsG: 3, fiberG: 1, saturatedFatG: 0.5,
  },
  estimated: false,
  ingredientsJa: "ご飯、鮭、食塩、海苔", ingredientsVi: "cơm, cá hồi, muối, rong biển", ingredientsEn: "rice, salmon",
  allergens: [], ingredientsComplete: true, ingredientsConfirmed: true,
  barcode: null, source: "ai",
  ...over,
});

const ownFood = (over: Food = {}): Food => ({ id: "12", userId: USER, foodName: "old", delFlag: false, ...over });
const ownLabel = (over: Label = {}): Label =>
  ({ foodId: "12", barcode: BARCODE, scannedAt: new Date("2026-01-01T00:00:00Z"), ...over });

const expectNothingWritten = (db: ReturnType<typeof fakeDatabase>) => {
  expect(db.manager.save).not.toHaveBeenCalled();
  expect(db.manager.upsert).not.toHaveBeenCalled();
};

describe("FoodLabelsService.save", () => {
  it("creates an unverified food and its label in one transaction", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ barcode: BARCODE }));

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.foods).toHaveLength(1);
    expect(db.foods[0]).toMatchObject({
      foodName: "Cơm nắm cá hồi (鮭おにぎり)", category: "セブン", userId: USER, isVerified: false, delFlag: false,
      calories: 180, protein: 5, fat: 2, carbs: 35, fiber: 1, sugars: 3, saturatedFat: 0.5,
      servingSize: 1, servingUnit: "package", servingsPerContainer: 1,
    });
    expect(db.foods[0].sodium).toBeCloseTo(433.07, 2);
    expect(db.labels).toEqual([expect.objectContaining({ foodId: 100, barcode: BARCODE, source: "ai" })]);
    expect(db.labels[0].label.nutrients.saltG).toBe(1.1);
    expect(db.labels[0].label).not.toHaveProperty("barcode");
    expect(db.labels[0].label).not.toHaveProperty("source");
  });

  it("returns real numbers, an ISO date and the portion", async () => {
    const view = await fakeDatabase().service.save(USER, input({ barcode: BARCODE }));

    expect(view).toMatchObject({
      foodId: 100, owned: true, barcode: BARCODE, source: "ai", nameVi: "Cơm nắm cá hồi",
      portion: {
        servingSize: 1, servingUnit: "package", servingsPerPackage: 1, amountPerServing: 110, amountUnit: "g",
      },
    });
    expect(view.scannedAt).toBe(new Date(view.scannedAt).toISOString());
  });

  it.each([
    ["", "鮭おにぎり", "鮭おにぎり"],
    ["Cơm nắm", " ", "Cơm nắm"],
    ["鮭おにぎり", "鮭おにぎり", "鮭おにぎり"],
    ["", "", "Salmon rice ball"],
  ])("names the food once (vi %j, ja %j)", async (nameVi, nameJa, expected) => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ nameVi, nameJa }));
    expect(db.foods[0].foodName).toBe(expected);
  });

  it("writes 0 to the food columns for unprinted numbers and keeps them null in the label", async () => {
    const db = fakeDatabase();
    const nutrients = {
      calories: 180, proteinG: null, fatG: null, carbsG: null, saltG: null, sugarsG: null, fiberG: null,
      saturatedFatG: null,
    };
    const view = await db.service.save(USER, input({ nutrients }));

    expect(db.foods[0]).toMatchObject({
      protein: 0, fat: 0, carbs: 0, sodium: 0, fiber: 0, sugars: null, saturatedFat: null,
    });
    expect(view.nutrients).toEqual(nutrients);
    expect(db.labels[0].label.nutrients).toEqual(nutrients);
  });

  it("gives the food the serving of the label's basis", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({
      basis: { kind: "100g", servingAmount: null, servingsPerPackage: null, packageAmount: 250, amountUnit: "g" },
    }));
    expect(db.foods[0]).toMatchObject({ servingSize: 100, servingUnit: "g", servingsPerContainer: 2.5, calories: 180 });
  });

  it("uses one serving per container when the label does not say", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({
      basis: { kind: "serving", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
    }));
    expect(db.foods[0]).toMatchObject({ servingSize: 1, servingUnit: "serving", servingsPerContainer: 1 });
  });

  it("finds allergens in the Japanese ingredients that the input missed", async () => {
    const db = fakeDatabase({ allergies: ["Shellfish"] });
    const view = await db.service.save(USER, input({ ingredientsJa: "ご飯、えび、食塩", allergens: [] }));

    expect(db.labels[0].label.allergens).toEqual([expect.objectContaining({ key: "shrimp", level: "contains" })]);
    expect(view.allergyChecks).toEqual([expect.objectContaining({ label: "Shellfish", status: "contains" })]);
  });

  it("keeps the allergens of the input", async () => {
    const hit = { key: "milk" as const, level: "may_contain" as const, evidence: "乳" };
    const view = await fakeDatabase().service.save(USER, input({ allergens: [hit] }));
    expect(view.allergens).toContainEqual(hit);
  });

  it.each(["", " 　\n"])("never stores a blank ingredient list (%j) as complete or confirmed", async (ingredientsJa) => {
    const db = fakeDatabase({ allergies: ["Eggs"] });
    const view = await db.service.save(USER, input({ ingredientsJa }));

    expect(db.labels[0].label).toMatchObject({ ingredientsComplete: false, ingredientsConfirmed: false });
    expect(view).toMatchObject({ ingredientsComplete: false, ingredientsConfirmed: false });
    expect(view.allergyChecks[0].status).toBe("unchecked");
  });

  it("reports an allergen as not seen only from a complete and confirmed list", async () => {
    const view = await fakeDatabase({ allergies: ["Eggs"] }).service.save(USER, input());
    expect(view.allergyChecks[0].status).toBe("not_seen");
  });

  it("updates the given food and refreshes the scan date", async () => {
    const db = fakeDatabase({
      foods: [ownFood({ isVerified: true })], labels: [ownLabel({ barcode: null })],
    });
    const view = await db.service.save(USER, input(), 12);

    expect(db.foods).toHaveLength(1);
    expect(db.foods[0]).toMatchObject({ foodName: "Cơm nắm cá hồi (鮭おにぎり)", isVerified: false });
    expect(db.foods[0].updatedAt).toBeInstanceOf(Date);
    expect(db.labels).toHaveLength(1);
    expect(db.labels[0].scannedAt.getTime()).toBeGreaterThan(Date.parse("2026-01-01T00:00:00Z"));
    expect(view).toMatchObject({ foodId: 12, owned: true });
    expect(view.scannedAt).toBe(db.labels[0].scannedAt.toISOString());
  });

  it.each([
    ["someone else's", ownFood({ userId: 8 })],
    ["deleted", ownFood({ delFlag: true })],
    ["missing", ownFood({ id: "13" })],
  ])("does not update a %s food, even with a matching barcode elsewhere", async (_case, food) => {
    const db = fakeDatabase({ foods: [food, ownFood({ id: "20" })], labels: [ownLabel({ foodId: "20" })] });

    const error = await db.service.save(USER, input({ barcode: BARCODE }), 12).catch((e) => e);
    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.notFound" });
    expectNothingWritten(db);
  });

  it("updates the caller's food with the same barcode instead of creating a second one", async () => {
    const db = fakeDatabase({ foods: [ownFood()], labels: [ownLabel()] });
    const view = await db.service.save(USER, input({ barcode: ` ${BARCODE} ` }));

    expect(db.foods).toHaveLength(1);
    expect(db.labels).toHaveLength(1);
    expect(view.foodId).toBe(12);
  });

  it.each([
    ["someone else's", ownFood({ userId: 8 })],
    ["deleted", ownFood({ delFlag: true })],
  ])("creates a new food when the barcode only matches a %s one", async (_case, food) => {
    const db = fakeDatabase({ foods: [food], labels: [ownLabel()] });
    const view = await db.service.save(USER, input({ barcode: BARCODE }));

    expect(view.foodId).toBe(100);
    expect(db.foods).toHaveLength(2);
    expect(db.foods[0].foodName).toBe("old");
  });

  it("looks up a barcode with the column names of the Food and FoodLabel tables", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ barcode: BARCODE }));

    const columns = (entity: Function) => getMetadataArgsStorage().columns
      .filter((column) => column.target === entity).map((column) => column.options.name);
    const lookup = db.queries.find((sql) => sql.includes('FROM "Food"'))!;
    const used = (alias: string) => [...lookup.matchAll(new RegExp(`\\b${alias}\\."(\\w+)"`, "g"))]
      .map((match) => match[1]);
    expect(columns(FoodNutritionEntity)).toEqual(expect.arrayContaining(used("f")));
    expect(columns(FoodLabelEntity)).toEqual(expect.arrayContaining(used("fl")));
    expect(used("f")).toEqual(expect.arrayContaining(["Id", "UserId", "DelFlag"]));
  });

  it.each([null, "", "   "])("saves a blank barcode (%j) as null without matching on it", async (barcode) => {
    const db = fakeDatabase({ foods: [ownFood()], labels: [ownLabel({ barcode: null })] });
    const view = await db.service.save(USER, input({ barcode }));

    expect(view.barcode).toBeNull();
    expect(db.foods).toHaveLength(2);
    expect(db.manager.query).not.toHaveBeenCalled();
  });

  it.each([
    ["a wrong check digit", { barcode: "4901930017311" }, "foodLabels.errors.invalidBarcode"],
    ["no calories", { nutrients: { ...input().nutrients, calories: null } }, "foodLabels.errors.caloriesRequired"],
    ["no name", { nameJa: " ", nameVi: "", nameEn: "" }, "foodLabels.errors.nameRequired"],
  ])("rejects %s before writing anything", async (_case, over, errorKey) => {
    const db = fakeDatabase();

    const error = await db.service.save(USER, input(over)).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({ errorKey });
    expectNothingWritten(db);
  });

  it("clears every nutrient the label does not give when updating a food", async () => {
    const unstated = [
      "cholesterol", "potassium", "calcium", "iron", "magnesium", "phosphorus", "zinc", "vitaminA", "vitaminC",
      "vitaminD", "vitaminE", "vitaminK", "vitaminB6", "vitaminB12", "folateDfe", "fdcId",
    ];
    const old = Object.fromEntries(unstated.map((key) => [key, 400]));
    const db = fakeDatabase({ foods: [ownFood({ ...old, servingSize: 100, servingUnit: "g" })] });
    await db.service.save(USER, input(), 12);

    expect(db.foods[0]).toMatchObject({
      ...Object.fromEntries(unstated.map((key) => [key, null])), servingSize: 1, servingUnit: "package",
    });
  });

  it("creates a new food for a store's own barcode instead of overwriting one", async () => {
    const db = fakeDatabase();
    const first = await db.service.save(USER, input({ barcode: "2006282196057" }));
    const second = await db.service.save(USER, input({ barcode: "2006282196057", nameVi: "Bánh mì" }));

    expect(db.foods).toHaveLength(2);
    expect(second.foodId).not.toBe(first.foodId);
    expect(db.foods[0].foodName).toBe("Cơm nắm cá hồi (鮭おにぎり)");
    expect(db.labels.map((label) => label.barcode)).toEqual(["2006282196057", "2006282196057"]);
  });

  it("locks a barcode before looking for the food that has it", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ barcode: ` ${BARCODE} ` }));

    expect(db.manager.query.mock.calls[0]).toEqual([
      "SELECT pg_advisory_xact_lock(hashtext($1))", [`food-label:${USER}:${BARCODE}`],
    ]);
    expect(db.queries[1]).toContain('FROM "Food"');
  });

  it.each([
    ["no barcode", null, undefined],
    ["a store's own barcode", "2006282196057", undefined],
    ["a given food", BARCODE, 12],
  ])("takes no lock for %s", async (_case, barcode, foodId) => {
    const db = fakeDatabase({ foods: [ownFood()] });
    await db.service.save(USER, input({ barcode }), foodId);
    expect(db.queries).toEqual([]);
  });

  it("loads only the allergies of the user", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input());
    expect(db.manager.findOne).toHaveBeenCalledWith(
      AppUserEntity, { where: { id: USER }, select: { id: true, allergies: true } },
    );
  });

  it("accepts 0 kcal", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ nutrients: { ...input().nutrients, calories: 0 } }));
    expect(db.foods[0].calories).toBe(0);
  });
});

const RICE: SavedKind = { role: "starch", style: "rice", hasVegetables: false, by: "ai" };
const SALMON: SavedKind = { role: "protein", style: "other", hasVegetables: false, by: "person" };
const REFUSED: SavedKind = { role: "none", style: "other", hasVegetables: false, by: "person" };

describe("FoodLabelsService.save and the kind", () => {
  const stored = (over: Label = {}) =>
    fakeDatabase({ foods: [ownFood()], labels: [ownLabel({ kind: SALMON, ...over })] });

  it("stores the kind of a new food and who chose it", async () => {
    const db = fakeDatabase();
    const view = await db.service.save(USER, input({ kind: RICE }));
    expect(db.labels[0].kind).toEqual(RICE);
    expect(view.kind).toEqual(RICE);
  });

  it("has no kind for a new food of an older app", async () => {
    const db = fakeDatabase();
    const view = await db.service.save(USER, input());
    expect(db.labels[0].kind).toBeNull();
    expect(view.kind).toBeNull();
  });

  it.each([["by its id", 12], ["by its barcode", undefined]])(
    "keeps the stored kind when an older app saves the label again %s", async (_case, foodId) => {
      const db = stored();
      const view = await db.service.save(USER, input({ barcode: BARCODE, brand: "ローソン" }), foodId);
      expect(db.labels).toHaveLength(1);
      expect(db.labels[0]).toMatchObject({ kind: SALMON, label: { brand: "ローソン" } });
      expect(view.kind).toEqual(SALMON);
    });

  it("replaces the stored kind with the one that is sent", async () => {
    const db = stored();
    const view = await db.service.save(USER, input({ kind: RICE }), 12);
    expect(db.labels[0].kind).toEqual(RICE);
    expect(view.kind).toEqual(RICE);
  });

  it("empties the kind when the person skips it", async () => {
    const db = stored();
    const view = await db.service.save(USER, input({ kind: null }), 12);
    expect(db.labels[0].kind).toBeNull();
    expect(view.kind).toBeNull();
  });

  it("stores the kind in its usual form, and none when an answer is missing", async () => {
    const db = stored();
    await db.service.save(USER, input({ kind: { role: "vegetable", style: "rice", hasVegetables: false, by: "person" } }), 12);
    expect(db.labels[0].kind).toEqual({ role: "vegetable", style: "other", hasVegetables: true, by: "person" });
    await db.service.save(USER, input({ kind: { role: "soup", by: "person" } as SavedKind }), 12);
    expect(db.labels[0].kind).toBeNull();
  });

  it.each([
    REFUSED, { role: "none", style: "rice", hasVegetables: true, by: "ai" } as const,
    { role: "none", by: "person" } as SavedKind,
  ])("stores the refusal %j in its one form", async (kind) => {
    const db = stored();
    const view = await db.service.save(USER, input({ kind }), 12);
    expect(db.labels[0].kind).toEqual(REFUSED);
    expect(view.kind).toEqual(REFUSED);
  });

  it("keeps a refusal when an older app saves the label again", async () => {
    const db = stored({ kind: REFUSED });
    const view = await db.service.save(USER, input(), 12);
    expect(db.labels[0].kind).toEqual(REFUSED);
    expect(view.kind).toEqual(REFUSED);
  });

  // The app could not look the barcode up, so the person was never shown what they had chosen.
  describe("when a new scan matches the caller's food by its barcode", () => {
    const scan = (kind: SaveLabelInput["kind"]) => input({ barcode: BARCODE, kind, brand: "ローソン" });
    const GUESS: SavedKind = { role: "soup", style: "other", hasVegetables: true, by: "ai" };

    it.each([
      ["a guess", SALMON, GUESS], ["no answer", SALMON, null], ["a guess", REFUSED, GUESS], ["no answer", REFUSED, null],
      ["an unfinished guess", SALMON, { role: "soup", by: "ai" } as SavedKind],
    ])("does not let %s replace the person's %j", async (_case, chosen, sent) => {
      const db = stored({ kind: chosen });
      const view = await db.service.create(USER, scan(sent));
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(db.labels).toEqual([expect.objectContaining({ kind: chosen })]);
      expect(db.labels[0].label.brand).toBe("ローソン");
      expect(view).toMatchObject({ foodId: 12, kind: chosen, brand: "ローソン" });
    });

    it.each([
      ["a choice", SALMON, { ...GUESS, by: "person" }], ["a refusal", SALMON, REFUSED],
      ["a refusal marked as a guess", SALMON, { ...REFUSED, by: "ai" }], ["a choice", REFUSED, SALMON],
    ] as [string, SavedKind, NonNullable<SaveLabelInput["kind"]>][])("lets %s of the person replace %j", async (_case, chosen, sent) => {
      const db = stored({ kind: chosen });
      const view = await db.service.create(USER, scan(sent));
      expect(db.labels[0].kind).toEqual({ ...sent, by: "person" });
      expect(view.kind).toEqual({ ...sent, by: "person" });
    });

    it.each([[null, GUESS], [RICE, GUESS], [RICE, null]])("replaces %j with %j", async (old, sent) => {
      const db = stored({ kind: old });
      const view = await db.service.create(USER, scan(sent));
      expect(db.labels[0].kind).toEqual(sent);
      expect(view.kind).toEqual(sent);
    });

    it("empties the kind when the person did not finish it", async () => {
      const db = stored();
      const view = await db.service.create(USER, scan({ role: "soup", by: "person" } as SavedKind));
      expect(db.labels[0].kind).toBeNull();
      expect(view.kind).toBeNull();
    });

    it("holds the stored kind until the save is done, so that a choice made meanwhile is not lost", async () => {
      const db = stored();
      await db.service.create(USER, scan(GUESS));
      const { calls, invocationCallOrder } = db.manager.findOne.mock;
      const locked = calls.findIndex(([entity, options]) => entity === FoodLabelEntity && "lock" in options);
      expect(calls[locked]?.[1]).toMatchObject({ where: { foodId: 12 }, lock: { mode: "pessimistic_write" } });
      // A lock taken after the write would hold nothing.
      expect(invocationCallOrder[locked]).toBeLessThan(db.manager.upsert.mock.invocationCallOrder[0]);
    });
  });

  it.each([RICE, null])("lets a change of a given food replace the person's choice with %j", async (kind) => {
    const db = stored();
    const view = await db.service.save(USER, input({ barcode: BARCODE, kind }), 12);
    expect(db.labels[0].kind).toEqual(kind);
    expect(view.kind).toEqual(kind);
  });

  it("empties a refusal for null", async () => {
    const db = stored({ kind: REFUSED });
    await db.service.save(USER, input({ kind: null }), 12);
    expect(db.labels[0].kind).toBeNull();
  });

  it("never stores the kind inside the label", async () => {
    const db = fakeDatabase();
    await db.service.save(USER, input({ kind: RICE }));
    expect(db.labels[0].label).not.toHaveProperty("kind");
  });

  /** The statement that TypeORM sends to Postgres for what the service upserts. */
  async function upsertSql(over: Partial<SaveLabelInput>) {
    const source = new DataSource({ type: "postgres", entities: [FoodLabelEntity] });
    await (source as any).buildMetadatas();
    const runner = source.createQueryRunner();
    const query = jest.spyOn(runner, "query").mockResolvedValue({ raw: [], records: [], affected: 1 });
    jest.spyOn(source, "createQueryRunner").mockReturnValue(runner);
    const db = stored();
    db.manager.upsert.mockImplementation(async (...args) => { await (source.manager.upsert as any)(...args); });
    await db.service.save(USER, input(over), 12);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, parameters] = query.mock.calls[0];
    return { sql, parameters: parameters as unknown[], change: sql.slice(sql.indexOf("DO UPDATE SET")) };
  }

  it("leaves the kind out of the update that Postgres gets from an older app", async () => {
    const { sql, parameters, change } = await upsertSql({});
    expect(change).toContain('"Label" = EXCLUDED."Label"');
    expect(change).not.toContain('"Kind"');
    // A new row gets the default of the column: null.
    expect(sql).toContain('("FoodId", "Barcode", "Source", "Label", "Kind", "ScannedAt") VALUES ($1, $2, $3, $4, DEFAULT, $5)');
    expect(parameters).toHaveLength(5);
  });

  it.each([[RICE, JSON.stringify(RICE)], [null, null]])("updates the kind in Postgres with %j", async (kind, parameter) => {
    const { parameters, change } = await upsertSql({ kind });
    expect(change).toContain('"Kind" = EXCLUDED."Kind"');
    expect(parameters[4]).toBe(parameter);
  });
});

describe("FoodLabelsService.findOwn and setKind", () => {
  const { barcode: _barcode, source: _source, ...label } = input({ ingredientsJa: "小麦粉、卵" });
  const SOUP: ChosenKind = { role: "soup", style: "other", hasVegetables: true };
  const setup = ({ food = {}, labels = [ownLabel({ source: "ai", label, kind: RICE })] }: { food?: Food; labels?: Label[] } = {}) =>
    fakeDatabase({ foods: [ownFood(food)], labels, allergies: ["Eggs"] });

  it("gives the caller's own label with its kind", async () => {
    await expect(setup().service.findOwn(USER, 12)).resolves.toMatchObject({
      foodId: 12, owned: true, barcode: BARCODE, source: "ai", kind: RICE, nameVi: "Cơm nắm cá hồi",
      scannedAt: "2026-01-01T00:00:00.000Z", portion: { servingUnit: "package" }, allergyChecks: [{ label: "Eggs" }],
    });
  });

  it("changes the kind only", async () => {
    const db = setup();
    const before = structuredClone({ foods: db.foods, label: db.labels[0] });
    const view = await db.service.setKind(USER, 12, SOUP);

    const kind = { ...SOUP, by: "person" };
    expect(view).toMatchObject({ foodId: 12, owned: true, kind, scannedAt: "2026-01-01T00:00:00.000Z" });
    expect(db.labels).toEqual([{ ...before.label, kind }]);
    expect(db.foods).toEqual(before.foods);
    expect(db.manager.update.mock.calls).toEqual([[FoodLabelEntity, { foodId: 12 }, { kind }]]);
    expectNothingWritten(db);
  });

  it("remembers that the person does not want the food suggested", async () => {
    for (const kind of [{ role: "none", style: "rice", hasVegetables: true }, { role: "none" }] as ChosenKind[]) {
      const db = setup();
      await expect(db.service.setKind(USER, 12, kind)).resolves.toMatchObject({ kind: REFUSED });
      expect(db.labels[0].kind).toEqual(REFUSED);
      await expect(db.service.findOwn(USER, 12)).resolves.toMatchObject({ kind: REFUSED });
    }
  });

  it("empties the kind for null and for an unfinished one", async () => {
    for (const kind of [null, { role: "soup" } as ChosenKind]) {
      const db = setup();
      await expect(db.service.setKind(USER, 12, kind)).resolves.toMatchObject({ kind: null });
      expect(db.labels[0].kind).toBeNull();
    }
  });

  it.each([
    ["of someone else", { food: { userId: 8 } }],
    ["deleted", { food: { delFlag: true } }],
    ["without a label", { labels: [] }],
  ])("does not find a food %s", async (_case, state) => {
    const db = setup(state);
    const before = structuredClone(db.labels);
    for (const call of [() => db.service.findOwn(USER, 12), () => db.service.setKind(USER, 12, SOUP)]) {
      const error = await call().then(() => null, (e: unknown) => e as NotFoundException);
      expect(error).toBeInstanceOf(NotFoundException);
      expect(error!.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.notFound" });
    }
    expect(db.labels).toEqual(before);
  });
});

describe("the food made from a label", () => {
  it("has the numbers of the label and not its name", () => {
    const values = foodValuesOf(input());
    expect(values).toMatchObject({
      category: "セブン", calories: 180, protein: 5, fat: 2, carbs: 35, fiber: 1, sugars: 3, saturatedFat: 0.5,
      servingSize: 1, servingUnit: "package", servingsPerContainer: 1, isVerified: false, zinc: null,
    });
    expect(values.sodium).toBeCloseTo(433.07, 2);
    expect(values).not.toHaveProperty("foodName");
  });

  it("is named in Vietnamese with the Japanese name in brackets", () => {
    expect(parseFoodName({ nameVi: "Cơm nắm", nameJa: "おにぎり", nameEn: "" })).toBe("Cơm nắm (おにぎり)");
  });
});

describe("FoodLabelsService.create with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";

  function setup() {
    const foods: Food[] = [];
    const labels: Label[] = [];
    const user = { id: String(USER), allergies: ["fish"] };
    const find = async (entity: unknown, { where }: any) =>
      (entity === AppUserEntity ? user : labels.find(({ foodId }) => foodId === where.foodId) ?? null);
    const db = requestDb({
      extra: {
        findOne: find,
        save: async (_entity: unknown, food: Food) => { food.id = String(100 + foods.length); foods.push(food); return food; },
        upsert: async (_entity: unknown, row: Label) => { labels.push(merged(undefined, row)); },
      },
    });
    const service = new FoodLabelsService({ manager: { ...db.manager, findOne: find } } as unknown as DataSource);
    return { service, foods, labels, user, claims: db.claims };
  }

  // Without a barcode nothing else tells that it is the same food.
  it("makes one food and answers the repeat with the same view", async () => {
    const { service, foods, labels } = setup();
    const body = { ...input(), requestId };
    const answers = [
      ...await Promise.all([service.create(USER, body), service.create(USER, body)]), await service.create(USER, body),
    ];
    expect(answers[0]).toMatchObject({ foodId: 100, owned: true, nameVi: "Cơm nắm cá hồi", source: "ai", barcode: null });
    expect(answers.slice(1)).toEqual([answers[0], answers[0]]);
    expect(foods).toHaveLength(1);
    expect(labels[0].label).not.toHaveProperty("requestId");
  });

  it("keeps only the food id with the request, and checks the allergies of now on a repeat", async () => {
    const { service, claims, user } = setup();
    const first = await service.create(USER, { ...input(), requestId });
    expect([...claims.values()].map(({ answer }) => answer)).toEqual([{ foodId: 100 }]);
    user.allergies = [];
    const second = await service.create(USER, { ...input(), requestId });
    expect(first.allergyChecks).not.toEqual([]);
    expect(second.allergyChecks).toEqual([]);
  });

  it("answers the repeat also when the food was deleted since, without bringing it back", async () => {
    const { service, foods } = setup();
    await service.create(USER, { ...input(), requestId });
    foods[0].delFlag = true;
    await expect(service.create(USER, { ...input(), requestId })).resolves.toMatchObject({ foodId: 100 });
    expect(foods).toEqual([expect.objectContaining({ delFlag: true })]);
  });

  it("refuses a used id for another label", async () => {
    const { service, foods } = setup();
    await service.create(USER, { ...input(), requestId });
    await expect(service.create(USER, { ...input({ brand: "ローソン" }), requestId })).rejects.toMatchObject({ status: 409 });
    expect(foods).toHaveLength(1);
  });
});

describe("FoodLabelsService.findByBarcode", () => {
  const IN_STORE = "2006282196057";
  const { barcode: _barcode, source: _source, ...label } = input({ ingredientsJa: "小麦粉、卵" });

  function setup(match?: { id: string; owned: boolean }, kind: SavedKind | null = null) {
    const query = jest.fn(async (_sql: string, _params: unknown[]) => (match ? [match] : []));
    const findOne = jest.fn(async (entity: unknown, _options: object): Promise<object> => (entity === AppUserEntity
      ? { id: String(USER), allergies: ["Eggs"] }
      : { foodId: "12", barcode: BARCODE, source: "ai", label, scannedAt: new Date("2026-01-01T00:00:00Z"), kind }));
    return { service: new FoodLabelsService({ query, manager: { findOne } } as unknown as DataSource), query, findOne };
  }

  it("gives the caller's own label", async () => {
    const { service, findOne } = setup({ id: "12", owned: true });
    await expect(service.findByBarcode(USER, ` ${BARCODE} `)).resolves.toMatchObject({
      foodId: 12, owned: true, barcode: BARCODE, scannedAt: "2026-01-01T00:00:00.000Z", portion: { servingUnit: "package" },
    });
    expect(findOne).toHaveBeenCalledWith(FoodLabelEntity, { where: { foodId: 12 } });
  });

  it("says when another person scanned it, not who, and checks the allergies of the caller", async () => {
    const { service, findOne } = setup({ id: "12", owned: false });
    const view = await service.findByBarcode(USER, BARCODE);
    expect(view.owned).toBe(false);
    expect(view.allergyChecks).toMatchObject([{ label: "Eggs" }]);
    expect(view).not.toHaveProperty("userId");
    expect(findOne).toHaveBeenCalledWith(AppUserEntity, expect.objectContaining({ where: { id: USER } }));
  });

  it("shows the guess of someone else's scan as a guess", async () => {
    const others = await setup({ id: "12", owned: false }, SALMON).service.findByBarcode(USER, BARCODE);
    expect(others.kind).toEqual({ ...SALMON, by: "ai" });
    const own = await setup({ id: "12", owned: true }, SALMON).service.findByBarcode(USER, BARCODE);
    expect(own.kind).toEqual(SALMON);
    const none = await setup({ id: "12", owned: false }).service.findByBarcode(USER, BARCODE);
    expect(none.kind).toBeNull();
  });

  it("keeps the refusal of someone else to themselves", async () => {
    const others = await setup({ id: "12", owned: false }, REFUSED).service.findByBarcode(USER, BARCODE);
    expect(others.kind).toBeNull();
    const own = await setup({ id: "12", owned: true }, REFUSED).service.findByBarcode(USER, BARCODE);
    expect(own.kind).toEqual(REFUSED);
  });

  it("prefers the caller's food, then the newest scan of others that the AI read", async () => {
    const { service, query } = setup({ id: "12", owned: true });
    await service.findByBarcode(USER, BARCODE);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual([USER, BARCODE, true]);
    expect(sql).toContain('f."DelFlag" = false');
    expect(sql).toContain(`(f."UserId" = $1 OR ($3 AND fl."Source" = 'ai'))`);
    expect(sql).toContain('ORDER BY "owned" DESC, fl."ScannedAt" DESC');
  });

  it("looks for a store's own barcode among the caller's foods only", async () => {
    const { service, query } = setup();
    await expect(service.findByBarcode(USER, IN_STORE)).rejects.toBeInstanceOf(NotFoundException);
    expect(query.mock.calls[0][1]).toEqual([USER, IN_STORE, false]);
  });

  it.each(["", "123", "4901930017311"])("refuses %j without looking", async (code) => {
    const { service, query } = setup();
    await expect(service.findByBarcode(USER, code)).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("FoodLabelsService.claimRead", () => {
  const claim = (rows: unknown[]) => {
    const query = jest.fn(async (_sql: string, _parameters: unknown[]) => rows);
    const service = new FoodLabelsService({ query } as unknown as DataSource);
    return { query, result: service.claimRead(USER, "2026-12-27") };
  };

  it("counts a read for the user and day in one statement", async () => {
    const { query, result } = claim([{ Count: 1 }]);
    await expect(result).resolves.toBeUndefined();

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, parameters] = query.mock.calls[0];
    expect(parameters).toEqual([USER, "2026-12-27"]);
    expect(sql).toContain(`ON CONFLICT ("UserId", "DateKey") DO UPDATE SET "Count" = "FoodLabelRead"."Count" + 1`);
    expect(sql).toContain(`WHERE "FoodLabelRead"."Count" < 30`);
    expect(sql).toContain("RETURNING");
  });

  it("refuses with 429 once the daily limit is reached", async () => {
    const error = await claim([]).result.then(() => null, (e: unknown) => e as HttpException);
    expect(error).toBeInstanceOf(HttpException);
    expect(error!.getStatus()).toBe(429);
    expect(error!.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.dailyLimit" });
  });
});
