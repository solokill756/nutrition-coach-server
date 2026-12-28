import { nameSearch } from "../common/text/search-fold";
import { visibleFoodSql } from "../food-labels/visibility";
import { FoodService } from "./food.service";

function setup(match: unknown) {
  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    addOrderBy: jest.fn(() => qb),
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

    const { where, pickRank, params } = nameSearch("f.foodName", "rice");
    expect(qb.where).toHaveBeenCalledWith(where, params);
    expect(qb.andWhere.mock.calls).toEqual([
      ["f.delFlag = :delFlag", { delFlag: false }],
      [visibleFoodSql("f", ":viewerId"), { viewerId: 7 }],
    ]);
    expect(qb.orderBy).toHaveBeenCalledWith(pickRank, "ASC");
    expect(qb.addOrderBy.mock.calls).toEqual([["f.calories", "DESC"], ["f.id", "ASC"]]);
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
