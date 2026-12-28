import { ConflictException } from "@nestjs/common";
import { requestDb } from "../common/database/__fixtures__/request-db";
import { phraseSearch } from "../common/text/search-fold";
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
  const foodRepo: any = { createQueryBuilder: jest.fn(() => qb), findOne: jest.fn(), create: (row: object) => row };
  const ai = { chat: jest.fn().mockResolvedValue('{"calories": 130, "protein": 2, "carbs": 28, "fat": 0, "sodium": 5}') };
  const service = new FoodService(foodRepo, ai as any);
  return { service, foodRepo, qb, ai };
}

describe("FoodService.searchFood", () => {
  beforeEach(() => void jest.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("chooses the best match among the foods the user may see", async () => {
    const food = { id: 1, calories: 120 };
    const { service, qb, foodRepo } = setup(food);

    await expect(service.searchFood("rice", 7)).resolves.toBe(food);

    const { where, rank, params } = phraseSearch("f.foodName", "rice");
    expect(qb.where).toHaveBeenCalledWith(where, params);
    expect(qb.andWhere.mock.calls).toEqual([
      ["f.delFlag = :delFlag", { delFlag: false }],
      [visibleFoodSql("f", ":viewerId"), { viewerId: 7 }],
    ]);
    expect(qb.orderBy).toHaveBeenCalledWith(rank, "ASC");
    expect(qb.addOrderBy.mock.calls).toEqual([["f.calories", "DESC"], ["f.id", "ASC"]]);
    expect(qb.take).toHaveBeenCalledWith(1);
    expect(foodRepo.findOne).not.toHaveBeenCalled();
  });

  it("estimates with AI, under the name as typed, when no visible food matches", async () => {
    const { service, ai } = setup(null);

    await expect(service.searchFood("bánh ướt", 7)).resolves.toMatchObject({
      foodName: "[AI Estimate] bánh ướt", category: "AI Estimated", calories: 130, isVerified: false,
    });

    expect(ai.chat).toHaveBeenCalledTimes(1);
  });

  it("answers nothing instead when the caller wants no estimate", async () => {
    const { service, ai } = setup(null);
    await expect(service.searchFood("bánh ướt", 7, true)).resolves.toBeNull();
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it.each([undefined, 0, NaN])("refuses to search for the user id %p", async (userId) => {
    const { service, foodRepo, ai } = setup({ id: 1, calories: 120 });

    await expect(service.searchFood("rice", userId as number)).rejects.toThrow("A user id is required");

    expect(foodRepo.createQueryBuilder).not.toHaveBeenCalled();
    expect(ai.chat).not.toHaveBeenCalled();
  });
});

describe("FoodService.createFood with a request id", () => {
  const dto = { category: "Pho", calories: 350, requestId: "6f1f7a3e-0b0e-4c55-9d2a-000000000001" };

  function create() {
    const foods: any[] = [];
    const db = requestDb({ onCommit: (saved) => foods.push(...saved) });
    const foodRepo: any = { manager: db.manager, create: (row: object) => ({ ...row }) };
    return { service: new FoodService(foodRepo, {} as any), foods };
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

describe("FoodService.searchFood own food", () => {
  beforeEach(() => void jest.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  const asStored = (s: string) => s.normalize("NFC").toLowerCase();

  /** Stands in for the database: the strict condition, then exact name, calories, id. */
  async function search(name: string, foods: { id: number; foodName: string; calories: number; carbs?: number; fat?: number; protein?: number }[]) {
    const { service, qb } = setup(null);
    let typed = "";
    qb.where.mockImplementation((sql: string, params: { nameExact: string }) => {
      expect(sql).toBe(phraseSearch("f.foodName", name).where);
      typed = asStored(params.nameExact);
      return qb;
    });
    qb.getOne.mockImplementation(async () => {
      const exact = (food: { foodName: string }) => Number(asStored(food.foodName) === typed);
      return foods
        .filter((food) => asStored(food.foodName).includes(typed))
        .sort((a, b) => exact(b) - exact(a) || b.calories - a.calories || a.id - b.id)[0] ?? null;
    });
    return service.searchFood(name, 7, true);
  }

  const beef = { id: 1, foodName: "Bò kho", calories: 900 };

  it("never takes a bò food for bơ", async () => {
    await expect(search("bơ", [beef])).resolves.toBeNull();
    const butter = { id: 2, foodName: "Sinh tố bơ", calories: 100 };
    await expect(search("bơ", [beef, butter])).resolves.toBe(butter);
  });

  it("does not take the same words in another order", async () => {
    const other = { id: 1, foodName: "Gà chiên trứng muối", calories: 300 };
    await expect(search("trứng gà", [other])).resolves.toBeNull();
  });

  it("takes the exact name even at 0 kcal", async () => {
    const salt = { id: 3, foodName: "Muối", calories: 0 };
    const other = { id: 4, foodName: "Gà rang muối", calories: 250 };
    await expect(search("muối", [other, salt])).resolves.toBe(salt);
  });

  it.each(["carbs", "fat", "protein"])("does not take an exact 0 kcal food that has %s: its energy is missing", async (macro) => {
    await expect(search("cơm", [{ id: 6, foodName: "Cơm", calories: 0, [macro]: 28 }])).resolves.toBeNull();
  });

  it("goes on past a 0 kcal food that only contains the name", async () => {
    await expect(search("muối", [{ id: 5, foodName: "Muối tiêu", calories: 0 }])).resolves.toBeNull();
  });
});
