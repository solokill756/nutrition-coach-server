import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { getMetadataArgsStorage } from "typeorm";
import { visibleFoodSql } from "../food-labels/visibility";
import { AuthService } from "./auth.service";
import { eraseUserData } from "./erase-user-data";

/**
 * Runs the real statements on an in-memory SQLite database whose tables come from the entity classes and from
 * the CREATE TABLE statements in the sources. A table added later is therefore part of these tests at once.
 */
const SRC = join(__dirname, "..");
const sources = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
  .map((file) => join(SRC, file));

function readTables(): Map<string, string[]> {
  const tables = new Map<string, string[]>();
  const add = (table: string, columns: string[]) =>
    tables.set(table, [...new Set([...(tables.get(table) ?? []), ...columns])]);

  sources.filter((file) => file.endsWith(".entity.ts")).forEach((file) => require(file));
  const storage = getMetadataArgsStorage();
  for (const { target, name } of storage.tables) {
    const own = storage.columns.filter((column) => column.target === target);
    add(name!, own.map((column) => column.options.name ?? column.propertyName));
  }
  for (const file of sources) {
    const created = readFileSync(file, "utf8").matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)" \(([\s\S]*?)\n\s*\)`/g);
    for (const [, table, body] of created) {
      add(table, [...body.matchAll(/(?:^|,)\s*"(\w+)"\s+[a-z]/gm)].map(([, column]) => column));
    }
  }
  return tables;
}

const TABLES = readTables();
const USER_TABLES = [...TABLES].filter(([, columns]) => columns.includes("UserId")).map(([table]) => table);

/** Stricter than production, so that a parent deleted before its child fails here. */
const PARENTS: Record<string, string> = {
  UserId: "AppUser", FoodId: "Food", ExerciseId: "Exercise", MealId: "Meal", RecipeId: "Recipe",
};

type Row = Record<string, unknown>;
const ANNA = 1;
const BINH = 2;
/** A food, exercise, meal and recipe of nobody, for rows whose parent does not matter. */
const SHARED = 900;

function openDatabase() {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db: DatabaseSync = new DatabaseSync(":memory:");
  // The two Postgres functions the statements use.
  db.function("substring", (text, pattern) => {
    const match = text === null ? null : new RegExp(String(pattern)).exec(String(text));
    return match ? match[1] : null;
  });
  const missing = new Set<string>();
  db.function("to_regclass", (name) => (missing.has(String(name)) ? null : name));

  for (const [table, columns] of TABLES) {
    const definitions = columns.map((column) => {
      if (column === "Id") return `"Id" INTEGER PRIMARY KEY`;
      if (!PARENTS[column]) return `"${column}"`;
      return `"${column}" REFERENCES "${PARENTS[column]}"("Id") ${table === "FoodLabel" ? "ON DELETE CASCADE" : ""}`;
    });
    db.exec(`CREATE TABLE "${table}" (${definitions.join(", ")})`);
  }
  db.exec(`CREATE TABLE food_embeddings (food_id REFERENCES "Food"("Id") ON DELETE CASCADE)`);

  const statements: string[] = [];
  let failOn: RegExp | undefined;
  const run = (sql: string, parameters: unknown[] = []): Row[] => {
    statements.push(sql);
    if (failOn?.test(sql)) throw new Error("connection lost");
    const portable = sql.replace(/\bFOR UPDATE\b/, "").replace(/\$(\d+)/g, "?$1");
    return db.prepare(portable).all(...(parameters as number[])).map((row) => ({ ...row }));
  };
  const manager = {
    query: async (sql: string, parameters?: unknown[]) => run(sql, parameters),
    findOne: async (_entity: unknown, { where }: { where: { id: number } }) =>
      run(`SELECT * FROM "AppUser" WHERE "Id" = $1 AND NOT "DelFlag"`, [where.id])[0] ?? null,
    transaction: async (work: (manager: unknown) => Promise<unknown>) => {
      db.exec("BEGIN");
      try {
        const result = await work(manager);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };

  let nextId = 1000;
  /** Columns that are not given get a visible filler, so that a forgotten one is seen. */
  const insert = (table: string, values: Row): number => {
    const columns = TABLES.get(table)!;
    const id = Number(values.Id ?? nextId++);
    const row = columns.map((column) => {
      if (column in values) return values[column];
      if (column === "Id") return id;
      if (column === "DelFlag") return 0;
      return PARENTS[column] ? SHARED : `${table}.${column}`;
    });
    db.prepare(`INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${columns.map(() => "?")})`)
      .run(...(row as number[]));
    return id;
  };
  const rows = (table: string) => run(`SELECT * FROM "${table}"`);
  const dump = () => Object.fromEntries([...TABLES.keys(), "food_embeddings"].map((table) => [table, rows(table)]));

  insert("AppUser", { Id: SHARED });
  insert("AppUser", { Id: ANNA, Email: "anna@example.com" });
  insert("AppUser", { Id: BINH, Email: "binh@example.com" });
  insert("Food", { Id: SHARED, UserId: null });
  insert("Exercise", { Id: SHARED, UserId: null });
  insert("Meal", { Id: SHARED });
  insert("Recipe", { Id: SHARED });

  return {
    manager: manager as never, insert, rows, dump, statements, run, missing,
    failOn: (pattern: RegExp) => { failOn = pattern; },
    erase: (userId: number) => eraseUserData(manager as never, userId),
  };
}

const ingredient = (foodId: number) => JSON.stringify({ foodId, name: "x", quantity: 1 });

describe("eraseUserData", () => {
  it("knows the tables that hold personal rows", () => {
    // Guards the reading of the sources itself: an empty list would make the next test pass for nothing.
    expect(USER_TABLES).toEqual(expect.arrayContaining([
      "LogFood", "LogFoodCopy", "ExerciseLog", "WaterLog", "Weight", "DailyDiaryStatus", "DailyNutritionSummary",
      "UserGoal", "UserHealthCondition", "UserNutritionalThreshold", "UserStapleFood", "UserNotification",
      "UserExternalAccount", "UserSession", "FridgeManualPlanGeneration", "FoodLabelRead", "Meal", "Recipe",
      "Food", "Exercise", "Advice", "AdviceAiCall", "AdviceConsent",
    ]));
  });

  // A new table with a UserId column fails here until eraseUserData handles it.
  it.each(USER_TABLES)("deletes the person's rows of %s and nobody else's", async (table) => {
    const db = openDatabase();
    db.insert(table, { UserId: ANNA });
    db.insert(table, { UserId: BINH });
    const others = db.rows(table).filter((row) => row.UserId !== ANNA);

    await db.erase(ANNA);

    expect(db.rows(table)).toEqual(others);
  });

  it("deletes the contents of the person's meals and recipes and keeps those of other people", async () => {
    const db = openDatabase();
    for (const UserId of [ANNA, BINH]) {
      const MealId = db.insert("Meal", { UserId });
      const RecipeId = db.insert("Recipe", { UserId });
      db.insert("MealFood", { MealId, Unit: `of ${UserId}` });
      db.insert("RecipeIngredient", { RecipeId, QuantityRaw: `of ${UserId}` });
      db.insert("RecipeStep", { RecipeId, Instruction: `of ${UserId}` });
    }

    await db.erase(ANNA);

    expect(db.rows("MealFood").map((row) => row.Unit)).toEqual(["of 2"]);
    expect(db.rows("RecipeIngredient").map((row) => row.QuantityRaw)).toEqual(["of 2"]);
    expect(db.rows("RecipeStep").map((row) => row.Instruction)).toEqual(["of 2"]);
  });

  it("deletes foods only the person used, with their label and embedding", async () => {
    const db = openDatabase();
    const FoodId = db.insert("Food", { UserId: ANNA });
    db.insert("FoodLabel", { FoodId });
    db.run(`INSERT INTO food_embeddings VALUES ($1)`, [FoodId]);
    const MealId = db.insert("Meal", { UserId: ANNA });
    const RecipeId = db.insert("Recipe", { UserId: ANNA, Source: `{"selectedFoodIds":[${FoodId}]}` });
    db.insert("LogFood", { UserId: ANNA, FoodId, MealId, RecipeId });
    db.insert("MealFood", { MealId, FoodId });
    db.insert("RecipeIngredient", { RecipeId, QuantityRaw: ingredient(FoodId) });
    db.insert("UserStapleFood", { UserId: ANNA, FoodId });

    await db.erase(ANNA);

    expect(db.rows("Food").map((row) => row.Id)).toEqual([SHARED]);
    expect(db.rows("FoodLabel")).toEqual([]);
    expect(db.rows("food_embeddings")).toEqual([]);
  });

  type Use = (db: ReturnType<typeof openDatabase>, FoodId: number) => void;
  const uses: [string, Use][] = [
    ["diary", (db, FoodId) => db.insert("LogFood", { UserId: BINH, FoodId })],
    ["deleted diary entry", (db, FoodId) => db.insert("LogFood", { UserId: BINH, FoodId, DelFlag: 1 })],
    ["deleted meal", (db, FoodId) =>
      db.insert("MealFood", { FoodId, MealId: db.insert("Meal", { UserId: BINH, DelFlag: 1 }) })],
    ["staple foods", (db, FoodId) => db.insert("UserStapleFood", { UserId: BINH, FoodId })],
    ["recipe", (db, FoodId) => db.insert("RecipeIngredient", {
      RecipeId: db.insert("Recipe", { UserId: BINH }), QuantityRaw: ingredient(FoodId),
    })],
    ["recipe written with spaces and a text id", (db, FoodId) => db.insert("RecipeIngredient", {
      RecipeId: db.insert("Recipe", { UserId: BINH }), QuantityRaw: `{"name": "x", "foodId": "${FoodId}"}`,
    })],
    ["fridge plan", (db, FoodId) =>
      db.insert("Recipe", { UserId: BINH, Source: `{"a":1,"selectedFoodIds":[7, ${FoodId},8],"b":2}` })],
  ];

  it.each(uses)("keeps a scanned food in another person's %s, without an owner and still hidden", async (_name, use) => {
    const db = openDatabase();
    const FoodId = db.insert("Food", { UserId: ANNA });
    db.insert("FoodLabel", { FoodId });
    use(db, FoodId);
    const before = db.dump();

    await db.erase(ANNA);

    const ownerless = before.Food.map((row) => (row.Id === FoodId ? { ...row, UserId: null } : row));
    expect(db.dump()).toEqual({ ...before, AppUser: expect.anything(), Food: ownerless });
    const found = db.run(`SELECT f."Id" FROM "Food" f WHERE ${visibleFoodSql("f", "$1")}`, [BINH]);
    expect(found).toEqual([{ Id: SHARED }]);
  });

  it("does not mistake a longer id, or a number elsewhere in a recipe, for the food", async () => {
    const db = openDatabase();
    db.insert("Food", { Id: 12, UserId: ANNA });
    const RecipeId = db.insert("Recipe", {
      UserId: BINH, Source: `{"selectedFoodIds":[112,120],"warnings":["1, 12, 3"],"score":12}`,
    });
    db.insert("RecipeIngredient", { RecipeId, QuantityRaw: `{"foodId":120,"quantity":12}` });
    db.insert("RecipeIngredient", { RecipeId, QuantityRaw: `{"foodId":null,"quantity":12}` });

    await db.erase(ANNA);

    expect(db.rows("Food").map((row) => row.Id)).toEqual([SHARED]);
  });

  it("keeps an exercise in another person's log without an owner and deletes the rest", async () => {
    const db = openDatabase();
    const used = db.insert("Exercise", { UserId: ANNA });
    const unused = db.insert("Exercise", { UserId: ANNA });
    db.insert("ExerciseLog", { UserId: BINH, ExerciseId: used, DelFlag: 1 });
    db.insert("ExerciseLog", { UserId: ANNA, ExerciseId: unused });

    await db.erase(ANNA);

    expect(db.rows("Exercise").map(({ Id, UserId }) => [Id, UserId])).toEqual([[SHARED, null], [used, null]]);
    expect(db.rows("ExerciseLog")).toHaveLength(1);
  });

  it("clears another person's link to a deleted meal or recipe and nothing else in the entry", async () => {
    const db = openDatabase();
    const MealId = db.insert("Meal", { UserId: ANNA });
    const RecipeId = db.insert("Recipe", { UserId: ANNA });
    db.insert("LogFood", { UserId: BINH, FoodId: null, MealId });
    db.insert("LogFood", { UserId: BINH, FoodId: null, RecipeId });
    const [fromMeal, fromRecipe] = db.rows("LogFood");

    await db.erase(ANNA);

    expect(db.rows("LogFood")).toEqual([{ ...fromMeal, MealId: null }, { ...fromRecipe, RecipeId: null }]);
  });

  it("leaves an empty account row", async () => {
    const db = openDatabase();
    const untouched = db.rows("AppUser").filter((row) => row.Id !== ANNA);

    await db.erase(ANNA);

    const [account, ...others] = db.rows("AppUser").sort((a, b) => Number(a.Id) - Number(b.Id));
    expect(others).toEqual(untouched.sort((a, b) => Number(a.Id) - Number(b.Id)));
    const empty = Object.fromEntries(TABLES.get("AppUser")!.map((column) => [column, null]));
    // A new personal column of AppUser fails here until it is cleared too.
    expect(account).toEqual({
      ...empty, Id: ANNA, DisplayName: "Deleted user", DelFlag: 1, Status: 0, Role: "user", IsProfileComplete: 0,
      FitnessLevel: "beginner", LoginAttemptCount: 0, CreatedAt: "AppUser.CreatedAt", UpdatedAt: expect.any(String),
    });
    expect(account.UpdatedAt).not.toBe("AppUser.UpdatedAt");
  });

  it("locks what others may refer to before it looks at who uses it", async () => {
    const db = openDatabase();
    await db.erase(ANNA);
    const written = db.statements.filter((sql) => /^\s*(DELETE|UPDATE)|FOR UPDATE/.test(sql));
    expect(written.slice(0, 4)).toEqual(["Food", "Exercise", "Meal", "Recipe"].map(
      (table) => `SELECT "Id" FROM "${table}" WHERE "UserId" = $1 ORDER BY "Id" FOR UPDATE`,
    ));
  });

  it("can run again", async () => {
    const db = openDatabase();
    db.insert("LogFood", { UserId: BINH, FoodId: db.insert("Food", { UserId: ANNA }) });
    await db.erase(ANNA);
    const first = db.dump();
    await db.erase(ANNA);
    expect(db.dump()).toEqual({ ...first, AppUser: expect.anything() });
  });

  it("works on a database without the two tables no code uses", async () => {
    const db = openDatabase();
    for (const table of ["DailyNutritionSummary", "FridgeManualPlanGeneration"]) {
      db.run(`DROP TABLE "${table}"`);
      db.missing.add(`"${table}"`);
    }
    await expect(db.erase(ANNA)).resolves.toBeUndefined();
  });

  it.each([0, -1, 1.5, NaN, "1" as never])("refuses the user id %p before any statement", async (userId) => {
    const db = openDatabase();
    const before = db.statements.length;
    await expect(db.erase(userId)).rejects.toThrow("user id");
    expect(db.statements).toHaveLength(before);
  });
});

describe("AuthService.deleteOwnAccount in the database", () => {
  function build() {
    const db = openDatabase();
    const FoodId = db.insert("Food", { UserId: ANNA });
    db.insert("LogFood", { UserId: ANNA, FoodId });
    db.insert("Advice", { UserId: ANNA });
    db.insert("UserSession", { UserId: ANNA });
    const unused = {} as never;
    const service = new AuthService(
      { get: () => undefined } as never, unused, unused, unused, unused, { manager: db.manager } as never,
      unused, unused, unused, unused, unused, unused, unused, unused,
    );
    return { db, service };
  }

  it("deletes everything once and refuses a second call", async () => {
    const { db, service } = build();
    await expect(service.deleteOwnAccount(ANNA)).resolves.toEqual({ success: true });
    for (const table of USER_TABLES) expect(db.rows(table).filter((row) => row.UserId === ANNA)).toEqual([]);
    const after = db.dump();

    await expect(service.deleteOwnAccount(ANNA)).rejects.toMatchObject({ status: 401 });
    expect(db.dump()).toEqual(after);
  });

  // The first, a middle and the last statement.
  it.each([/FOR UPDATE/, /DELETE FROM "Food"/, /UPDATE "AppUser"/])(
    "deletes nothing when %p fails, so the person can try again", async (statement) => {
      const { db, service } = build();
      const before = db.dump();
      db.failOn(statement);
      await expect(service.deleteOwnAccount(ANNA)).rejects.toThrow("connection lost");
      expect(db.dump()).toEqual(before);

      db.failOn(/^never$/);
      await expect(service.deleteOwnAccount(ANNA)).resolves.toEqual({ success: true });
    },
  );
});
