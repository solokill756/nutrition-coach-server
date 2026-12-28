import { ConflictException, NotFoundException } from "@nestjs/common";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { DataSource } from "typeorm";
import { MealEntity } from "./entities/meal.entity";
import { nameSearch } from "../common/text/search-fold";
import { MealsService } from "./meals.service";

describe("MealsService", () => {
  function setup() {
    const qb: any = {
      where: jest.fn(() => qb),
      andWhere: jest.fn(() => qb),
      orderBy: jest.fn(() => qb),
      addOrderBy: jest.fn(() => qb),
      getOne: jest.fn(),
      getMany: jest.fn(),
      getCount: jest.fn().mockResolvedValue(0),
      skip: jest.fn(() => qb),
      take: jest.fn(() => qb),
    };
    const mealRepo: any = {
      createQueryBuilder: jest.fn(() => qb),
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: x.id ?? 1, ...x })),
    };
    const mealFoodRepo: any = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: x.id ?? 99, ...x })),
      findOne: jest.fn(),
      delete: jest.fn(),
    };
    const foodRepo: any = { find: jest.fn().mockResolvedValue([]), existsBy: jest.fn().mockResolvedValue(true) };
    const labelRepo: any = { find: jest.fn().mockResolvedValue([]) };
    const service = new MealsService(mealRepo, mealFoodRepo, foodRepo, labelRepo);
    return { service, mealRepo, mealFoodRepo, foodRepo, labelRepo, qb };
  }

  it("searches saved meals by folded words and ranks them before the newest-first order", async () => {
    const { service, qb } = setup();
    qb.getMany.mockResolvedValueOnce([]);

    await service.list(1, " bo pho ");

    const { where, rank, params } = nameSearch("m.name", "bo pho");
    expect(qb.andWhere.mock.calls).toEqual([["m.userId = :userId", { userId: 1 }], [where, params]]);
    expect(qb.orderBy).toHaveBeenCalledWith(rank, "ASC");
    expect(qb.addOrderBy.mock.calls).toEqual([["m.createdAt", "DESC"], ["m.id", "DESC"]]);
  });

  it.each([undefined, "   "])("lists saved meals newest first when the search is %p", async (search) => {
    const { service, qb } = setup();
    qb.getMany.mockResolvedValueOnce([]);

    await service.list(1, search);

    expect(qb.andWhere).toHaveBeenCalledTimes(1);
    expect(qb.orderBy).toHaveBeenCalledWith("m.createdAt", "DESC");
  });

  it.each(["´", "¨", "\u0301"])("builds SQL that matches no saved meal for %p", async (search) => {
    const source = new DataSource({ type: "postgres", entities: [MealEntity] });
    await (source as any).buildMetadatas();
    const qb = source.createQueryBuilder(MealEntity, "m");
    jest.spyOn(qb, "getMany").mockResolvedValue([]);
    jest.spyOn(qb, "getCount").mockResolvedValue(0);
    const { service, mealRepo } = setup();
    mealRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await expect(service.list(1, search)).resolves.toEqual({ items: [], total: 0 });

    expect(qb.getQuery()).toMatch(/AND "m"\."UserId" = :userId AND 1 = 0 ORDER BY CASE /);
  });

  it("getById throws when meal not readable", async () => {
    const { service, qb } = setup();
    qb.getOne.mockResolvedValueOnce(null);
    await expect(service.getById(1, 5)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("create and list success", async () => {
    const { service, qb, mealRepo } = setup();
    qb.getMany.mockResolvedValueOnce([{ id: 1 }]);
    qb.getOne.mockResolvedValue({ id: 1, userId: 1, name: "A", shareWith: 1, delFlag: false, createdAt: new Date(), updatedAt: new Date() });
    const created = await service.create(1, { name: "  Meal A  " } as any);
    expect(created.name).toBe("A");

    mealRepo.createQueryBuilder.mockReturnValueOnce(qb);
    const listed = await service.list(1, "A", true);
    expect(Array.isArray(listed.items)).toBe(true);
  });

  it("update/remove owner guards", async () => {
    const { service, mealRepo, qb } = setup();
    mealRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.update(1, 3, { name: "B" } as any)).rejects.toBeInstanceOf(NotFoundException);

    mealRepo.findOne.mockResolvedValueOnce({ id: 3, userId: 1, name: "A", shareWith: 1, delFlag: false });
    await expect(service.remove(1, 3)).resolves.toEqual({ message: "OK", statusCode: 200 });
    expect(mealRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 3, delFlag: true }));

    qb.getOne.mockResolvedValueOnce({ id: 3, userId: 1, name: "A", shareWith: 1, delFlag: false, createdAt: new Date(), updatedAt: new Date() });
    mealRepo.findOne.mockResolvedValueOnce({ id: 3, userId: 1, name: "A", shareWith: 1, delFlag: false });
    const updated = await service.update(1, 3, { directions: "cook" } as any);
    expect(updated.id).toBe(3);
  });

  it("addItem answers 404 for a food that does not exist", async () => {
    const { service, mealRepo, mealFoodRepo, foodRepo } = setup();
    mealRepo.findOne.mockResolvedValue({ id: 7, userId: 1, delFlag: false });
    foodRepo.existsBy.mockResolvedValueOnce(false);
    await expect(service.addItem(1, 7, { foodId: 10, quantity: 2 })).rejects.toMatchObject({
      status: 404, response: { errorKey: "food.errors.notFound", message: "Food not found" },
    });
    expect(foodRepo.existsBy).toHaveBeenCalledWith({ id: 10 });
    expect(mealFoodRepo.save).not.toHaveBeenCalled();
  });

  it("add/update/remove item and copyPrevious", async () => {
    const { service, mealRepo, mealFoodRepo, qb } = setup();
    mealRepo.findOne.mockResolvedValue({ id: 7, userId: 1, name: "X", shareWith: 1, delFlag: false });
    qb.getOne.mockResolvedValue({ id: 7, userId: 1, name: "X", shareWith: 1, delFlag: false, createdAt: new Date(), updatedAt: new Date() });

    await service.addItem(1, 7, { foodId: 10, quantity: 2 } as any);

    mealFoodRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.updateItem(1, 7, 99, { quantity: 3 } as any)).rejects.toBeInstanceOf(NotFoundException);

    mealFoodRepo.findOne.mockResolvedValueOnce({ id: 99, mealId: 7, quantity: "1", order: 0, unit: null });
    await service.updateItem(1, 7, 99, { quantity: 3, unit: "g" } as any);

    await service.removeItem(1, 7, 99);

    mealRepo.findOne
      .mockResolvedValueOnce({ id: 7, userId: 1, name: "X", shareWith: 2, directions: "d", imageUrl: null, delFlag: false })
      .mockResolvedValueOnce({ id: 8, userId: 1, name: "Copy", shareWith: 2, delFlag: false });
    mealFoodRepo.find.mockResolvedValueOnce([{ id: 1, foodId: 10, quantity: "2", order: 0, unit: "g" }]);
    qb.getOne.mockResolvedValue({ id: 8, userId: 1, name: "Copy", shareWith: 2, delFlag: false, createdAt: new Date(), updatedAt: new Date() });
    const copied = await service.copyPrevious(1, { sourceMealId: 7, name: "Copy" } as any);
    expect(copied.id).toBe(8);
  });
  it("getById includes core macros in nested food", async () => {
    const { service, qb, mealFoodRepo, foodRepo } = setup();
    qb.getOne.mockResolvedValueOnce({ id: 5, userId: 1, name: "A", shareWith: 1, delFlag: false, createdAt: new Date(), updatedAt: new Date() });
    mealFoodRepo.find.mockResolvedValueOnce([{ id: 1, mealId: 5, foodId: 99, quantity: "1", order: 0, unit: "g" }]);
    foodRepo.find.mockResolvedValueOnce([
      { id: 99, foodName: "Rice", category: null, servingUnit: "g", servingSize: 100, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, sodium: 1, isVerified: true },
    ]);
    const detail: any = await service.getById(1, 5);
    expect(detail.items[0].food).toMatchObject({
      proteinG: 2.7,
      totalCarbohydratesG: 28,
      totalFatG: 0.3,
      dietaryFibersG: 0.4,
      sodiumMg: 1,
    });
  });

  it("keeps soft-deleted meals hidden from library reads", async () => {
    const { service, qb } = setup();
    qb.getOne.mockResolvedValueOnce(null);

    await expect(service.getById(1, 3)).rejects.toBeInstanceOf(NotFoundException);
    expect(qb.andWhere).toHaveBeenCalledWith("m.delFlag = false");
  });

  it("filters community meal list by active shared meals only", async () => {
    const { service, qb } = setup();
    qb.getMany.mockResolvedValueOnce([]);

    await service.list(2, undefined, true);

    expect(qb.where).toHaveBeenCalledWith("m.delFlag = false");
    expect(qb.andWhere).toHaveBeenCalledWith("(m.userId = :userId OR m.shareWith = 2)", { userId: 2 });
  });

  async function singleItemMeal(food: object) {
    const { service, qb, mealFoodRepo, foodRepo } = setup();
    qb.getOne.mockResolvedValueOnce({ id: 5, userId: 1, name: "A", shareWith: 1, delFlag: false });
    mealFoodRepo.find.mockResolvedValueOnce([{ id: 1, mealId: 5, foodId: 99, quantity: "1", order: 0, unit: null }]);
    foodRepo.find.mockResolvedValueOnce([{ id: 99, foodName: "Onigiri", ...food }]);
    return (await service.getById(1, 5)).nutritionSummary;
  }

  it.each(["package", "serving"])("does not read a serving of 1 %s as 1 gram", async (servingUnit) => {
    const totals = await singleItemMeal({ servingSize: 1, servingUnit, calories: 180, protein: 5, sodium: 433 });
    expect(totals).toMatchObject({ calories: 180, protein: 5, sodium: 433 });
  });

  it.each(["g", "gram", "Grams", " ML ", "", null])("caps calories per gram when the serving unit is %j", async (servingUnit) => {
    const totals = await singleItemMeal({ servingSize: 10, servingUnit, calories: 190, sodium: 40 });
    expect(totals).toMatchObject({ calories: 95, sodium: 20 });
  });

  it("says when a food of the meal has no figure for sugars or saturated fat", async () => {
    await expect(singleItemMeal({ calories: 58, sugars: null, saturatedFat: null })).resolves
      .toMatchObject({ sugar: 0, saturatedFat: 0, incompleteNutrients: ["sugar", "saturatedFat"] });
    await expect(singleItemMeal({ calories: 58, sugars: 0, saturatedFat: 1 })).resolves.toMatchObject({ incompleteNutrients: [] });
  });

  describe("scanned 0 kcal", () => {
    // pg returns a bigint as a string. Only food 1 has a label.
    const drink = { calories: 0, carbs: 4, servingSize: 100, servingUnit: "ml" };
    const foods = [{ id: "1", foodName: "Scanned", ...drink }, { id: "2", foodName: "Typed", ...drink }];
    const item = (id: number, mealId: number, foodId: number) => ({ id, mealId, foodId, quantity: "1", order: 0 });

    function scannedSetup() {
      const harness = setup();
      harness.foodRepo.find.mockResolvedValue(foods);
      harness.labelRepo.find.mockResolvedValue([{ foodId: "1" }]);
      return harness;
    }

    const expectCalories = (meal: any, calories: number) => {
      expect(meal.items[0].calories).toBe(calories);
      expect(meal.items[0].food.calories).toBe(calories);
      expect(meal.nutritionSummary.calories).toBe(calories);
    };

    const expectOneLabelQuery = (labelRepo: any) => {
      expect(labelRepo.find).toHaveBeenCalledTimes(1);
      expect(labelRepo.find.mock.calls[0][0].where.foodId.value).toEqual([1, 2]);
    };

    it.each([["a scanned", 1, 0], ["a typed", 2, 16]])("getById counts %s food as it should", async (_case, foodId, kcal) => {
      const { service, qb, mealFoodRepo, labelRepo } = scannedSetup();
      qb.getOne.mockResolvedValueOnce({ id: 5 });
      mealFoodRepo.find.mockResolvedValueOnce([item(1, 5, foodId)]);

      expectCalories(await service.getById(1, 5), kcal);
      expect(labelRepo.find).toHaveBeenCalledTimes(1);
    });

    it("list keeps it at 0, asking for the labels once for all meals", async () => {
      const { service, qb, mealFoodRepo, labelRepo } = scannedSetup();
      qb.getMany.mockResolvedValueOnce([{ id: 5 }, { id: 6 }]);
      mealFoodRepo.find.mockResolvedValueOnce([item(1, 5, 1), item(2, 6, 2)]);

      const { items } = await service.list(1);

      expectCalories(items[0], 0);
      expectCalories(items[1], 16);
      expectOneLabelQuery(labelRepo);
    });

    it("asks for no labels for a meal without foods", async () => {
      const { service, qb, labelRepo } = setup();
      qb.getOne.mockResolvedValueOnce({ id: 5 });

      await service.getById(1, 5);

      expect(labelRepo.find).not.toHaveBeenCalled();
    });
  });
});

describe("MealsService with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";

  function setup() {
    const meals: any[] = [{ id: 1, userId: 1, name: "Lunch box", shareWith: 1, delFlag: false }];
    const items: any[] = [{ id: 1, mealId: 1, foodId: 10, quantity: "2", order: 0, unit: "g" }];
    const store = (rows: any[]) => async (row: any) => {
      const saved = { ...row, id: rows.length + 1 };
      rows.push(saved);
      return saved;
    };
    const mealQuery = () => {
      let id: number;
      const qb: any = {
        where: (_sql: string, { mealId }: any) => { id = mealId; return qb; },
        andWhere: () => qb,
        getOne: async () => meals.find((meal) => meal.id === id && !meal.delFlag) ?? null,
      };
      return qb;
    };
    const mealRepo: any = onlyInTransaction({
      createQueryBuilder: mealQuery, create: (row: any) => row, save: store(meals),
      findOne: async ({ where, order }: any) => (order ? meals.at(-1) : meals.find(({ id }) => id === where.id)) ?? null,
    });
    const itemRepo = onlyInTransaction({
      create: (row: any) => row, save: store(items),
      find: async ({ where }: any) => items.filter(({ mealId }) => mealId === where.mealId),
    });
    const foodRepo = onlyInTransaction({ find: async () => [], existsBy: async () => true });
    const labelRepo = onlyInTransaction({ find: async () => [] });
    const repos: any[] = [mealRepo, itemRepo, foodRepo, labelRepo];
    const db = requestDb({ inTransaction: (repo) => repos.find(({ outside }) => outside === repo).inside });
    mealRepo.inside.manager = db.manager;
    const service = new MealsService(
      mealRepo.outside, itemRepo.outside as any, foodRepo.outside as any, labelRepo.outside as any,
    );
    return { service, meals, items };
  }

  it.each([
    ["makes a meal", (service: MealsService) => service.create(1, { name: "Dinner", requestId }), 1, 0],
    ["copies the last meal", (service: MealsService) => service.copyPrevious(1, { name: "Copy", requestId }), 1, 1],
    ["adds a food to a meal", (service: MealsService) => service.addItem(1, 1, { foodId: 10, quantity: 1, requestId }), 0, 1],
  ])("%s once and answers the repeat as the first time", async (_name, run, newMeals, newItems) => {
    const { service, meals, items } = setup();
    const answers = [...await Promise.all([run(service), run(service)]), await run(service)];
    expect(answers[1]).toEqual(JSON.parse(JSON.stringify(answers[0])));
    expect(answers[2]).toEqual(answers[1]);
    expect(meals).toHaveLength(1 + newMeals);
    expect(items).toHaveLength(1 + newItems);
  });

  it("does not bring back a meal that was deleted before the repeat", async () => {
    const { service, meals } = setup();
    const first = await service.create(1, { name: "Dinner", requestId });
    meals[1].delFlag = true;
    await expect(service.create(1, { name: "Dinner", requestId })).resolves.toMatchObject({ id: first.id, name: "Dinner" });
    expect(meals).toHaveLength(2);
    expect(meals[1].delFlag).toBe(true);
  });

  it("refuses a used id for another meal, item or kind of request", async () => {
    const { service, meals, items } = setup();
    await service.addItem(1, 1, { foodId: 10, quantity: 1, requestId });
    const refused = [
      service.addItem(1, 2, { foodId: 10, quantity: 1, requestId }),
      service.addItem(1, 1, { foodId: 11, quantity: 1, requestId }),
      service.create(1, { name: "Dinner", requestId }),
      service.copyPrevious(1, { name: "Copy", requestId }),
    ];
    for (const result of await Promise.allSettled(refused)) {
      expect(result).toMatchObject({ status: "rejected", reason: expect.any(ConflictException) });
    }
    expect(meals).toHaveLength(1);
    expect(items).toHaveLength(2);
  });
});
