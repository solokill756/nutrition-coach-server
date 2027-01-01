import { Like } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { MEXT_FOODS } from "../../meal-planning/mext-foods/mext-foods";
import { good, toast } from "./__fixtures__/shop-items.fixture";
import { importShopFoods } from "./import";
import { toShopFoodRow } from "./shop-food-row";
import { SHOP_ITEMS } from "./shop-items";
import { SIMPLE_ITEMS } from "./simple-items";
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
      calories: 298, protein: 10.7, fat: 4.9, carbs: 55.7, sodium: expect.any(Number), saturatedFat: 1.8,
      servingSize: 1, servingUnit: "serving", servingsPerContainer: 1,
      isIngredient: false, isVerified: true, delFlag: false,
      userId: null, category: null, fdcId: null,
      // 120 g of the food 01026.
      fiber: 5.04, cholesterol: 0, sugars: 6.36, potassium: 103.2, calcium: 26.4, iron: 0.6, magnesium: 21.6,
      phosphorus: 80.4, zinc: 0.6, vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.48, vitaminK: 0, vitaminB6: 0.036,
      vitaminB12: 0, folateDfe: 36,
    });
  });
});

/** The row of a listed food, by the end of its code. */
const rowOf = (name: string) => toShopFoodRow(SHOP_ITEMS.find((item) => item.code === `SHOP:${name}`)!);

describe("the nutrients that the list does not have", () => {
  // Worked out by hand from the figures per 100 g in the table.
  it.each([
    ["boiled-egg", "50 g", { cholesterol: 190, potassium: 65, vitaminD: 1.25, vitaminB12: 0.5, vitaminA: 85, fiber: 0 }],
    ["banana", "100 g", { potassium: 360, fiber: 1.1, sugars: 15.5, vitaminC: 16, cholesterol: 0 }],
    ["brown-rice", "160 g", { fiber: 2.24, potassium: 152, magnesium: 78.4, iron: 0.96, vitaminB6: 0.336 }],
  ])("has those of %s, %s", (name, _grams, figures) => expect(rowOf(name)).toMatchObject(figures));

  it("leaves unknown what the table did not measure", () => {
    expect(rowOf("cut-cabbage")).toMatchObject({ cholesterol: null, vitaminD: null, vitaminB12: null, potassium: 150, fiber: 1.9 });
    expect(rowOf("fried-rice")).toMatchObject({ cholesterol: null, fiber: 3.23 });
  });

  it("writes a fibre that was not measured as 0, like the rows of the table, as the column cannot be empty", () => {
    const oil = { ...good, sources: [{ ref: "MEXT:14032", readOn: "2026-12-30" }] };
    expect(MEXT_FOODS.find(({ code }) => code === "14032")!.fiber).toBeNull();
    expect(toShopFoodRow(oil).fiber).toBe(0);
  });

  it("is never null or 0 in any of the 55 foods unless the table says so", () => {
    const onList = ["calories", "protein", "fat", "carbs", "sodium", "salt", "saturatedFat"];
    const notFigures = ["code", "group", "nameVi", "nameJa", "original", "also"];
    for (const { code, mext, grams } of SIMPLE_ITEMS) {
      const food = MEXT_FOODS.find((candidate) => candidate.code === mext)!;
      const row = rowOf(code.replace("SHOP:", ""));
      const figures = Object.entries(food).filter(([name]) => ![...onList, ...notFigures].includes(name)) as [
        keyof typeof row & keyof typeof food, number | null,
      ][];
      expect(figures).toHaveLength(17);
      for (const [name, per100g] of figures) {
        const where = `${code} ${name}`;
        if (!per100g) expect([where, row[name]]).toEqual([where, per100g]);
        else {
          expect([where, Number(row[name]) > 0]).toEqual([where, true]);
          expect(row[name]).toBeCloseTo((per100g * grams) / 100, 4);
        }
      }
    }
  });

  it.each([
    ["none", []],
    ["a label", [{ ref: "https://example.com/a", readOn: "2026-12-30" }]],
  ])("refuses a food without a food of the table: %s", (_, sources) =>
    expect(() => toShopFoodRow({ ...good, sources })).toThrow("SHOP:onigiri-salmon: no MEXT food"));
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

  it("repairs the foods stored before they had all nutrients, once", async () => {
    const { run, stored } = table();
    const unknown = { fiber: 0, cholesterol: null, sugars: null, potassium: null, calcium: null, iron: null, magnesium: null,
      phosphorus: null, zinc: null, vitaminA: null, vitaminC: null, vitaminD: null, vitaminE: null, vitaminK: null,
      vitaminB6: null, vitaminB12: null, folateDfe: null };
    await run(true);
    for (const row of stored.slice(3)) Object.assign(row, unknown);

    await expect(run(true)).resolves
      .toEqual({ added: 0, changed: ["SHOP:onigiri-salmon", "SHOP:toast"], hidden: [], same: 0 });

    expect(stored).toHaveLength(5);
    expect(stored[4]).toEqual({ id: "5", ...toShopFoodRow(toast) });
    expect(stored[4]).toMatchObject({ potassium: 103.2, fiber: 5.04 });
    await expect(run(true)).resolves.toEqual({ added: 0, changed: [], hidden: [], same: 2 });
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
