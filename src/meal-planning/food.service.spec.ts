import { ConflictException } from "@nestjs/common";
import { requestDb } from "../common/database/__fixtures__/request-db";
import { visibleFoodSql } from "../food-labels/visibility";
import { FoodService } from "./food.service";

function setup(match: unknown) {
  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    take: jest.fn(() => qb),
    getOne: jest.fn().mockResolvedValue(match),
  };
  const foodRepo: any = { createQueryBuilder: jest.fn(() => qb), findOne: jest.fn() };
  const usda: any = { searchAndSync: jest.fn().mockResolvedValue([]) };
  const service = new FoodService(foodRepo, {} as any, usda);
  return { service, foodRepo, qb, usda };
}

describe("FoodService.searchFood", () => {
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("chooses the best match among the foods the user may see", async () => {
    const food = { id: 1, calories: 120 };
    const { service, qb, foodRepo } = setup(food);

    await expect(service.searchFood("rice", 7)).resolves.toBe(food);

    expect(qb.where).toHaveBeenCalledWith("f.foodName ILIKE :name", { name: "%rice%" });
    expect(qb.andWhere.mock.calls).toEqual([
      ["f.delFlag = :delFlag", { delFlag: false }],
      [visibleFoodSql("f", ":viewerId"), { viewerId: 7 }],
    ]);
    expect(qb.orderBy).toHaveBeenCalledWith("f.calories", "DESC");
    expect(qb.take).toHaveBeenCalledWith(1);
    expect(foodRepo.findOne).not.toHaveBeenCalled();
  });

  it("goes on to the external search when no visible food matches", async () => {
    const { service, usda } = setup(null);

    await expect(service.searchFood("rice", 7, true)).resolves.toBeNull();

    expect(usda.searchAndSync).toHaveBeenCalledWith("rice", 1);
  });

  it.each([undefined, 0, NaN])("refuses to search for the user id %p", async (userId) => {
    const { service, foodRepo, usda } = setup({ id: 1, calories: 120 });

    await expect(service.searchFood("rice", userId as number)).rejects.toThrow("A user id is required");

    expect(foodRepo.createQueryBuilder).not.toHaveBeenCalled();
    expect(usda.searchAndSync).not.toHaveBeenCalled();
  });
});

describe("FoodService.createFood with a request id", () => {
  const dto = { category: "Pho", calories: 350, requestId: "6f1f7a3e-0b0e-4c55-9d2a-000000000001" };

  function create() {
    const foods: any[] = [];
    const db = requestDb({ onCommit: (saved) => foods.push(...saved) });
    const foodRepo: any = { manager: db.manager, create: (row: object) => ({ ...row }) };
    return { service: new FoodService(foodRepo, {} as any, {} as any), foods };
  }

  it("makes one food and answers the repeat with it", async () => {
    const { service, foods } = create();
    const [first, second] = await Promise.all([service.createFood(1, dto), service.createFood(1, dto)]);
    expect(second).toEqual(first);
    expect(foods).toEqual([expect.objectContaining({ foodName: "Pho", calories: 350, userId: 1 })]);
    expect(foods[0]).not.toHaveProperty("requestId");
  });

  it("refuses a used id for another food", async () => {
    const { service, foods } = create();
    await service.createFood(1, dto);
    await expect(service.createFood(1, { ...dto, calories: 400 })).rejects.toBeInstanceOf(ConflictException);
    expect(foods).toHaveLength(1);
  });
});
