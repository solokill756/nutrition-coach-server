import { Like } from "typeorm";
import { ShopFoodService } from "./shop-food.service";

describe("ShopFoodService.foodIds", () => {
  it("gives the ids of the shown shop foods as numbers", async () => {
    // pg returns a bigint as a string.
    const find = jest.fn(async () => [{ id: "7", sourceCode: "SHOP:toast" }]);
    const service = new ShopFoodService({ find } as any);

    await expect(service.foodIds()).resolves.toEqual(new Map([["SHOP:toast", 7]]));
    expect(find).toHaveBeenCalledWith({ where: { sourceCode: Like("SHOP:%"), delFlag: false } });
  });
});
