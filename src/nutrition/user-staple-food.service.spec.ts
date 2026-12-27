import { ConflictException, NotFoundException } from "@nestjs/common";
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
