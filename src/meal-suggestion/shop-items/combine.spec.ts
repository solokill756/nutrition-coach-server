import { fromLabels, fromMext } from "./combine";
import type { PackagedItem, ProductReading, SimpleItem } from "./types";

const readingA: ProductReading = {
  product: "A", ref: "https://example.com/a", readOn: "2026-12-29", basis: "portion", grams: 110,
  calories: 180, proteinG: 5, fatG: 2, carbsG: 36, saltG: 1.0, saturatedFatG: null,
  allergensFrom: "ingredients", allergens: ["fish"], potassiumFood: false,
};
const readingB: ProductReading = {
  product: "B", ref: "PHOTO:b", readOn: "2026-12-30", basis: "portion", grams: null,
  calories: 200, proteinG: 6, fatG: 3, carbsG: 38, saltG: 1.3, saturatedFatG: 0.5,
  allergensFrom: "ingredients", allergens: ["soy"], potassiumFood: false,
};
const onigiri: PackagedItem = {
  code: "SHOP:onigiri-salmon",
  name: { vi: "Cơm nắm cá hồi", ja: "鮭おにぎり", en: "Salmon rice ball" },
  portion: { vi: "1 cái", ja: "1個", en: "1 piece" },
  role: "starch", style: "rice", meals: ["breakfast", "lunch"], hasVegetables: false, maxServings: 2,
  readings: [readingA, readingB],
};
const toast: SimpleItem = {
  code: "SHOP:toast",
  name: { vi: "Bánh mì gối", ja: "食パン", en: "Sliced bread" },
  portion: { vi: "2 lát", ja: "2枚", en: "2 slices" },
  role: "starch", style: "bread", meals: ["breakfast"], hasVegetables: false, maxServings: 1,
  mext: "01026", grams: 120, addedOn: "2026-12-30",
};

const withReadings = (...readings: ProductReading[]): PackagedItem => ({ ...onigiri, readings });

describe("fromLabels", () => {
  it("averages the energy and keeps the saltiest label and every allergen", () => {
    expect(fromLabels(onigiri)).toMatchObject({ portionGrams: 110, allergens: ["fish", "soy"], highPotassium: false,
      nutrients: { calories: 190, proteinG: 5.5, fatG: 2.5, carbsG: 37, saltG: 1.3, saturatedFatG: null } });
  });

  it("describes the item and names every label as a source, and nothing else", () => {
    const { readings, ...described } = onigiri;
    expect(fromLabels(onigiri)).toStrictEqual({
      ...described,
      portionGrams: 110,
      nutrients: expect.any(Object),
      allergens: ["fish", "soy"],
      highPotassium: false,
      sources: [{ ref: "https://example.com/a", readOn: "2026-12-29" }, { ref: "PHOTO:b", readOn: "2026-12-30" }],
    });
  });

  it("rounds only at the end: energy and grams whole, salt to two decimals, the rest to one", () => {
    const item = withReadings(
      { ...readingA, grams: 100, calories: 100, proteinG: 2.1, fatG: 1.04, carbsG: 10.04, saltG: 1.234, saturatedFatG: 0.55 },
      { ...readingB, grams: 101, calories: 101, proteinG: 2.2, fatG: 1.05, carbsG: 10.08, saltG: 1.236, saturatedFatG: 0.64 },
    );
    expect(fromLabels(item)).toMatchObject({ portionGrams: 101,
      nutrients: { calories: 101, proteinG: 2.2, fatG: 1, carbsG: 10.1, saltG: 1.24, saturatedFatG: 0.6 } });
  });

  it("keeps the highest saturated fat when every label has it", () => {
    const item = { ...withReadings({ ...readingA, saturatedFatG: 0.9 }, readingB), saturatedFatFrom: "10164" };
    const made = fromLabels(item);
    expect(made.nutrients.saturatedFatG).toBe(0.9);
    expect(made.sources.map((source) => source.ref)).toEqual(["https://example.com/a", "PHOTO:b"]);
  });

  it("turns a label per 100 g into a portion", () => {
    expect(fromLabels(withReadings({ ...readingA, basis: "100g", grams: 120, saturatedFatG: 0.5 }))).toMatchObject({ portionGrams: 120,
      nutrients: { calories: 216, proteinG: 6, fatG: 2.4, carbsG: 43.2, saltG: 1.2, saturatedFatG: 0.6 } });
  });

  it("refuses a label per 100 g without the grams", () => {
    expect(() => fromLabels(withReadings(readingA, { ...readingB, basis: "100g" })))
      .toThrow("SHOP:onigiri-salmon: a reading per 100 g needs the grams");
  });

  it("refuses an item none of whose labels has the grams", () => {
    expect(() => fromLabels(withReadings(readingB))).toThrow("SHOP:onigiri-salmon: no reading has the grams");
  });

  it("counts what the page does not cover as contained", () => {
    const item = withReadings({ ...readingA, allergensFrom: "recommended" }, { ...readingB, allergensFrom: "mandatory" });
    expect(fromLabels(item).allergens).toEqual(["barley_rye", "cashew", "fish", "mollusc", "other_nut", "sesame", "soy"]);
  });

  it("adds no more than the recommended list leaves out", () => {
    const item = { ...withReadings({ ...readingA, allergens: [], allergensFrom: "recommended" }), name: toast.name };
    expect(fromLabels(item).allergens)
      .toEqual(["barley_rye", "fish", "milk", "mollusc", "other_nut", "soy", "wheat"]);
  });

  it("adds what the name tells to what the labels say", () => {
    expect(fromLabels(withReadings({ ...readingA, allergens: ["egg"] })).allergens).toEqual(["egg", "fish"]);
  });

  it("marks a soup whose ingredients were not read as rich in potassium", () => {
    const soup = { ...withReadings({ ...readingA, allergensFrom: "recommended" }), role: "soup" as const };
    expect(fromLabels(soup).highPotassium).toBe(true);
  });

  it.each(["full_meal", "vegetable"] as const)("does the same for a %s with one label not read in full", (role) => {
    const item = { ...withReadings(readingA, { ...readingB, allergensFrom: "mandatory" }), role };
    expect(fromLabels(item).highPotassium).toBe(true);
    expect(fromLabels({ ...item, readings: [readingA, readingB] }).highPotassium).toBe(false);
  });

  it("marks an item as rich in potassium when one label or its name says so", () => {
    expect(fromLabels(withReadings(readingA, { ...readingB, potassiumFood: true })).highPotassium).toBe(true);
    expect(fromLabels({ ...onigiri, name: { ...onigiri.name, en: "Potato rice ball" } }).highPotassium).toBe(true);
  });

  it("takes the saturated fat of the same food from the table, never above the fat", () => {
    const made = fromLabels({ ...onigiri, saturatedFatFrom: "10164" });
    expect(made.nutrients.saturatedFatG).toBe(2.5);
    expect(made.sources).toContainEqual({ ref: "MEXT:10164", readOn: "2026-12-29" });
  });

  it("scales the saturated fat of the table to the portion", () => {
    // 01026 has 1.5 g per 100 g.
    const item = { ...withReadings({ ...readingA, fatG: 8 }), saturatedFatFrom: "01026" };
    expect(fromLabels(item).nutrients.saturatedFatG).toBe(1.7);
  });

  it("leaves the saturated fat unknown, and names no table source, when the table has none", () => {
    const made = fromLabels({ ...onigiri, saturatedFatFrom: "01209" });
    expect(made.nutrients.saturatedFatG).toBeNull();
    expect(made.sources.map((source) => source.ref)).toEqual(["https://example.com/a", "PHOTO:b"]);
  });

  it("refuses a saturated fat code that the table does not have", () => {
    expect(() => fromLabels({ ...onigiri, saturatedFatFrom: "99999" }))
      .toThrow("SHOP:onigiri-salmon: no MEXT food 99999");
  });
});

describe("fromMext", () => {
  it("scales a food of the table to its portion", () => {
    expect(fromMext(toast)).toMatchObject({ portionGrams: 120, sources: [{ ref: "MEXT:01026", readOn: "2026-12-30" }],
      nutrients: { calories: 298, proteinG: 10.7, fatG: 4.9, carbsG: 55.7, saltG: 1.43, saturatedFatG: 1.8 } });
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
