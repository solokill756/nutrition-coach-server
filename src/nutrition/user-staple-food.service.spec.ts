import { ConflictException, NotFoundException } from "@nestjs/common";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { UserStapleFoodService } from "./user-staple-food.service";

describe("UserStapleFoodService", () => {
  function setup() {
    const stapleRepo: any = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(),
      delete: jest.fn(),
    };
    const foodRepo: any = { find: jest.fn(), findOne: jest.fn(), existsBy: jest.fn().mockResolvedValue(true) };
    const service = new UserStapleFoodService(stapleRepo, foodRepo);
    return { service, stapleRepo, foodRepo };
  }

  it("listWithFood returns ordered foods", async () => {
    const { service, stapleRepo, foodRepo } = setup();
    stapleRepo.find.mockResolvedValueOnce([{ foodId: 2 }, { foodId: 1 }]);
    foodRepo.find.mockResolvedValueOnce([{ id: 1 }, { id: 2 }]);
    const out = await service.listWithFood(1);
    expect(out.map((x: any) => x.id)).toEqual([2, 1]);
  });

  it("add validates duplicate via stapleRepo", async () => {
    const { service, stapleRepo } = setup();
    stapleRepo.findOne.mockResolvedValueOnce({ userId: 1, foodId: 8 });
    await expect(service.add(1, 8)).rejects.toBeInstanceOf(ConflictException);

    stapleRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.add(1, 8)).resolves.toBeUndefined();
  });

  it("add answers 404 for a food that does not exist", async () => {
    const { service, stapleRepo, foodRepo } = setup();
    foodRepo.existsBy.mockResolvedValueOnce(false);
    await expect(service.add(1, 8)).rejects.toMatchObject({
      status: 404, response: { errorKey: "food.errors.notFound", message: "Food not found" },
    });
    expect(foodRepo.existsBy).toHaveBeenCalledWith({ id: 8 });
    expect(stapleRepo.save).not.toHaveBeenCalled();
  });

  it("remove throws when not affected", async () => {
    const { service, stapleRepo } = setup();
    stapleRepo.delete.mockResolvedValueOnce({ affected: 0 });
    await expect(service.remove(1, 10)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("UserStapleFoodService.add with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";

  function setup() {
    const staples: any[] = [];
    const stapleRepo: any = onlyInTransaction({
      findOne: async ({ where }: any) => staples.find(({ foodId }) => foodId === where.foodId) ?? null,
      create: (row: any) => row,
      save: async (row: any) => { staples.push(row); return row; },
    });
    const foodRepo = onlyInTransaction({ existsBy: async () => true });
    const db = requestDb({ inTransaction: (repo) => (repo === stapleRepo.outside ? stapleRepo.inside : foodRepo.inside) });
    stapleRepo.inside.manager = db.manager;
    return { service: new UserStapleFoodService(stapleRepo.outside, foodRepo.outside as any), staples };
  }

  it("answers a repeat as the first time, not with a food that is there already", async () => {
    const { service, staples } = setup();
    await Promise.all([service.add(1, 8, requestId), service.add(1, 8, requestId)]);
    expect(staples).toEqual([{ userId: 1, foodId: 8 }]);
  });

  it("does not bring back a staple that was removed before the repeat", async () => {
    const { service, staples } = setup();
    await service.add(1, 8, requestId);
    staples.length = 0;
    await service.add(1, 8, requestId);
    expect(staples).toEqual([]);
  });

  it("still refuses a food that is there already for another request", async () => {
    const { service } = setup();
    await service.add(1, 8, requestId);
    await expect(service.add(1, 8, "6f1f7a3e-0b0e-4c55-9d2a-000000000002")).rejects.toThrow("Food already in staples");
    await expect(service.add(1, 9, requestId)).rejects.toMatchObject({
      response: { errorKey: "common.errors.requestIdReused" },
    });
  });
});
