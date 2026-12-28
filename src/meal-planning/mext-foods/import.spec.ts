import { importMextFoods } from "./import";
import { MEXT_FOODS, MextFood } from "./mext-foods";

const FOODS = MEXT_FOODS.slice(0, 3);
const OTHERS = [
  { id: "1", foodName: "Phở bò", sourceCode: null, calories: 420 },
  { id: "2", foodName: "Rice, white", sourceCode: null, fdcId: "169757", calories: 130 },
];

/** The "Food" table with the calls the import makes. Rows keep what the import does not set, as DelFlag. */
function table(rows: any[] = OTHERS) {
  const stored = rows.map((row) => ({ ...row }));
  const manager: any = {
    find: async () => stored.filter((row) => row.sourceCode?.startsWith("MEXT:")),
    insert: jest.fn(async (_entity: unknown, values: any[]) => {
      for (const value of values) stored.push({ delFlag: false, createdAt: new Date(1), updatedAt: new Date(1), ...value, id: String(stored.length + 1) });
    }),
    update: jest.fn(async (_entity: unknown, id: string, values: any) => {
      Object.assign(stored.find((row) => row.id === id)!, values);
    }),
  };
  return { stored, manager, run: (apply: boolean, foods: MextFood[] = FOODS) => importMextFoods(manager, apply, foods) };
}

describe("importMextFoods", () => {
  it("only counts without apply", async () => {
    const { run, manager } = table();
    await expect(run(false)).resolves.toEqual({ added: 3, changed: [], edited: 0, same: 0 });
    expect(manager.insert).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("adds the foods in the order of the file and leaves the others alone", async () => {
    const { run, stored } = table();
    await run(true);
    expect(stored.slice(0, 2)).toEqual(OTHERS);
    expect(stored.slice(2).map((row) => row.sourceCode)).toEqual(FOODS.map(({ code }) => `MEXT:${code}`));
  });

  it("changes nothing the second time", async () => {
    const { run, stored, manager } = table();
    await run(true);
    const before = JSON.stringify(stored);
    await expect(run(true)).resolves.toEqual({ added: 0, changed: [], edited: 0, same: 3 });
    expect(JSON.stringify(stored)).toBe(before);
    expect(manager.update).not.toHaveBeenCalled();
  });

  it("writes a correction of the file to its own food, which stays hidden if it was", async () => {
    const { run, stored } = table();
    await run(true);
    stored[3].delFlag = true;
    const corrected = [FOODS[0], { ...FOODS[1], nameVi: "Cơm lứt", sodium: 2 }, FOODS[2]];

    await expect(run(true, corrected)).resolves.toEqual({ added: 0, changed: [`MEXT:${FOODS[1].code}`], edited: 0, same: 2 });

    expect(stored[3]).toMatchObject({ id: "4", nameVi: "Cơm lứt", sodium: 2, delFlag: true });
    expect(stored).toHaveLength(5);
  });

  it("counts the foods an admin changed since the last import, whose changes the file replaces", async () => {
    const { run, stored } = table();
    await run(true);
    Object.assign(stored[2], { calories: 1, updatedAt: new Date(5) });
    const corrected = [FOODS[0], { ...FOODS[1], sodium: 2 }, FOODS[2]];

    await expect(run(false, corrected)).resolves.toMatchObject({ changed: [`MEXT:${FOODS[0].code}`, `MEXT:${FOODS[1].code}`], edited: 1 });
    await run(true, corrected);
    await expect(run(true)).resolves.toMatchObject({ changed: [`MEXT:${FOODS[1].code}`], edited: 0 });
  });

  it("sends the foods in parts, because a statement takes 65535 values at most", async () => {
    const { run, manager, stored } = table([]);
    await run(true, MEXT_FOODS);
    expect(stored).toHaveLength(MEXT_FOODS.length);
    for (const [, values] of manager.insert.mock.calls) {
      expect(values.length * Object.keys(values[0]).length).toBeLessThan(65535);
    }
  });
});
