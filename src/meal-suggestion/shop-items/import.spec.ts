import { Like } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { good, toast } from "./__fixtures__/shop-items.fixture";
import { importShopFoods } from "./import";
import { toShopFoodRow } from "./shop-food-row";
import type { ShopItem } from "./types";

// A MEXT food, a hidden food of a user and a food of a user: none is a shop food.
const OTHERS = [
  { id: "1", foodName: "Cơm trắng", sourceCode: "MEXT:01088", calories: 156, delFlag: false },
  { id: "2", foodName: "Phở bò", sourceCode: null, userId: "9", calories: 420, delFlag: true },
  { id: "3", foodName: "SHOP:toast", sourceCode: null, userId: "9", calories: 300, delFlag: false },
];

/** The "Food" table with the calls the import makes. */
function table() {
  const stored: any[] = OTHERS.map((row) => ({ ...row }));
  const manager: any = {
    find: jest.fn(async () => stored.filter((row) => row.sourceCode?.startsWith("SHOP:")).map((row) => ({ ...row }))),
    insert: jest.fn(async (_entity: unknown, values: any[]) => {
      for (const value of values) stored.push({ ...value, id: String(stored.length + 1) });
    }),
    update: jest.fn(async (_entity: unknown, id: string, values: any) => {
      Object.assign(stored.find((row) => row.id === id)!, values);
    }),
  };
  const run = (apply: boolean, items: readonly ShopItem[] = [good, toast]) => importShopFoods(manager, apply, items);
  return { stored, manager, run };
}

describe("toShopFoodRow", () => {
  it("writes one serving with an unknown saturated fat left unknown", () => {
    const row = toShopFoodRow(good);
    expect(row).toMatchObject({ foodName: "Cơm nắm cá hồi, 1 cái (鮭おにぎり)", searchNames: "|Cơm nắm cá hồi|鮭おにぎり|Salmon rice ball|",
      servingSize: 1, servingUnit: "serving", calories: 190, saturatedFat: null, category: null, isIngredient: false, delFlag: false });
    expect(row.sodium).toBeCloseTo(511.81, 2);
  });

  it("fills every other column of the food", () => {
    expect(toShopFoodRow(toast)).toStrictEqual({
      foodName: "Bánh mì gối, 2 lát (食パン)", sourceCode: "SHOP:toast", nameVi: "Bánh mì gối", nameJa: "食パン",
      searchNames: "|Bánh mì gối|食パン|Sliced bread|",
      calories: 298, protein: 10.7, fat: 4.9, carbs: 55.7, sodium: expect.any(Number), saturatedFat: 1.8, fiber: 0,
      servingSize: 1, servingUnit: "serving", servingsPerContainer: 1,
      isIngredient: false, isVerified: true, delFlag: false,
      userId: null, category: null, fdcId: null, cholesterol: null, sugars: null, potassium: null, calcium: null,
      iron: null, magnesium: null, phosphorus: null, zinc: null, vitaminA: null, vitaminC: null, vitaminD: null,
      vitaminE: null, vitaminK: null, vitaminB6: null, vitaminB12: null, folateDfe: null,
    });
  });
});

describe("importShopFoods", () => {
  it("refuses an empty list before it reads or writes", async () => {
    const { run, manager } = table();
    await expect(run(true, [])).rejects.toThrow("The list of shop foods is empty");
    expect(manager.find).not.toHaveBeenCalled();
    expect(manager.insert).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("reads only the shop foods", async () => {
    const { run, manager } = table();
    await run(false);
    expect(manager.find).toHaveBeenCalledWith(FoodNutritionEntity, { where: { sourceCode: Like("SHOP:%") } });
  });

  it("only counts without apply", async () => {
    const { run, manager } = table();
    await expect(run(false)).resolves.toEqual({ added: 2, changed: [], hidden: [], same: 0 });
    expect(manager.insert).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("changes nothing the second time", async () => {
    const { run, stored, manager } = table();
    await run(true);
    const before = JSON.stringify(stored);
    await expect(run(true)).resolves.toEqual({ added: 0, changed: [], hidden: [], same: 2 });
    expect(JSON.stringify(stored)).toBe(before);
    expect(manager.insert).toHaveBeenCalledTimes(1);
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("writes a correction of the list to its own food", async () => {
    const { run, stored } = table();
    await run(true);
    const corrected = { ...toast, nutrients: { ...toast.nutrients, calories: 300 } };

    await expect(run(true, [good, corrected])).resolves.toEqual({ added: 0, changed: ["SHOP:toast"], hidden: [], same: 1 });

    expect(stored[4]).toMatchObject({ id: "5", sourceCode: "SHOP:toast", calories: 300 });
    expect(stored).toHaveLength(5);
  });

  it("reports a changed food without apply, and leaves it as it was", async () => {
    const { run, stored, manager } = table();
    await run(true);
    const corrected = { ...toast, nutrients: { ...toast.nutrients, calories: 300 } };

    await expect(run(false, [good, corrected])).resolves.toEqual({ added: 0, changed: ["SHOP:toast"], hidden: [], same: 1 });

    expect(manager.update).not.toHaveBeenCalled();
    expect(stored[4]).toMatchObject({ sourceCode: "SHOP:toast", calories: 298 });
  });

  it("hides a food that left the file, once, and touches no other", async () => {
    const { run, stored, manager } = table();
    await run(true);

    await expect(run(false, [toast])).resolves.toEqual({ added: 0, changed: [], hidden: ["SHOP:onigiri-salmon"], same: 1 });
    expect(manager.update).not.toHaveBeenCalled();
    await expect(run(true, [toast])).resolves.toEqual({ added: 0, changed: [], hidden: ["SHOP:onigiri-salmon"], same: 1 });
    await expect(run(true, [toast])).resolves.toEqual({ added: 0, changed: [], hidden: [], same: 1 });

    expect(manager.update.mock.calls).toEqual([[FoodNutritionEntity, "4", { delFlag: true }]]);
    expect(stored).toHaveLength(5);
    expect(stored[3]).toMatchObject({ sourceCode: "SHOP:onigiri-salmon", delFlag: true });
    expect(stored.slice(0, 3)).toEqual(OTHERS);
  });

  it("shows it again under the same id when it returns", async () => {
    const { run, stored } = table();
    await run(true);
    await run(true, [toast]);

    await expect(run(true)).resolves.toEqual({ added: 0, changed: ["SHOP:onigiri-salmon"], hidden: [], same: 1 });

    expect(stored[3]).toMatchObject({ id: "4", sourceCode: "SHOP:onigiri-salmon", delFlag: false });
    expect(stored).toHaveLength(5);
  });
});
