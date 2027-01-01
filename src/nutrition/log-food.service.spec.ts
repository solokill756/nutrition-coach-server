import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { LogFoodService } from "./log-food.service";

function createQb(getOneValue: unknown = null, getManyAndCountValue: [unknown[], number] = [[], 0]) {
  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    addOrderBy: jest.fn(() => qb),
    skip: jest.fn(() => qb),
    take: jest.fn(() => qb),
    leftJoin: jest.fn(() => qb),
    getOne: jest.fn().mockResolvedValue(getOneValue),
    getManyAndCount: jest.fn().mockResolvedValue(getManyAndCountValue),
  };
  return qb;
}

function createService() {
  const qb = createQb();
  const logRepo: any = {
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ id: x.id ?? 100, ...x })),
    createQueryBuilder: jest.fn(() => qb),
    findOne: jest.fn(),
  };
  const account = { active: true };
  /** How many foods the saved meal has, and how many of them have the figure. */
  const mealKnown = { foods: 2, sugarsG: 2, saturatedFatG: 2 };
  /** The numbers on the scanned label of the food. */
  const scanned: { nutrients?: object } = {};
  const manager = {
    query: async (sql: string) => {
      if (/FROM "MealFood"/.test(sql)) return [mealKnown];
      if (/FROM "FoodLabel"/.test(sql)) return scanned.nutrients ? [scanned] : [];
      if (!/FROM "AppUser".*FOR SHARE/s.test(sql)) throw new Error(`unexpected statement: ${sql}`);
      return account.active ? [{ Id: "1" }] : [];
    },
    findOne: (_entity: unknown, options: unknown) => logRepo.findOne(options),
    save: (row: unknown) => logRepo.save(row),
  };
  logRepo.manager = { query: manager.query, transaction: async (work: (m: unknown) => unknown) => work(manager) };
  const foodRepo: any = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
  };
  const mealRepo: any = {
    createQueryBuilder: jest.fn(() => createQb(null)),
  };

  const service = new LogFoodService(logRepo, foodRepo, mealRepo);
  return { service, logRepo, foodRepo, mealRepo, qb, account, mealKnown, scanned };
}

describe("LogFoodService", () => {
  it("creates quick-add log", async () => {
    const { service } = createService();
    const result = await service.create(1, {
      type: "quick_add",
      meal: "lunch",
      calories: 200,
      proteinG: 12,
      totalCarbohydratesG: 20,
      totalFatG: 8,
    });
    expect(result.id).toBe(100);
  });

  it("throws when regular log has no foodId and no mealId", async () => {
    const { service } = createService();
    await expect(service.create(1, { type: "regular", meal: "dinner" })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("throws when regular log food not found", async () => {
    const { service, foodRepo } = createService();
    foodRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.create(1, { type: "regular", foodId: 99 })).rejects.toBeInstanceOf(NotFoundException);
  });

  it("creates regular log from food snapshot", async () => {
    const { service, foodRepo } = createService();
    foodRepo.findOne.mockResolvedValueOnce({
      id: 10,
      foodName: "Chicken breast",
      calories: 100,
      protein: 20,
      carbs: 0,
      fat: 2,
      sodium: 50,
      fiber: 0,
      sugars: 0,
      saturatedFat: 0.5,
      cholesterol: 60,
      potassium: 200,
      servingSize: 100,
      servingUnit: "g",
    });
    const result = await service.create(1, {
      type: "regular",
      foodId: 10,
      numberOfServings: 2,
      servingSize: 100,
      meal: "breakfast",
    });
    expect(result.id).toBe(100);
  });

  it("creates regular log from meal snapshot when mealId is provided", async () => {
    const { service, mealRepo } = createService();
    mealRepo.createQueryBuilder.mockReturnValueOnce(createQb({ id: 5, name: "Meal A" }));
    const result = await service.create(1, {
      type: "regular",
      mealId: 5,
      meal: "snack",
      calories: 300,
    });
    expect(result.id).toBe(100);
  });

  it("stores half a saved meal as half, so that editing it to one doubles it", async () => {
    const { service, mealRepo, logRepo } = createService();
    mealRepo.createQueryBuilder.mockReturnValueOnce(createQb({ id: 5, name: "Meal A" }));
    await service.create(1, {
      type: "regular", mealId: 5, meal: "lunch", loggedOn: "2026-12-27", numberOfServings: 0.5, calories: 150,
    });
    const stored = { id: 100, ...logRepo.save.mock.calls[0][0] };
    logRepo.findOne.mockResolvedValue(stored);

    await expect(service.update(1, 100, { numberOfServings: 1 })).resolves.toMatchObject({
      numberOfServings: 1, calories: 300,
    });
  });

  describe("sugars and saturated fat nobody measured", () => {
    const FOOD = { id: 10, foodName: "Hàu", calories: 58, servingSize: 100, sugars: null, saturatedFat: 0.4 };
    const log = async (body: object, { food = FOOD as object, known = {} } = {}) => {
      const { service, logRepo, foodRepo, mealRepo, mealKnown } = createService();
      foodRepo.findOne.mockResolvedValue(food);
      mealRepo.createQueryBuilder.mockReturnValue(createQb({ id: 5, name: "Meal A" }));
      Object.assign(mealKnown, known);
      await service.create(1, { meal: "lunch", loggedOn: "2026-12-28", ...body });
      const { sugarsG, saturatedFatG, incompleteNutrients } = logRepo.save.mock.calls[0][0];
      return { sugarsG, saturatedFatG, ...(incompleteNutrients && { incompleteNutrients }) };
    };

    it("stay unknown for a food", async () => {
      await expect(log({ foodId: 10, servingSize: 200 })).resolves.toEqual({ sugarsG: null, saturatedFatG: "0.8" });
    });

    it("are 0 when the food has 0", async () => {
      await expect(log({ foodId: 10 }, { food: { ...FOOD, sugars: 0, saturatedFat: 0 } }))
        .resolves.toEqual({ sugarsG: "0", saturatedFatG: "0" });
    });

    it("stay unknown for a quick entry that does not give them", async () => {
      await expect(log({ type: "quickAdd", calories: 100 })).resolves.toEqual({ sugarsG: null, saturatedFatG: null });
      await expect(log({ type: "quickAdd", calories: 100, sugarsG: 0, saturatedFatG: 2 }))
        .resolves.toEqual({ sugarsG: "0", saturatedFatG: "2" });
    });

    it("are the known part, marked, for a saved meal with one such food, which the app adds as 0", async () => {
      await expect(log({ mealId: 5, sugarsG: 12, saturatedFatG: 3 }, { known: { sugarsG: 1 } }))
        .resolves.toEqual({ sugarsG: "12", saturatedFatG: "3", incompleteNutrients: ["sugarsG"] });
      await expect(log({ mealId: 5, sugarsG: 12, saturatedFatG: 3 }, { known: { sugarsG: 1, saturatedFatG: 1 } }))
        .resolves.toEqual({ sugarsG: "12", saturatedFatG: "3", incompleteNutrients: ["sugarsG", "saturatedFatG"] });
      // Not told at all, so there is no known part to mark.
      await expect(log({ mealId: 5, saturatedFatG: 3 }, { known: { sugarsG: 1 } })).resolves.toEqual({ sugarsG: null, saturatedFatG: "3" });
    });

    it("stay unknown for a saved meal in which no food has them", async () => {
      await expect(log({ mealId: 5, sugarsG: 0, saturatedFatG: 3 }, { known: { sugarsG: 0 } }))
        .resolves.toEqual({ sugarsG: null, saturatedFatG: "3" });
    });

    it("are as told for a saved meal that has no foods or knows them all", async () => {
      await expect(log({ mealId: 5, sugarsG: 12, saturatedFatG: 3 }, { known: { foods: 0, sugarsG: 0, saturatedFatG: 0 } }))
        .resolves.toEqual({ sugarsG: "12", saturatedFatG: "3" });
      await expect(log({ mealId: 5, sugarsG: 12 })).resolves.toEqual({ sugarsG: "12", saturatedFatG: null });
    });

    it("are not told as 0", () => {
      const { service } = createService();
      const row = { id: 1, type: 1, meal: 1, loggedAt: new Date(), calories: "58", sugarsG: null, saturatedFatG: "0.00" };
      expect(service.toApiItem(row as never)).toMatchObject({ sugarsG: null, saturatedFatG: 0, incompleteNutrients: [] });
      expect(service.toApiItem({ ...row, sugarsG: "3", incompleteNutrients: ["sugarsG"] } as never))
        .toMatchObject({ sugarsG: 3, incompleteNutrients: ["sugarsG"] });
    });
  });

  it("marks what a scanned label does not tell, which the food has as 0", async () => {
    const { service, logRepo, foodRepo, scanned } = createService();
    foodRepo.findOne.mockResolvedValue({ id: 10, foodName: "鮭おにぎり", calories: 180, servingSize: 1, sodium: 0, protein: 5 });
    const log = async (nutrients?: object) => {
      scanned.nutrients = nutrients;
      await service.create(1, { meal: "lunch", loggedOn: "2026-12-28", foodId: 10 });
      return logRepo.save.mock.lastCall[0].incompleteNutrients;
    };
    const all = { calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 0, fiberG: 1, sugarsG: null, saturatedFatG: null };
    await expect(log({ ...all, saltG: null, fiberG: null })).resolves.toEqual(["sodiumMg", "dietaryFibersG"]);
    await expect(log(all)).resolves.toBeNull();
    await expect(log()).resolves.toBeNull();
  });

  it("counts zero servings of a saved meal as one", async () => {
    const { service, mealRepo, logRepo } = createService();
    mealRepo.createQueryBuilder.mockReturnValueOnce(createQb({ id: 5, name: "Meal A" }));
    await service.create(1, { mealId: 5, meal: "lunch", loggedOn: "2026-12-27", numberOfServings: 0 });
    expect(logRepo.save.mock.calls[0][0].numberOfServings).toBe("1");
  });

  it.each([
    ["a quick entry", { type: "quick_add", calories: 100 }],
    ["a saved meal", { mealId: 5 }],
    ["a food", { foodId: 10 }],
  ])("logs %s only while the account exists", async (_name, body) => {
    const { service, logRepo, foodRepo, mealRepo, account } = createService();
    mealRepo.createQueryBuilder.mockReturnValue(createQb({ id: 5, name: "Meal A" }));
    foodRepo.findOne.mockResolvedValue({ id: 10, foodName: "Rice", calories: 100, servingSize: 100 });
    account.active = false;
    await expect(service.create(1, { ...body, meal: "lunch", loggedOn: "2026-12-27" }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(logRepo.save).not.toHaveBeenCalled();
  });

  it("list returns mapped rows", async () => {
    const { service, qb, logRepo } = createService();
    const row = {
      id: 1,
      foodId: null,
      foodName: "Quick add",
      mealId: null,
      recipeId: null,
      type: 2,
      loggedAt: new Date("2026-05-31T10:00:00.000Z"),
      meal: 1,
      mealType: "breakfast",
      numberOfServings: "1",
      servingSize: "1",
      unit: "meal",
      calories: "120",
      totalCarbohydratesG: "10",
      proteinG: "5",
      totalFatG: "3",
      sodiumMg: "20",
      dietaryFibersG: "2",
      sugarsG: "1",
      saturatedFatG: "1",
      cholesterolMg: "0",
      potassiumMg: "100",
    };
    qb.getManyAndCount.mockResolvedValueOnce([[row], 1]);
    logRepo.createQueryBuilder.mockReturnValueOnce(qb);
    const out = await service.list(1, "2026-05-31", "2026-05-31");
    expect(out.total).toBe(1);
    expect((out.items[0] as any).foodName).toBe("Quick add");
  });

  it("softDelete marks row as deleted", async () => {
    const { service, logRepo } = createService();
    logRepo.findOne.mockResolvedValueOnce({ id: 77, delFlag: false });
    await service.softDelete(1, 77);
    expect(logRepo.save).toHaveBeenCalled();
  });

  it("softDelete throws when row missing", async () => {
    const { service, logRepo } = createService();
    logRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.softDelete(1, 88)).rejects.toBeInstanceOf(NotFoundException);
  });

  // Task 2 regression tests
  it("does not create a new regular log from a soft-deleted food", async () => {
    const { service, foodRepo } = createService();
    foodRepo.findOne.mockResolvedValueOnce(null);

    await expect(
      service.create(2, {
        type: "regular",
        foodId: 99,
        meal: "lunch",
        numberOfServings: 1,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(foodRepo.findOne).toHaveBeenCalledWith({ where: { id: 99, delFlag: false } });
  });

  it("mapRowsToApiItems preserves snapshot fields when linked food is deleted or missing", async () => {
    const { service, foodRepo } = createService();
    foodRepo.find.mockResolvedValueOnce([]);
    const row = {
      id: 21,
      userId: 2,
      foodId: 99,
      foodName: "Deleted custom rice",
      mealId: null,
      recipeId: null,
      type: 1,
      loggedAt: new Date("2026-06-07T07:00:00.000Z"),
      meal: 1,
      mealType: "breakfast",
      numberOfServings: "1",
      servingSize: "100",
      unit: "g",
      calories: "180",
      totalCarbohydratesG: "39",
      proteinG: "4",
      totalFatG: "1",
      sodiumMg: "5",
      dietaryFibersG: "2",
      sugarsG: "1",
      saturatedFatG: "0",
      cholesterolMg: "0",
      potassiumMg: "55",
    } as any;

    const items = await service.mapRowsToApiItems([row]);

    expect(foodRepo.find).toHaveBeenCalledWith({ where: { id: expect.any(Object), delFlag: false } });
    expect(items[0]).toMatchObject({
      foodId: 99,
      foodName: "Deleted custom rice",
      calories: 180,
      totalCarbohydratesG: 39,
      proteinG: 4,
      totalFatG: 1,
      food: null,
    });
  });

  it("mapRowsToApiItems includes core macros in nested food", async () => {
    const { service, foodRepo } = createService();
    foodRepo.find.mockResolvedValueOnce([
      { id: 99, foodName: "Rice", category: null, servingUnit: "g", servingSize: 100, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, sodium: 1, isVerified: true },
    ]);
    const row = {
      id: 22, userId: 2, foodId: 99, foodName: "Rice", mealId: null, recipeId: null, type: 1,
      loggedAt: new Date("2026-06-07T07:00:00.000Z"), meal: 1, mealType: "breakfast",
      numberOfServings: "1", servingSize: "100", unit: "g", calories: "130",
    } as any;

    const items = await service.mapRowsToApiItems([row]);

    expect(items[0].food).toMatchObject({
      calories: 130,
      proteinG: 2.7,
      totalCarbohydratesG: 28,
      totalFatG: 0.3,
      dietaryFibersG: 0.4,
      sodiumMg: 1,
    });
  });

  it("tells the source of a food, so that a measured 0 can be told from a missing figure", () => {
    const { service } = createService();
    const entry: any = { id: 1, foodId: 7, foodName: "Cơm trắng", loggedAt: new Date("2026-06-07T12:00:00.000Z"), sodiumMg: "0" };
    const food: any = { id: 7, foodName: "Cơm trắng", sourceCode: "MEXT:01088" };

    expect(service.toApiItem(entry, food)).toMatchObject({ food: { source: "MEXT:01088" } });
    expect(service.toApiItem(entry, { ...food, sourceCode: null })).toMatchObject({ food: { source: null } });
  });

  // Task 3 regression tests
  it("list does not filter out logs linked to soft-deleted meal templates", async () => {
    const { service, qb, logRepo } = createService();
    const row = {
      id: 11,
      userId: 2,
      foodId: null,
      foodName: "Deleted meal snapshot",
      mealId: 44,
      recipeId: null,
      type: 1,
      loggedAt: new Date("2026-06-07T12:00:00.000Z"),
      meal: 2,
      mealType: "lunch",
      numberOfServings: "1",
      servingSize: "1",
      unit: "meal",
      calories: "450",
      totalCarbohydratesG: "55",
      proteinG: "22",
      totalFatG: "12",
      sodiumMg: "300",
      dietaryFibersG: "6",
      sugarsG: "4",
      saturatedFatG: "3",
      cholesterolMg: "20",
      potassiumMg: "350",
    };
    qb.getManyAndCount.mockResolvedValueOnce([[row], 1]);
    logRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const out = await service.list(2, "2026-06-07", "2026-06-07");

    expect(out.total).toBe(1);
    expect((out.items[0] as any).mealId).toBe(44);
    expect((out.items[0] as any).foodName).toBe("Deleted meal snapshot");
    expect((out.items[0] as any).calories).toBe(450);
    expect(qb.andWhere).not.toHaveBeenCalledWith(
      "(log.mealId IS NULL OR (meal.id IS NOT NULL AND meal.delFlag = false))",
    );
  });

  it("keeps another user's history when owner deleted the shared meal template", async () => {
    const { service, qb, logRepo } = createService();
    const row = {
      id: 12,
      userId: 2,
      foodId: null,
      foodName: "Owner shared meal snapshot",
      mealId: 77,
      recipeId: null,
      type: 1,
      loggedAt: new Date("2026-06-08T12:00:00.000Z"),
      meal: 2,
      mealType: "lunch",
      numberOfServings: "1",
      servingSize: "1",
      unit: "meal",
      calories: "520",
      totalCarbohydratesG: "60",
      proteinG: "28",
      totalFatG: "16",
      sodiumMg: "400",
      dietaryFibersG: "7",
      sugarsG: "5",
      saturatedFatG: "4",
      cholesterolMg: "30",
      potassiumMg: "420",
    };
    qb.getManyAndCount.mockResolvedValueOnce([[row], 1]);
    logRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const out = await service.list(2, "2026-06-08", "2026-06-08");

    expect(out.total).toBe(1);
    expect((out.items[0] as any).foodName).toBe("Owner shared meal snapshot");
    expect((out.items[0] as any).mealId).toBe(77);
    expect((out.items[0] as any).calories).toBe(520);
  });
});


const NUTRIENTS = [
  "calories", "totalFatG", "totalCarbohydratesG", "proteinG", "sodiumMg", "dietaryFibersG", "sugarsG",
  "saturatedFatG", "cholesterolMg", "potassiumMg", "calciumMg", "ironMg", "magnesiumMg", "phosphorusMg",
  "zincMg", "vitaminAUg", "vitaminCMg", "vitaminDUg", "vitaminEMg", "vitaminKUg", "vitaminB6Mg",
  "vitaminB12Ug", "folateDfeUg",
] as const;

/** One serving of 100 g; every nutrient is a different number so a skipped or swapped column shows. */
function logRow(over: Record<string, unknown> = {}): any {
  const nutrients = Object.fromEntries(NUTRIENTS.map((n, i) => [n, `${(i + 1) * 2}.00`]));
  return {
    id: "5", userId: "1", foodId: "10", foodName: "Rice", mealId: null, recipeId: null, type: 1,
    loggedAt: new Date("2026-12-20T12:00:00.000Z"), meal: 1, mealType: "breakfast",
    numberOfServings: "1.00", servingSize: "100.00", unit: "g", ...nutrients,
    calories: "200.00", sodiumMg: "500.00",
    createdAt: new Date("2026-12-20T03:04:05.000Z"), updatedAt: new Date("2026-12-20T03:04:05.000Z"),
    delFlag: false, ...over,
  };
}

/** The library entry of food 10 after someone changed all of it. An entry already in the diary must not follow. */
const CHANGED_FOOD = {
  id: "10", foodName: "Changed rice", servingUnit: "bowl", servingSize: 350,
  ...Object.fromEntries([
    "calories", "protein", "carbs", "fat", "fiber", "sodium", "sugars", "saturatedFat", "cholesterol", "potassium",
    "calcium", "iron", "magnesium", "phosphorus", "zinc", "vitaminA", "vitaminC", "vitaminD", "vitaminE", "vitaminK",
    "vitaminB6", "vitaminB12", "folateDfe",
  ].map((name) => [name, 9999])),
};

describe("LogFoodService.update", () => {
  function setup(row: any) {
    const ctx = createService();
    ctx.logRepo.findOne.mockImplementation(async ({ where }: any) =>
      row && where.id === Number(row.id) && where.userId === Number(row.userId) && where.delFlag === row.delFlag
        ? row
        : null,
    );
    return ctx;
  }

  it("scales every nutrient of the entry, whatever the food library says now", async () => {
    const before = logRow();
    const { service, logRepo, foodRepo } = setup(logRow({ incompleteNutrients: ["sugarsG"] }));
    foodRepo.find.mockResolvedValue([CHANGED_FOOD]);
    foodRepo.findOne.mockResolvedValue(CHANGED_FOOD);

    const item: any = await service.update(1, 5, { numberOfServings: 1.5 });

    expect(item).toMatchObject({
      id: 5, foodName: "Rice", unit: "g", numberOfServings: 1.5, servingSize: 100, calories: 300, sodiumMg: 750,
      food: { calories: 9999 },
    });
    const saved = logRepo.save.mock.calls[0][0];
    for (const n of NUTRIENTS) {
      expect([n, item[n], Number(saved[n])]).toEqual([n, Number(before[n]) * 1.5, Number(before[n]) * 1.5]);
    }
    expect(saved).toMatchObject({ foodName: "Rice", unit: "g", servingSize: "100.00", incompleteNutrients: ["sugarsG"] });
    expect(logRepo.save.mock.calls[0][0].createdAt).toEqual(before.createdAt);
    expect(logRepo.save.mock.calls[0][0].updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
  });

  it("keeps the nutrients when the serving size halves and the count doubles", async () => {
    const { service } = setup(logRow());
    const item = await service.update(1, 5, { servingSize: 50, numberOfServings: 2 });
    expect(item).toMatchObject({ servingSize: 50, numberOfServings: 2, calories: 200, sodiumMg: 500 });
  });

  it("leaves a missing nutrient missing and rounds to two decimals", async () => {
    const row = logRow({ calories: "100.00", ironMg: null, numberOfServings: "3.00" });
    const { service } = setup(row);
    await service.update(1, 5, { numberOfServings: 1 });
    expect(row.calories).toBe("33.33");
    expect(row.ironMg).toBeNull();
  });

  it("changes only the meal", async () => {
    const row = logRow();
    const { service } = setup(row);
    const item = await service.update(1, 5, { meal: "dinner" });
    expect(item).toMatchObject({ meal: "dinner", mealType: "dinner", calories: 200, numberOfServings: 1 });
    expect(row).toMatchObject({ meal: 3, mealType: "dinner", calories: "200.00", sodiumMg: "500.00" });
  });

  it("edits the servings of a quick-add entry but refuses a serving size for it", async () => {
    const quick = () => logRow({ foodId: null, type: 2, servingSize: null, unit: null });
    await expect(setup(quick()).service.update(1, 5, { numberOfServings: 2 })).resolves.toMatchObject({
      numberOfServings: 2, servingSize: null, calories: 400,
    });
    const { service, logRepo } = setup(quick());
    await expect(service.update(1, 5, { servingSize: 100 })).rejects.toBeInstanceOf(BadRequestException);
    expect(logRepo.save).not.toHaveBeenCalled();
  });

  it("edits the servings of a saved-meal entry", async () => {
    const { service } = setup(logRow({ foodId: null, mealId: "44", servingSize: "1.00", unit: "meal" }));
    await expect(service.update(1, 5, { numberOfServings: 0.5 })).resolves.toMatchObject({ mealId: 44, calories: 100 });
  });

  it.each(["0.00", "NaN"])("allows only a meal change when the stored amount is %s", async (stored) => {
    const { service, logRepo } = setup(logRow({ numberOfServings: stored }));
    await expect(service.update(1, 5, { numberOfServings: 2 })).rejects.toBeInstanceOf(BadRequestException);
    expect(logRepo.save).not.toHaveBeenCalled();
    await expect(service.update(1, 5, { meal: "snack" })).resolves.toMatchObject({ meal: "snack", calories: 200 });
  });

  it("refuses an amount whose nutrients no longer fit the column", async () => {
    const { service, logRepo } = setup(logRow({ numberOfServings: "0.01", calories: "5000000.00" }));
    await expect(service.update(1, 5, { numberOfServings: 1000 })).rejects.toBeInstanceOf(BadRequestException);
    expect(logRepo.save).not.toHaveBeenCalled();
  });

  it("refuses a body with nothing to change", async () => {
    const { service } = setup(logRow());
    await expect(service.update(1, 5, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    ["another user's entry", logRow({ userId: "2" })],
    ["a deleted entry", logRow({ delFlag: true })],
  ])("does not find %s", async (_name, row) => {
    const { service, logRepo } = setup(row);
    await expect(service.update(1, 5, { meal: "lunch" })).rejects.toBeInstanceOf(NotFoundException);
    expect(logRepo.save).not.toHaveBeenCalled();
  });
});

/** One stored entry with Postgres' row lock: a locked read waits for the lock's owner and then sees its changes. */
function lockedEntry() {
  const db = { row: logRow() as any };
  let free: Promise<void> = Promise.resolve();
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  const read = async ({ where }: any) => {
    await pause();
    const { row } = db;
    return row && where.id === Number(row.id) && where.userId === Number(row.userId) && where.delFlag === row.delFlag
      ? { ...row } : null;
  };
  // Like TypeORM, save() writes the whole row, also when it is no longer there.
  const save = async (row: any) => { await pause(); db.row = { ...row }; return row; };
  const transaction = async (work: (manager: unknown) => Promise<unknown>) => {
    let release = () => {};
    const lock = async () => {
      const before = free;
      free = new Promise((resolve) => (release = resolve));
      await before;
    };
    try {
      return await work({
        findOne: async (_entity: unknown, options: any) => {
          if (options.lock?.mode === "pessimistic_write") await lock();
          return read(options);
        },
        save,
        removeAll: async () => { await lock(); await pause(); await pause(); db.row = null; },
      });
    } finally {
      release();
    }
  };
  const logRepo = { findOne: read, save, manager: { transaction } };
  const service = new LogFoodService(logRepo as any, { find: async () => [] } as any, {} as any);
  const eraseAccount = () => transaction((manager: any) => manager.removeAll());
  return { db, service, eraseAccount };
}

describe("LogFoodService edits and deletions at the same time", () => {
  it("does not bring back an entry that is deleted while it is edited", async () => {
    const { db, service } = lockedEntry();
    const [deleted, edited] = await Promise.allSettled([service.softDelete(1, 5), service.update(1, 5, { meal: "dinner" })]);
    expect(deleted.status).toBe("fulfilled");
    expect(edited).toMatchObject({ status: "rejected", reason: expect.any(NotFoundException) });
    expect(db.row).toMatchObject({ delFlag: true, meal: 1 });
  });

  it("deletes the entry when the edit was first", async () => {
    const { db, service } = lockedEntry();
    await Promise.all([service.update(1, 5, { numberOfServings: 2 }), service.softDelete(1, 5)]);
    expect(db.row).toMatchObject({ delFlag: true, calories: "400" });
  });

  it.each([
    ["an edit", (service: LogFoodService) => service.update(1, 5, { meal: "dinner" })],
    ["a deletion", (service: LogFoodService) => service.softDelete(1, 5)],
  ])("does not store the entry again when %s meets an account deletion", async (_name, request) => {
    const { db, service, eraseAccount } = lockedEntry();
    const [, result] = await Promise.allSettled([eraseAccount(), request(service)]);
    expect(result).toMatchObject({ status: "rejected", reason: expect.any(NotFoundException) });
    expect(db.row).toBeNull();
  });
});

/** In-memory LogFood, next to the claims of `requestDb`. */
function copyDb(rows: any[]) {
  const logs = [...rows];
  const foods: any[] = [CHANGED_FOOD];
  const meals: any[] = [{ id: "5", name: "Meal A" }];
  const foodRepo = onlyInTransaction({ find: async () => foods, findOne: async () => foods[0] ?? null });
  const mealRepo = onlyInTransaction({ createQueryBuilder: () => createQb(meals[0] ?? null) });
  const db = requestDb({
    inTransaction: (repo) => (repo === foodRepo.outside ? foodRepo.inside : repo === mealRepo.outside ? mealRepo.inside : repo),
    onCommit: (saved) => logs.push(...saved),
    extra: {
      find: async (_entity: unknown, { where }: any) => logs.filter((row) =>
        where.id.value.includes(Number(row.id)) && Number(row.userId) === where.userId && row.delFlag === where.delFlag),
    },
  });
  const logRepo = { manager: db.manager, create: (row: object) => ({ ...row }) };
  const service = new LogFoodService(logRepo as any, foodRepo.outside as any, mealRepo.outside as any);
  return { ...db, service, logs, foods, meals };
}

describe("LogFoodService.copy", () => {
  const originals = () => [
    logRow({ id: "1", foodName: "Rice", incompleteNutrients: ["sugarsG"] }),
    logRow({ id: "2", foodName: "Deleted library food", foodId: "99", meal: 2, mealType: "lunch" }),
    logRow({ id: "3", foodName: "Quick add", foodId: null, type: 2, servingSize: null, meal: 3, mealType: "dinner" }),
  ];
  const request = { ids: [3, 1, 2], loggedOn: "2026-12-27", requestId: "6f1f7a3e-0b0e-4c55-9d2a-000000000001" };

  it("adds one new row per entry at noon UTC, keeping its own values whatever the food library says now", async () => {
    const { service, logs } = copyDb(originals());

    await expect(service.copy(1, request)).resolves.toEqual({ ids: [100, 101, 102] });

    const copies = logs.slice(3);
    [2, 0, 1].forEach((source, i) => {
      const { id, loggedAt, updatedAt, ...kept } = originals()[source];
      expect(copies[i]).toEqual({ ...kept, id: copies[i].id, loggedAt: copies[i].loggedAt, updatedAt: copies[i].updatedAt });
      expect(copies[i].loggedAt.toISOString()).toBe("2026-12-27T12:00:00.000Z");
      expect(copies[i].updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
    });
    expect(logs.slice(0, 3)).toEqual(originals());
  });

  it("adds nothing for an account that is deleted, and holds the account before anything else", async () => {
    const { service, logs, claims, account, statements } = copyDb(originals());
    account.active = false;
    await expect(service.copy(1, request)).rejects.toBeInstanceOf(NotFoundException);
    expect(logs).toHaveLength(3);
    expect(claims.size).toBe(0);
    expect(statements).toEqual([expect.stringMatching(/"DelFlag" = false FOR SHARE$/)]);
  });

  it("moves every copy into the meal that was asked for", async () => {
    const { service, logs } = copyDb(originals());
    await service.copy(1, { ...request, meal: "snack" });
    expect(logs.slice(3).map((r) => [r.meal, r.mealType])).toEqual(Array(3).fill([4, "snack"]));
  });

  it.each([
    ["another user's", { userId: "2" }],
    ["a deleted", { delFlag: true }],
  ])("adds nothing when one id is %s entry, and lets the request be retried", async (_name, over) => {
    const rows = [logRow({ id: "1" }), logRow({ id: "2", ...over })];
    const { service, logs, claims } = copyDb(rows);

    await expect(service.copy(1, { ...request, ids: [1, 2] })).rejects.toBeInstanceOf(NotFoundException);
    expect(logs).toHaveLength(2);
    expect(claims.size).toBe(0);

    await expect(service.copy(1, { ...request, ids: [1] })).resolves.toEqual({ ids: [100] });
  });

  // The app copies "the meal of yesterday" again with what is left of it when an entry was deleted before the retry.
  it("returns the first ids when the request id is used again, also when the list of entries changed", async () => {
    const { service, logs } = copyDb(originals());
    const first = await service.copy(1, request);
    await expect(service.copy(1, { ...request, ids: [999] })).resolves.toEqual(first);
    expect(logs).toHaveLength(6);
  });

  it.each([{ loggedOn: "2026-12-28" }, { meal: "lunch" as const }])(
    "refuses a used request id for another day or meal: %j", async (over) => {
      const { service, logs } = copyDb(originals());
      await service.copy(1, request);
      await expect(service.copy(1, { ...request, ...over })).rejects.toBeInstanceOf(ConflictException);
      expect(logs).toHaveLength(6);
    });

  it("still answers a copy from before the server kept what an id was used for", async () => {
    const { service, logs, claims } = copyDb(originals());
    claims.set(`1:${request.requestId}`, { kind: "copyEntries", content: null, answer: [41, 42], createdAt: Date.now() });
    await expect(service.copy(1, request)).resolves.toEqual({ ids: [41, 42] });
    expect(logs).toHaveLength(3);
  });

  it("adds once when the same request arrives many times at once", async () => {
    const { service, logs } = copyDb(originals());
    const results = await Promise.all(Array.from({ length: 5 }, () => service.copy(1, request)));
    expect(results).toEqual(Array(5).fill({ ids: [100, 101, 102] }));
    expect(logs).toHaveLength(6);
  });

  it("forgets request ids older than two days", async () => {
    const { service, claims } = copyDb(originals());
    claims.set("1:old", { kind: "copyEntries", content: null, answer: [1], createdAt: Date.now() - 3 * 86_400_000 });
    await service.copy(1, request);
    expect([...claims.keys()]).toEqual([`1:${request.requestId}`]);
  });
});

describe("LogFoodService.addFoods", () => {
  function setup() {
    const foodRepo = onlyInTransaction({
      findOne: jest.fn(async ({ where }: any) =>
        (where.id > 12 ? null : { id: String(where.id), foodName: `Food ${where.id}`, calories: where.id * 10, servingSize: 100 })),
    });
    const logRepo = { create: (row: object) => ({ ...row }) };
    const service = new LogFoodService(logRepo as any, foodRepo.outside as any, {} as any);
    const save = jest.fn(async (rows: any[]) => rows.map((row, i) => ({ ...row, id: String(100 + i) })));
    const manager: any = {
      withRepository: (repo: unknown) => (repo === foodRepo.outside ? foodRepo.inside : repo), query: async () => [], save,
    };
    return { service, manager, save };
  }
  const food = (foodId: number, over: object = {}) => ({ foodId, meal: "lunch", loggedOn: "2026-12-30", ...over });

  it("adds several foods in one save and gives their ids in order", async () => {
    const { service, manager, save } = setup();
    await expect(service.addFoods(manager, 1, [food(12, { numberOfServings: 2 }), food(10), food(11, { servingSize: 50 })]))
      .resolves.toEqual([100, 101, 102]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject([
      { userId: 1, foodId: 12, foodName: "Food 12", meal: 2, numberOfServings: "2", servingSize: "100", calories: "240" },
      { userId: 1, foodId: 10, foodName: "Food 10", meal: 2, numberOfServings: "1", servingSize: "100", calories: "100" },
      { userId: 1, foodId: 11, foodName: "Food 11", meal: 2, numberOfServings: "1", servingSize: "50", calories: "55" },
    ]);
  });

  it("saves none of them when one is not found", async () => {
    const { service, manager, save } = setup();
    await expect(service.addFoods(manager, 1, [food(10), food(99)])).rejects.toBeInstanceOf(NotFoundException);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("LogFoodService.create with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000002";
  const day = { meal: "lunch", loggedOn: "2026-12-27", LoggedAt: "2026-12-27T03:00:00.000Z" };
  const food = { ...day, foodId: 10, numberOfServings: 2, servingSize: 100, requestId };
  const quick = { ...day, type: "quickAdd", calories: 200, foodName: "Cake", requestId };
  const savedMeal = { ...day, type: "regular", mealId: 5, calories: 300, numberOfServings: 1, requestId };

  it.each([["a food", food], ["a quick entry", quick], ["a saved meal", savedMeal]])(
    "adds %s once and answers the repeat with the same id", async (_name, dto) => {
      const { service, logs } = copyDb([]);
      const answers = [...await Promise.all([service.create(1, dto), service.create(1, dto)]), await service.create(1, dto)];
      expect(answers).toEqual(Array(3).fill({ id: 100 }));
      expect(logs).toHaveLength(1);
    });

  it("takes a later time of the same day for the same request, because the day decides", async () => {
    const { service, logs } = copyDb([]);
    await service.create(1, food);
    await expect(service.create(1, { ...food, LoggedAt: "2026-12-27T03:01:00.000Z" })).resolves.toEqual({ id: 100 });
    expect(logs).toHaveLength(1);
  });

  it.each([
    ["another amount", { ...food, numberOfServings: 3 }], ["another day", { ...food, loggedOn: "2026-12-28" }],
    ["another meal of the day", { ...food, meal: "dinner" }], ["a quick entry", quick],
  ])("refuses a used id for %s", async (_name, other) => {
    const { service, logs } = copyDb([]);
    await service.create(1, food);
    await expect(service.create(1, other)).rejects.toBeInstanceOf(ConflictException);
    expect(logs).toHaveLength(1);
  });

  it("refuses the id of a new entry for a copy, and the other way round", async () => {
    const { service, logs } = copyDb([logRow({ id: "1" })]);
    await service.create(1, food);
    await expect(service.copy(1, { ids: [1], loggedOn: "2026-12-27", requestId })).rejects.toBeInstanceOf(ConflictException);
    const copied = "6f1f7a3e-0b0e-4c55-9d2a-000000000003";
    await service.copy(1, { ids: [1], loggedOn: "2026-12-27", requestId: copied });
    await expect(service.create(1, { ...food, requestId: copied })).rejects.toBeInstanceOf(ConflictException);
    expect(logs).toHaveLength(3);
  });

  it("does not bring back an entry that was deleted before the repeat", async () => {
    const { service, logs } = copyDb([]);
    await service.create(1, food);
    logs[0].delFlag = true;
    await expect(service.create(1, food)).resolves.toEqual({ id: 100 });
    expect(logs).toEqual([expect.objectContaining({ delFlag: true })]);
  });

  it("answers the repeat also when the food is gone from the library since", async () => {
    const { service, foods } = copyDb([]);
    await service.create(1, food);
    foods.length = 0;
    await expect(service.create(1, food)).resolves.toEqual({ id: 100 });
  });

  it("keeps the id free when the food was not found", async () => {
    const { service, foods, claims } = copyDb([]);
    const [found] = foods.splice(0);
    await expect(service.create(1, food)).rejects.toBeInstanceOf(NotFoundException);
    expect(claims.size).toBe(0);
    foods.push(found);
    await expect(service.create(1, food)).resolves.toEqual({ id: 100 });
  });
});
