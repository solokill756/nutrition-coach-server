import type { DatabaseSync } from "node:sqlite";
import { hideUsdaFoods, showUsdaFoods } from "./hide-usda-foods";

/** The real statements on an in-memory SQLite database. */
function database() {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db: DatabaseSync = new DatabaseSync(":memory:");
  const tables = () => db.prepare(`SELECT name FROM sqlite_master WHERE name LIKE 'Hidden%'`).all();
  db.function("to_regclass", (_name) => (tables().length > 0 ? "HiddenUsdaFood" : null));
  db.exec(`
    CREATE TABLE "Food" ("Id" INTEGER PRIMARY KEY, food_name, "FdcId", "SourceCode", "DelFlag" DEFAULT false);
    CREATE TABLE "LogFood" ("FoodId");
    CREATE TABLE "MealFood" ("FoodId");
    INSERT INTO "Food" VALUES
      (1, 'Bananas, raw', 1105314, NULL, false), (2, 'Butter, salted', 173410, NULL, false),
      (3, 'Salt, table', 173468, NULL, true), (4, 'Phở bò', NULL, NULL, false),
      (5, 'Cơm trắng', NULL, 'MEXT:01088', false), (6, 'Chè', NULL, NULL, true);
    INSERT INTO "LogFood" VALUES (1), (1), (4);
    INSERT INTO "MealFood" VALUES (2), (1);
  `);
  const manager: any = {
    query: async (sql: string) => {
      const portable = sql.replace("timestamptz NOT NULL DEFAULT now()", "text").replace(/::int/g, "");
      return db.prepare(portable).all().map((row) => ({ ...row }));
    },
  };
  const foods = () => db.prepare(`SELECT * FROM "Food" ORDER BY "Id"`).all().map((row) => ({ ...row }));
  const hidden = () => foods().filter((food) => food.DelFlag).map((food) => food.Id);
  return { db, manager, foods, hidden, tables };
}

describe("hideUsdaFoods", () => {
  it("only counts without apply", async () => {
    const { manager, hidden, tables } = database();
    await expect(hideUsdaFoods(manager, false)).resolves.toEqual({ foods: 2, inDiary: 1, inMeals: 2 });
    expect(hidden()).toEqual([3, 6]);
    expect(tables()).toEqual([]);
  });

  it("hides the USDA foods and no other, and deletes none", async () => {
    const { manager, hidden, foods } = database();
    await hideUsdaFoods(manager, true);
    expect(hidden()).toEqual([1, 2, 3, 6]);
    expect(foods()).toHaveLength(6);
    await expect(hideUsdaFoods(manager, true)).resolves.toEqual({ foods: 0, inDiary: 0, inMeals: 0 });
  });

  it("shows exactly the foods it hid again", async () => {
    const { manager, foods } = database();
    const before = foods();
    await hideUsdaFoods(manager, true);

    await expect(showUsdaFoods(manager, false)).resolves.toEqual({ foods: 2 });
    expect(foods()).not.toEqual(before);
    await expect(showUsdaFoods(manager, true)).resolves.toEqual({ foods: 2 });

    expect(foods()).toEqual(before);
    await expect(showUsdaFoods(manager, true)).resolves.toEqual({ foods: 0 });
  });

  it("remembers every food it hides, also one that is added while it runs", async () => {
    const { db, manager, foods } = database();
    const query = manager.query;
    manager.query = async (sql: string) => {
      if (sql.startsWith("UPDATE")) db.exec(`INSERT INTO "Food" VALUES (7, 'Kale, raw', 168421, NULL, false)`);
      return query(sql);
    };
    await hideUsdaFoods(manager, true);
    manager.query = query;
    await showUsdaFoods(manager, true);
    expect(foods().find((food) => food.Id === 7)?.DelFlag).toBe(0);
    expect(foods().filter((food) => food.DelFlag).map((food) => food.Id)).toEqual([3, 6]);
  });

  it("has nothing to show again before anything was hidden", async () => {
    const { manager, hidden } = database();
    await expect(showUsdaFoods(manager, true)).resolves.toEqual({ foods: 0 });
    expect(hidden()).toEqual([3, 6]);
  });

  it("shows a food of the first run and one of the second again", async () => {
    const { db, manager, hidden } = database();
    await hideUsdaFoods(manager, true);
    db.exec(`INSERT INTO "Food" VALUES (7, 'Kale, raw', 168421, NULL, false)`);
    await expect(hideUsdaFoods(manager, true)).resolves.toMatchObject({ foods: 1 });
    await showUsdaFoods(manager, true);
    expect(hidden()).toEqual([3, 6]);
  });
});
