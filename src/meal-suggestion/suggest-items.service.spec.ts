import { Logger } from "@nestjs/common";
import { FIXTURE, LISTED } from "./__fixtures__/items";
import { scan, scannedFoods } from "./__fixtures__/scans";
import type { SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";

const USER = 7;
const SHOP: [string, number][] = [["SHOP:rice-150", 21], ["SHOP:tofu-150", 22], ["SHOP:yogurt-plain", 23]];
const service = (foods: [string, number][], scanned: ConstructorParameters<typeof SuggestItemsService>[2] = scannedFoods([])) =>
  new SuggestItemsService(LISTED, { foodIds: async () => new Map(foods) }, scanned);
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
    const foods = service(SHOP);

    expect(codesOf(await foods.forUser(USER, ["Soy"]))).toEqual(["SHOP:rice-150", "SHOP:yogurt-plain"]);
    expect(await foods.forUser(USER, ["Soy", "dâu tây"])).toEqual([]);
  });

  it("adds the scanned foods of the person after the list", async () => {
    const scanned = { forUser: jest.fn(scannedFoods([scan()]).forUser) };

    const items = await service(SHOP, scanned).forUser(USER, ["Soy"]);

    expect(codesOf(items)).toEqual(["SHOP:rice-150", "SHOP:yogurt-plain", "SCAN:12"]);
    expect(items[2]).toMatchObject({ foodId: 12, servingSize: 1, nutrients: { calories: 250 } });
    expect(scanned.forUser.mock.calls).toEqual([[USER, ["Soy"]]]);
    expect(codesOf(await service(SHOP, scanned).forUser(USER, []))).toEqual([...SHOP.map(([code]) => code), "SCAN:12"]);
  });

  it("checks the allergens of a scanned food once more", async () => {
    const tofu: SuggestItem = { ...FIXTURE.find(({ code }) => code === "SHOP:tofu-150")!, code: "SCAN:12" };
    const foods = service(SHOP, { forUser: async () => [tofu] });

    expect(codesOf(await foods.forUser(USER, ["Eggs"]))).toContain("SCAN:12");
    expect(codesOf(await foods.forUser(USER, ["Soy"]))).toEqual(["SHOP:rice-150", "SHOP:yogurt-plain"]);
  });

  it("still suggests from the list when scanned foods cannot be read", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const foods = service(SHOP, { forUser: async () => { throw new Error("no such column near 鮭おにぎり"); } });

    const items = await foods.forUser(USER, []);

    const calls = warn.mock.calls;
    warn.mockRestore();
    expect(codesOf(items)).toEqual(SHOP.map(([code]) => code));
    // Neither the food nor what the database said.
    expect(calls).toEqual([["Scanned foods could not be read"]]);
  });

  it.each<[unknown, string]>([
    ["42703", " (42703)"], ["57P01", " (57P01)"], ["ECONNREFUSED", ""], ["4270", ""], ["427031", ""], ["鮭おにぎり", ""],
    ["4270\n", ""], [42703, ""], [{}, ""],
  ])("logs the code of the database %j and nothing else of the error", async (code, logged) => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const error = Object.assign(new Error("no such column near 鮭おにぎり"), { code, detail: "鮭おにぎり" });

    await service(SHOP, { forUser: async () => { throw error; } }).forUser(USER, []);

    const calls = warn.mock.calls;
    warn.mockRestore();
    expect(calls).toEqual([[`Scanned foods could not be read${logged}`]]);
  });

  it("still suggests from the list when what was thrown is no error", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const items = await service(SHOP, { forUser: async () => { throw null; } }).forUser(USER, []);
    warn.mockRestore();
    expect(codesOf(items)).toEqual(SHOP.map(([code]) => code));
  });
});
