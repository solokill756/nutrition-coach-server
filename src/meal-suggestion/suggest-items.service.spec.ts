import { LISTED } from "./__fixtures__/items";
import type { SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";

const USER = 7;
const service = (foods: [string, number][]) =>
  new SuggestItemsService(LISTED, { foodIds: async () => new Map(foods) });
const codesOf = (items: SuggestItem[]) => items.map(({ code }) => code);

describe("SuggestItemsService", () => {
  it("gives the foods that are in the database, with their ids there", async () => {
    const items = await service([["SHOP:tofu-150", 12], ["SHOP:rice-150", 11], ["SHOP:gone", 13]]).forUser(USER, []);

    expect(items.map(({ code, foodId }) => [code, foodId])).toEqual([["SHOP:rice-150", 11], ["SHOP:tofu-150", 12]]);
    const { sources, ...listed } = LISTED.find(({ code }) => code === "SHOP:rice-150")!;
    expect(sources).toHaveLength(1);
    expect(items[0]).toEqual({ ...listed, foodId: 11 });
  });

  it("leaves out foods with an allergen of this person, and every food with an allergy it does not know", async () => {
    const foods = service([["SHOP:rice-150", 11], ["SHOP:tofu-150", 12], ["SHOP:yogurt-plain", 13]]);

    expect(codesOf(await foods.forUser(USER, ["Soy"]))).toEqual(["SHOP:rice-150", "SHOP:yogurt-plain"]);
    expect(await foods.forUser(USER, ["Soy", "dâu tây"])).toEqual([]);
  });
});
