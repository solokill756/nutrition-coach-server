import { fromMext } from "./combine";
import type { SimpleItem } from "./types";

const toast: SimpleItem = {
  code: "SHOP:toast",
  name: { vi: "Bánh mì gối", ja: "食パン", en: "Sliced bread" },
  portion: { vi: "2 lát", ja: "2枚", en: "2 slices" },
  role: "starch", style: "bread", meals: ["breakfast"], hasVegetables: false, maxServings: 1,
  mext: "01026", grams: 120, addedOn: "2026-12-30",
};

describe("fromMext", () => {
  it("scales a food of the table to its portion", () => {
    expect(fromMext(toast)).toMatchObject({ portionGrams: 120, sources: [{ ref: "MEXT:01026", readOn: "2026-12-30" }],
      nutrients: { calories: 298, proteinG: 10.7, fatG: 4.9, carbsG: 55.7, saltG: 1.43, saturatedFatG: 1.8 } });
  });

  it("rounds only at the end: energy and grams whole, salt to two decimals, the rest to one", () => {
    // Per 100 g: 248 kcal, 8.9 g, 4.1 g, 46.4 g, 470 mg of sodium and 1.5 g.
    expect(fromMext({ ...toast, grams: 150.5 })).toMatchObject({ portionGrams: 151,
      nutrients: { calories: 373, proteinG: 13.4, fatG: 6.2, carbsG: 69.8, saltG: 1.8, saturatedFatG: 2.3 } });
    // 4.1 * 1.5 is a little less than 6.15 to a computer.
    expect(fromMext({ ...toast, grams: 150 }).nutrients).toMatchObject({ proteinG: 13.4, fatG: 6.2 });
  });

  it("takes allergens and potassium from the name, and nothing else of the input", () => {
    const { mext, grams, addedOn, ...described } = toast;
    expect(fromMext(toast)).toStrictEqual({
      ...described,
      portionGrams: 120,
      nutrients: expect.any(Object),
      allergens: ["barley_rye", "milk", "soy", "wheat"],
      highPotassium: false,
      sources: expect.any(Array),
    });
    expect(fromMext({ ...toast, name: { ...toast.name, vi: "Bánh chuối" } }).highPotassium).toBe(true);
  });

  const neutral: SimpleItem = { ...toast, name: { vi: "Món ăn kèm", ja: "惣菜", en: "Side dish" } };

  it("takes allergens and potassium from the names of the table too", () => {
    // 18018 is the potato croquette: the item's own names tell nothing of it.
    const made = fromMext({ ...neutral, mext: "18018" });
    expect(made.allergens).toContain("egg");
    expect(made.highPotassium).toBe(true);
  });

  it("joins them with what the item's names tell", () => {
    const item: SimpleItem = { ...neutral, name: { ...neutral.name, ja: "海老の惣菜" }, mext: "01026" };
    expect(fromMext(item).allergens).toEqual(["barley_rye", "milk", "shrimp", "soy", "wheat"]);
  });

  it("finds potassium in the table names of the banana only, among the foods of the simple items", () => {
    const codes = [
      "01093", "01088", "01085", "01026", "01034", "04032", "04033", "06403", "06312", "06183", "06264", "06180",
      "07107", "07176", "07027", "07097", "07054", "13025", "13053", "13005", "04053",
    ];
    expect(codes.filter((mext) => fromMext({ ...neutral, mext }).highPotassium)).toEqual(["07107"]);
  });

  it("adds what was written by hand to what the names tell", () => {
    const natto: SimpleItem = {
      ...toast, code: "SHOP:natto", name: { vi: "Natto", ja: "納豆", en: "Natto" }, style: "other", role: "protein",
      mext: "04046", grams: 40, contains: ["soy", "wheat", "fish"],
    };
    // The names of natto tell of soy only.
    expect(fromMext({ ...natto, contains: undefined }).allergens).toEqual(["soy"]);
    expect(fromMext(natto).allergens).toEqual(["fish", "soy", "wheat"]);
    // An empty list takes nothing away.
    expect(fromMext({ ...toast, contains: [] }).allergens).toEqual(["barley_rye", "milk", "soy", "wheat"]);
  });

  it("marks a dish that often has potatoes, and keeps both notes out of the item", () => {
    const made = fromMext({ ...toast, contains: ["egg"], mayHavePotassiumFood: true });
    expect(made.highPotassium).toBe(true);
    expect(made).not.toHaveProperty("contains");
    expect(made).not.toHaveProperty("mayHavePotassiumFood");
  });

  it("leaves the saturated fat unknown when the table has none", () => {
    // 01209, a croissant, has no saturated fat in the table.
    expect(fromMext({ ...toast, mext: "01209" }).nutrients.saturatedFatG).toBeNull();
  });

  it("refuses a code that the table does not have", () => {
    expect(() => fromMext({ ...toast, mext: "99999" })).toThrow("SHOP:toast: no MEXT food 99999");
  });
});
