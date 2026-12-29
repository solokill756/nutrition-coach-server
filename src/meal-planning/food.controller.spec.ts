import { NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { FoodNutritionEntity } from "./entities/food-nutrition.entity";
import { nameSearch } from "../common/text/search-fold";
import { visibleFoodSql } from "../food-labels/visibility";
import { FoodController } from "./food.controller";

function createController() {
  const foodRepo: any = {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(async (row) => row),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const foodService: any = {
    createFood: jest.fn(),
    searchFood: jest.fn(),
  };
  const labelRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const controller = new FoodController(foodRepo, foodService, labelRepo);
  return { controller, foodRepo, foodService, labelRepo };
}

function createQb(rows: unknown[] = [], count = rows.length) {
  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    addOrderBy: jest.fn(() => qb),
    skip: jest.fn(() => qb),
    take: jest.fn(() => qb),
    getMany: jest.fn().mockResolvedValue(rows),
    getCount: jest.fn().mockResolvedValue(count),
  };
  return qb;
}

describe("FoodController delete/history safety", () => {
  it("soft deletes user-created food instead of hard deleting it", async () => {
    const { controller, foodRepo } = createController();
    const food = {
      id: 10,
      userId: 7,
      foodName: "Custom rice",
      delFlag: false,
      updatedAt: new Date("2026-06-01T00:00:00.000Z"),
    };
    foodRepo.findOne.mockResolvedValueOnce(food);

    const out = await controller.remove({ user: { userId: 7 } } as any, 10);

    expect(out).toEqual({ message: "OK", statusCode: 200 });
    expect(food.delFlag).toBe(true);
    expect(food.updatedAt).toBeInstanceOf(Date);
    expect(foodRepo.save).toHaveBeenCalledWith(food);
    expect(foodRepo.delete).not.toHaveBeenCalled();
  });

  it("does not delete food owned by another user, missing, or already deleted", async () => {
    const { controller, foodRepo } = createController();
    foodRepo.findOne.mockResolvedValueOnce(null);

    await expect(controller.remove({ user: { userId: 7 } } as any, 10)).rejects.toBeInstanceOf(NotFoundException);
    expect(foodRepo.save).not.toHaveBeenCalled();
    expect(foodRepo.delete).not.toHaveBeenCalled();
  });

  it("excludes deleted foods from ids lookup", async () => {
    const { controller, foodRepo } = createController();
    foodRepo.find.mockResolvedValueOnce([
      {
        id: 1,
        foodName: "Rice",
        calories: 100,
        protein: 2,
        carbs: 20,
        fat: 0,
        servingSize: 100,
        servingUnit: "g",
        isVerified: true,
      },
    ]);

    const out = await controller.list(
      { user: { userId: 7 } } as any,
      1,
      10,
      undefined,
      undefined,
      undefined,
      "1,2",
    );

    expect(foodRepo.find).toHaveBeenCalledWith({
      where: expect.objectContaining({ delFlag: false }),
    });
    expect(out.total).toBe(1);
  });

  it("adds delFlag filter to normal food list query", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb([], 0);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await controller.list({ user: { userId: 7 } } as any, 1, 10);

    expect(qb.where).toHaveBeenCalledWith("f.delFlag = :delFlag", { delFlag: false });
  });

  it("filters getById by delFlag", async () => {
    const { controller, foodRepo } = createController();
    foodRepo.findOne.mockResolvedValueOnce(null);

    await expect(controller.getById(10)).rejects.toBeInstanceOf(NotFoundException);
    expect(foodRepo.findOne).toHaveBeenCalledWith({ where: { id: 10, delFlag: false } });
  });

  it("filters update by owner and delFlag", async () => {
    const { controller, foodRepo } = createController();
    foodRepo.findOne.mockResolvedValueOnce(null);

    await expect(
      controller.update({ user: { userId: 7 } } as any, 10, { calories: 200 } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(foodRepo.findOne).toHaveBeenCalledWith({ where: { id: 10, userId: 7, delFlag: false } });
  });
});

describe("FoodController create/update food library", () => {
  it("creates user food through FoodService and returns API item", async () => {
    const { controller, foodService } = createController();
    const savedFood = {
      id: 31,
      foodName: "Custom oats",
      category: null,
      calories: 180,
      protein: 6,
      carbs: 30,
      fat: 4,
      servingSize: 100,
      servingUnit: "g",
      isVerified: false,
    };
    foodService.createFood.mockResolvedValueOnce(savedFood);

    const out = await controller.create(
      { user: { userId: 7 } } as any,
      {
        description: "Custom oats",
        calories: 180,
        proteinG: 6,
        totalCarbohydratesG: 30,
        totalFatG: 4,
      } as any,
    );

    expect(foodService.createFood).toHaveBeenCalledWith(7, expect.objectContaining({ description: "Custom oats" }));
    expect(out).toMatchObject({ id: 31, foodName: "Custom oats", calories: 180, proteinG: 6 });
  });
});

describe("FoodController names and source", () => {
  it("answers them for a food of a food table, and null for the others", async () => {
    const { controller, foodRepo } = createController();
    const names = { nameVi: "Cơm trắng", nameJa: "ごはん（精白米）", searchNames: "|cơm|" };
    foodRepo.find.mockResolvedValueOnce([
      { id: 1, foodName: "Cơm trắng (ごはん 精白米)", ...names, sourceCode: "MEXT:01088" },
      { id: 2, foodName: "Phở bò", nameVi: null, nameJa: null, searchNames: null, sourceCode: null },
      { id: 3, foodName: "[AI Estimate] chè" },
    ]);
    const { items }: any = await controller.list(
      { user: { userId: 7 } } as any, 1, 10, undefined, undefined, undefined, "1,2,3",
    );
    expect(items[0]).toMatchObject({
      foodName: "Cơm trắng (ごはん 精白米)", nameVi: "Cơm trắng", nameJa: "ごはん（精白米）", source: "MEXT:01088",
    });
    expect(items[0]).not.toHaveProperty("searchNames");
    for (const item of items.slice(1)) expect(item).toMatchObject({ nameVi: null, nameJa: null, source: null });
  });
});

describe("FoodController estimate for a name no food has", () => {
  const request = { user: { userId: 7 } } as any;
  const search = (controller: FoodController, page: number, allowExternalSearch?: string): Promise<any> =>
    controller.list(request, page, 20, undefined, "banana", undefined, undefined, allowExternalSearch);

  it("gives the estimate as the only food of the first page", async () => {
    const { controller, foodRepo, foodService } = createController();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb([], 0));
    foodService.searchFood.mockResolvedValueOnce({ foodName: "[AI Estimate] banana", calories: 89 });

    const out = await search(controller, 1, "true");

    expect(foodService.searchFood).toHaveBeenCalledWith("banana", 7, false);
    expect(out).toMatchObject({ total: 1, items: [{ foodName: "[AI Estimate] banana", calories: 89 }] });
  });

  it.each([[2, "true"], [1, undefined], [1, "false"]])("makes none for page %p with allowExternalSearch %p", async (page, allowed) => {
    const { controller, foodRepo, foodService } = createController();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb([], 0));

    const out = await search(controller, page, allowed);

    expect(foodService.searchFood).not.toHaveBeenCalled();
    expect(out.items).toEqual([]);
  });
});

describe("FoodController nutrient filters", () => {
  const request = { user: { userId: 7 } };

  it("combines inclusive nutrient bounds and name search before pagination", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 41, protein: 20, sugars: 5 }], 21);
    const calls: string[] = [];
    qb.andWhere.mockImplementation(() => { calls.push("filter"); return qb; });
    qb.skip.mockImplementation(() => { calls.push("skip"); return qb; });
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const page = await controller.list(
      request as any, 2, 20, undefined, "oats", undefined, undefined, "true",
      '{"proteinG":{"min":20},"sugarsG":{"max":5}}',
    );

    const oats = nameSearch("f.foodName", "oats", "f.searchNames");
    expect(qb.andWhere).toHaveBeenCalledWith(oats.where, oats.params);
    expect(qb.andWhere).toHaveBeenCalledWith("f.protein >= :proteinGMin", { proteinGMin: 20 });
    expect(qb.andWhere).toHaveBeenCalledWith("f.sugars <= :sugarsGMax", { sugarsGMax: 5 });
    // Name, two bounds and visibility.
    expect(calls).toEqual(["filter", "filter", "filter", "filter", "skip"]);
    expect(qb.skip).toHaveBeenCalledWith(20);
    expect(page).toMatchObject({ page: 2, total: 21, items: [{ proteinG: 20, sugarsG: 5 }] });
  });

  it("does not return unfiltered external results when a filtered first page is empty", async () => {
    const { controller, foodRepo, foodService } = createController();
    const qb = createQb();
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);
    const page = await controller.list(
      request as any, 1, 20, undefined, "oats", undefined, undefined, "true", '{"sugarsG":{"max":0}}',
    );
    expect(qb.andWhere).toHaveBeenCalledWith("f.sugars <= :sugarsGMax", { sugarsGMax: 0 });
    expect(foodService.searchFood).not.toHaveBeenCalled();
    expect(page).toMatchObject({ items: [], total: 0 });
  });

  it.each([
    '{"proteinG":{"min":5,"max":4}}',
    '{"proteinG":{"min":"1"}}',
    '{"sodiumMg":{"max":-1}}',
    '{"unknown":{"min":5}}',
    '{"proteinG":{"min":1e400}}',
    '[]',
  ])("rejects invalid filter %s before querying", async (filter) => {
    const { controller, foodRepo } = createController();
    await expect(controller.list(
      request as any, 1, 20, undefined, undefined, undefined, undefined, undefined, filter,
    )).rejects.toMatchObject({ status: 400 });
    expect(foodRepo.createQueryBuilder).not.toHaveBeenCalled();
  });
});

describe("FoodController scanned foods of other people", () => {
  const request = { user: { userId: 7 } };
  const visibility = [visibleFoodSql("f", ":viewerId"), { viewerId: 7 }] as const;

  it.each([undefined, "rice"])("hides them from the list (search: %p), rows and total alike", async (search) => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 1, calories: 5 }], 30);
    const calls: string[] = [];
    qb.andWhere.mockImplementation((sql: string) => { calls.push(sql); return qb; });
    qb.getMany.mockImplementation(async () => { calls.push("getMany"); return [{ id: 1, calories: 5 }]; });
    qb.getCount.mockImplementation(async () => { calls.push("getCount"); return 30; });
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    // A full page, so that the total has to be counted.
    await controller.list(request as any, 1, 1, undefined, search);

    expect(qb.andWhere).toHaveBeenCalledWith(...visibility);
    expect(calls.indexOf(visibility[0])).toBeLessThan(calls.indexOf("getMany"));
    // Without a search the total comes from the same, filtered query.
    if (!search) expect(calls.indexOf(visibility[0])).toBeLessThan(calls.indexOf("getCount"));
  });

  it("passes the viewer on when no food matches", async () => {
    const { controller, foodRepo, foodService } = createController();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb());

    await controller.list(request as any, 1, 20, "false", "rice", undefined, undefined, "true");

    expect(foodService.searchFood).toHaveBeenCalledWith("rice", 7, true);
  });

  it.each([undefined, 0, NaN])("refuses to list for the user id %p", async (userId) => {
    const { controller, foodRepo } = createController();
    const qb = createQb();
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await expect(controller.list({ user: { userId } } as any, 1, 10)).rejects.toThrow("A user id is required");
    expect(qb.getMany).not.toHaveBeenCalled();
  });

  it("opens foods by ids and by id without the filter", async () => {
    const { controller, foodRepo } = createController();
    foodRepo.find.mockResolvedValueOnce([{ id: 1, userId: 8, calories: 5 }]);
    foodRepo.findOne.mockResolvedValueOnce({ id: 1, userId: 8, calories: 5 });

    const byIds = await controller.list(request as any, 1, 10, undefined, undefined, undefined, "1");
    await expect(controller.getById(1)).resolves.toMatchObject({ id: 1 });

    expect(byIds.total).toBe(1);
    expect(foodRepo.createQueryBuilder).not.toHaveBeenCalled();
    expect(foodRepo.findOne).toHaveBeenCalledWith({ where: { id: 1, delFlag: false } });
  });

  it("keeps ids unfiltered when they are narrowed by nutrients", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb();
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await controller.list(
      request as any, 1, 10, undefined, undefined, undefined, "1", undefined, '{"proteinG":{"min":1}}',
    );

    expect(qb.andWhere).not.toHaveBeenCalledWith(...visibility);
  });
});

describe("FoodController name search", () => {
  const request = { user: { userId: 7 } };

  it("puts the name as typed first, then names that start with it, then by id", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb(Array.from({ length: 20 }, (_, i) => ({ id: i + 1 })), 45);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const page = await controller.list(request as any, 2, 20, undefined, " phở bò ");

    const { where, rank, params } = nameSearch("f.foodName", "phở bò", "f.searchNames");
    expect(qb.andWhere).toHaveBeenCalledWith(where, params);
    expect(qb.orderBy).toHaveBeenCalledWith(rank, "ASC");
    expect(qb.addOrderBy.mock.calls).toEqual([["f.id", "ASC"]]);
    // The total counts every match, not only the rows of this page.
    expect(page.total).toBe(45);
  });

  it.each([undefined, "", "   "])("lists by id when the search is %p", async (search) => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 1 }], 3);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await controller.list(request as any, 1, 20, undefined, search);

    expect(qb.orderBy).toHaveBeenCalledWith("f.id", "ASC");
    expect(qb.addOrderBy).not.toHaveBeenCalled();
    expect(qb.andWhere).toHaveBeenCalledTimes(1);
  });
});

describe("FoodController kind", () => {
  const list = (controller: FoodController, kind: unknown, { search, external, filters, ids }: Record<string, string> = {}): Promise<any> =>
    controller.list({ user: { userId: 7 } } as any, 2, 20, undefined, search, undefined, ids, external, filters, kind as string);

  it.each([["ready", false], ["ingredient", true]])("%s keeps only that kind, on every page and in the total", async (kind, value) => {
    const { controller, foodRepo } = createController();
    const qb = createQb(Array.from({ length: 20 }, (_, i) => ({ id: i + 1 })), 45);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const out = await list(controller, kind, { search: "gà", filters: '{"proteinG":{"min":20}}' });

    expect(qb.andWhere).toHaveBeenCalledWith("f.isIngredient = :isIngredient", { isIngredient: value });
    expect(qb.andWhere).toHaveBeenCalledWith("f.protein >= :proteinGMin", { proteinGMin: 20 });
    expect(qb.skip).toHaveBeenCalledWith(20);
    expect(out.total).toBe(45);
  });

  it("all keeps every food, with those ready to eat first among names that match as well", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 1 }]);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);
    await list(controller, "all", { search: "gà" });
    expect(qb.orderBy).toHaveBeenCalledWith(nameSearch("f.foodName", "gà", "f.searchNames").rank, "ASC");
    expect(qb.addOrderBy.mock.calls).toEqual([["f.isIngredient", "ASC"], ["f.id", "ASC"]]);
    expect(qb.andWhere.mock.calls.flat().filter((sql: unknown) => String(sql).includes("isIngredient"))).toEqual([]);
  });

  it("works without a search", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 1 }]);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);
    await list(controller, "ingredient");
    expect(qb.andWhere).toHaveBeenCalledWith("f.isIngredient = :isIngredient", { isIngredient: true });
  });

  it("narrows a lookup by ids", async () => {
    const { controller, foodRepo } = createController();
    const qb = createQb([{ id: 1 }]);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);
    await list(controller, "ready", { ids: "1,2" });
    expect(qb.andWhere).toHaveBeenCalledWith("f.id IN (:...foodIds)", { foodIds: [1, 2] });
    expect(qb.andWhere).toHaveBeenCalledWith("f.isIngredient = :isIngredient", { isIngredient: false });
  });

  it("asks for no estimate when a kind has no match", async () => {
    const { controller, foodRepo, foodService } = createController();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb([], 0));
    const out = await controller.list(
      { user: { userId: 7 } } as any, 1, 20, undefined, "banana", undefined, undefined, "true", undefined, "ingredient");
    expect(foodService.searchFood).not.toHaveBeenCalled();
    expect(out).toMatchObject({ items: [], total: 0 });
  });

  it.each(["", "Ready", "any", ["ready", "ingredient"]])("refuses %p before querying", async (kind) => {
    const { controller, foodRepo } = createController();
    await expect(list(controller, kind)).rejects.toMatchObject({ status: 400 });
    expect(foodRepo.createQueryBuilder).not.toHaveBeenCalled();
  });
});

describe("FoodController total", () => {
  const request = { user: { userId: 7 } };

  it.each([
    // page, rows on it, total, whether it had to be counted
    [1, 3, 3, false],
    [1, 0, 0, false],
    [3, 3, 23, false],
    [1, 10, 57, true],
    [9, 0, 57, true],
  ])("of page %p with %p rows is %p (counted: %p)", async (page, onPage, total, counted) => {
    const { controller, foodRepo } = createController();
    const qb = createQb(Array.from({ length: onPage }, (_, i) => ({ id: i + 1 })), 57);
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const out = await controller.list(request as any, page, 10, undefined, "rice");

    expect(out.total).toBe(total);
    expect(qb.getCount).toHaveBeenCalledTimes(counted ? 1 : 0);
  });
});

describe("FoodController search that folds to nothing", () => {
  it.each(["´", "¨", "\u0301"])("builds SQL that matches nothing for %p", async (search) => {
    const source = new DataSource({ type: "postgres", entities: [FoodNutritionEntity] });
    await (source as any).buildMetadatas();
    const qb = source.createQueryBuilder(FoodNutritionEntity, "f");
    jest.spyOn(qb, "getMany").mockResolvedValue([]);
    const { controller, foodRepo } = createController();
    foodRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const out = await controller.list({ user: { userId: 7 } } as any, 1, 20, undefined, search);

    expect(out).toMatchObject({ items: [], total: 0 });
    expect(qb.getQuery()).toMatch(/WHERE "f"\."DelFlag" = :delFlag AND 1 = 0 AND \(/);
  });
});

describe("FoodController scanned 0 kcal", () => {
  const request = { user: { userId: 7 } };
  // Only food 1 has a label.
  const scanned = { id: "1", calories: 0, carbs: 4 };
  const typed = { id: "2", calories: 0, carbs: 4 };

  function setup() {
    const harness = createController();
    harness.labelRepo.find.mockResolvedValue([{ foodId: "1" }]);
    return harness;
  }

  const expectOneLabelQuery = (labelRepo: any, ids: number[]) => {
    expect(labelRepo.find).toHaveBeenCalledTimes(1);
    expect(labelRepo.find.mock.calls[0][0].where.foodId.value).toEqual(ids);
  };

  it("keeps it in the list", async () => {
    const { controller, foodRepo, labelRepo } = setup();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb([scanned, typed]));

    const page: any = await controller.list(request as any, 1, 10);

    expect(page.items.map((item: any) => item.calories)).toEqual([0, 16]);
    expectOneLabelQuery(labelRepo, [1, 2]);
  });

  it("keeps it in a lookup by ids", async () => {
    const { controller, foodRepo, labelRepo } = setup();
    foodRepo.find.mockResolvedValueOnce([scanned, typed]);

    const page: any = await controller.list(request as any, 1, 10, undefined, undefined, undefined, "1,2");

    expect(page.items.map((item: any) => item.calories)).toEqual([0, 16]);
    expectOneLabelQuery(labelRepo, [1, 2]);
  });

  it.each([[scanned, 0], [typed, 16]])("applies it to getById of %j", async (food, calories) => {
    const { controller, foodRepo } = setup();
    foodRepo.findOne.mockResolvedValueOnce(food);

    await expect(controller.getById(Number(food.id))).resolves.toMatchObject({ calories });
  });

  it("keeps it in the answer to an update", async () => {
    const { controller, foodRepo } = setup();
    foodRepo.findOne.mockResolvedValueOnce({ ...scanned });

    await expect(controller.update(request as any, 1, {} as any)).resolves.toMatchObject({ calories: 0 });
  });

  it("asks for no labels when there is nothing to return", async () => {
    const { controller, foodRepo, labelRepo } = setup();
    foodRepo.createQueryBuilder.mockReturnValueOnce(createQb());

    await controller.list(request as any, 1, 10);

    expect(labelRepo.find).not.toHaveBeenCalled();
  });
});
