import type { DataSource, FindOperator } from "typeorm";
import type { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { foodValuesOf, parseFoodName } from "../food-labels/food-labels.service";
import type { SavedKind, SavedLabel } from "../food-labels/types";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { MAX_READ, MAX_SCANS, pickScanned, SCANNED_DAYS, type ScannedRow, ScannedFoodsService } from "./scanned-foods.service";

const NOW = new Date("2026-12-30T03:00:00Z");
/** 3:00 UTC of a day, unless the time is given. */
const at = (day: string) => new Date(day.includes("T") ? day : `${day}T03:00:00Z`);

const BARCODE = "4901234567894";
const OTHER_BARCODE = "4901930017310";
const SHOP_BARCODE = "2000000000008";

type RowChange = Partial<Omit<ScannedRow, "scannedAt" | "loggedAt">> & { scannedAt?: string; loggedAt?: string };

function row(id: number, { scannedAt = "2026-12-20", loggedAt, ...rest }: RowChange = {}): ScannedRow {
  return {
    id, deleted: false, barcode: null, name: `food ${id}`, hasKind: true, scannedAt: at(scannedAt),
    loggedAt: loggedAt ? at(loggedAt) : null, ...rest,
  };
}

describe("pickScanned", () => {
  const pick = (...rows: ScannedRow[]) => pickScanned(rows, NOW);

  it("keeps foods scanned or logged within 90 days", () => {
    expect(SCANNED_DAYS).toBe(90);
    expect(pick(row(1, { scannedAt: "2026-10-01T03:00:00Z" }))).toEqual([1]);
    expect(pick(row(1, { scannedAt: "2026-10-01T02:59:00Z" }))).toEqual([]);
    expect(pick(row(1, { scannedAt: "2026-05-01", loggedAt: "2026-12-29" }))).toEqual([1]);
    expect(pick(row(1, { scannedAt: "2026-12-29", loggedAt: "2026-10-01T02:59:00Z" }))).toEqual([1]);
  });

  it("puts the food used last first", () => {
    const a = row(1, { scannedAt: "2026-12-20" });
    const b = row(2, { scannedAt: "2026-12-01", loggedAt: "2026-12-29" });
    expect(pick(a, b)).toEqual([2, 1]);
    expect(pick(b, a)).toEqual([2, 1]);
  });

  it("puts the larger id first when two were scanned at once", () => {
    expect(pick(row(9), row(10))).toEqual([10, 9]);
    expect(pick(row(9, { name: "same" }), row(10, { name: "same", hasKind: false }))).toEqual([]);
  });

  it.each<[string, RowChange, number[]]>([
    ["has no kind yet", { hasKind: false }, []],
    ["was deleted", { deleted: true }, []],
    ["can be used", {}, [2]],
  ])("lets the newest scan of a product decide when it %s", (_case, change, picked) => {
    const older = { name: "鮭おにぎり", scannedAt: "2026-12-01", loggedAt: "2026-12-29" };
    expect(pick(row(1, older), row(2, { name: "鮭おにぎり", ...change }))).toEqual(picked);
    // The name on a package may change while the barcode stays.
    expect(pick(row(1, { ...older, barcode: BARCODE }), row(2, { barcode: BARCODE, ...change }))).toEqual(picked);
  });

  it("lets a newest scan decide that is too old itself", () => {
    const older = row(1, { name: "same", scannedAt: "2026-05-01", loggedAt: "2026-12-29" });
    expect(pick(older, row(2, { name: "same", scannedAt: "2026-06-01" }))).toEqual([]);
  });

  it("knows a name in another width, case or spacing", () => {
    expect(pick(row(1, { name: "ＢＬＴ　サンド", scannedAt: "2026-12-01" }), row(2, { name: "bltｻﾝﾄﾞ" }))).toEqual([2]);
    expect(pick(row(1, { name: "鮭\u200Bおにぎり", scannedAt: "2026-12-01" }), row(2, { name: "鮭\nおにぎり" }))).toEqual([2]);
  });

  it("keeps two products of one name when their barcodes differ", () => {
    const older = row(1, { name: "same", barcode: BARCODE, scannedAt: "2026-12-01" });
    expect(pick(older, row(2, { name: "same", barcode: OTHER_BARCODE }))).toEqual([2, 1]);
  });

  it("takes one name for one product when a barcode is missing or not a real one", () => {
    for (const barcode of [null, "", "123", SHOP_BARCODE]) {
      expect(pick(row(1, { name: "same", barcode: BARCODE, scannedAt: "2026-12-01" }), row(2, { name: "same", barcode })))
        .toEqual([2]);
      expect(pick(row(1, { name: "same", barcode, scannedAt: "2026-12-01" }), row(2, { name: "same", barcode: BARCODE })))
        .toEqual([2]);
    }
  });

  it("compares with every newer scan, also one that was left out itself", () => {
    const rows = [
      row(1, { name: "same", barcode: BARCODE, scannedAt: "2026-12-01" }),
      row(2, { name: "same", scannedAt: "2026-12-10" }),
      row(3, { name: "same", barcode: OTHER_BARCODE, scannedAt: "2026-12-20" }),
    ];
    expect(pick(...rows)).toEqual([3]);
    const renamed = [
      row(1, { name: "old name", scannedAt: "2026-12-01" }),
      row(2, { name: "old name", barcode: BARCODE, scannedAt: "2026-12-10" }),
      row(3, { name: "new name", barcode: BARCODE, scannedAt: "2026-12-20" }),
    ];
    expect(pick(...renamed)).toEqual([3]);
  });

  it("follows a product from a name to a barcode and on to another name", () => {
    const b = row(1, { name: "old name", barcode: BARCODE, scannedAt: "2026-12-01" });
    const a = row(2, { name: "old name", scannedAt: "2026-12-10" });
    const c = row(3, { name: "new name", barcode: BARCODE, scannedAt: "2026-12-20" });
    expect(pick(b, a, c)).toEqual([3]);
    expect(pick(b, a, { ...c, deleted: true })).toEqual([]);
    expect(pick(b, a, { ...c, hasKind: false })).toEqual([]);
    // Without B nothing tells that A and C are one product.
    expect(pick(a, c)).toEqual([3, 2]);
  });

  it("follows it the other way too, when the newest scan has no barcode", () => {
    const b = row(1, { name: "new name", barcode: BARCODE, scannedAt: "2026-12-01" });
    const a = row(2, { name: "old name", barcode: BARCODE, scannedAt: "2026-12-10" });
    const c = row(3, { name: "new name", scannedAt: "2026-12-20" });
    expect(pick(b, a, c)).toEqual([3]);
    expect(pick(b, a, { ...c, deleted: true })).toEqual([]);
  });

  it("does not take every food without a name for one product", () => {
    const nameless = { name: "　", hasKind: false };
    const rows = [
      row(1, { barcode: BARCODE, scannedAt: "2026-12-01" }), row(2, { scannedAt: "2026-12-02" }),
      row(3, { ...nameless, barcode: OTHER_BARCODE }), row(4, nameless), row(5, { name: "" }),
    ];
    expect(pick(...rows)).toEqual([5, 2, 1]);
    // A barcode still tells which product it is.
    expect(pick(...rows, row(6, { ...nameless, barcode: BARCODE }))).toEqual([5, 2]);
    // A scan without a name or barcode says nothing of a product that another one without a name was.
    expect(pick(row(1, { barcode: BARCODE, scannedAt: "2026-12-01" }),
      row(2, { ...nameless, barcode: BARCODE, scannedAt: "2026-11-01" }), row(3, nameless))).toEqual([1]);
  });

  it("marks the barcodes of a name only once, however many scans have it", () => {
    const withCheckDigit = (digits: string) =>
      digits + ((10 - ([...digits].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10)) % 10);
    const rows = Array.from({ length: 600 }, (_, i) => row(i + 1, {
      name: "same", barcode: i < 300 ? withCheckDigit(`49${1_000_000_000 + i}`) : null,
    }));
    const add = jest.spyOn(Set.prototype, "add");
    const picked = pick(...rows);
    const steps = add.mock.calls.length;
    add.mockRestore();
    expect(picked).toEqual([600]);
    expect(steps).toBeLessThan(3 * rows.length);
  });

  it("does not trust a barcode of a shop", () => {
    const older = row(1, { barcode: SHOP_BARCODE, scannedAt: "2026-12-01" });
    expect(pick(older, row(2, { barcode: SHOP_BARCODE }))).toEqual([2, 1]);
    // The price is in the code, so one bento has many.
    const bento = { name: "幕の内弁当" };
    expect(pick(row(1, { ...bento, barcode: "0212345602980", scannedAt: "2026-12-01" }), row(2, { ...bento, barcode: "0212345603482" })))
      .toEqual([2]);
  });
});

const KIND: SavedKind = { role: "starch", style: "rice", hasVegetables: false, by: "ai" };
const LABEL: SavedLabel = {
  nameJa: "", nameVi: "", nameEn: "", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: 110, amountUnit: "g" },
  nutrients: {
    calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1, sugarsG: null, fiberG: null, saturatedFatG: null,
  },
  estimated: false, ingredientsJa: "塩飯、海苔", ingredientsVi: "", ingredientsEn: "", allergens: [],
  ingredientsComplete: true, ingredientsConfirmed: true,
};
const WITH_EGG: Partial<SavedLabel> = { ingredientsJa: "塩飯、卵、海苔" };
const WITHOUT_SALT: Partial<SavedLabel> = { nutrients: { ...LABEL.nutrients, saltG: null } };

type Saved = { food: FoodNutritionEntity; label: FoodLabelEntity };
type Log = { userId: number; foodId: number; loggedAt: Date; deleted: boolean };
type SavedChange = { userId?: number; scannedAt?: string; label?: Partial<SavedLabel>; foodName?: string };

/** A food as it is saved. Postgres gives a bigint as text. */
function saved(id: number, { userId = 7, scannedAt = "2026-12-20", label: change, foodName }: SavedChange = {}): Saved {
  const label: SavedLabel = { ...LABEL, nameJa: `おひるごはん${id}`, ...change };
  const food = { id: `${id}`, userId: `${userId}`, delFlag: false, ...foodValuesOf(label), foodName: foodName ?? parseFoodName(label) };
  const labelRow = { foodId: `${id}`, barcode: null, source: "ai", label, kind: KIND, scannedAt: at(scannedAt) };
  return { food, label: labelRow } as unknown as Saved;
}

/** What Postgres answers for the kind: without the word "none" in the statement, any stored kind counts. */
const hasKind = (sql: string, kind: { role: string } | null) =>
  (sql.includes(`COALESCE(fl."Kind"->>'role', 'none') <> 'none' AS "hasKind"`) ? (kind?.role ?? "none") !== "none" : kind !== null);

/** A store that applies only the conditions that it is given. */
function build(stored: Saved[], logs: Log[] = []) {
  const query = jest.fn(async (text: string, [userId, second]: [number, Date | number[]]) => {
    const sql = text.replace(/\s+/g, " ");
    const ofPerson = stored.filter(({ food }) => !/f\."UserId" = \$1/.test(sql) || Number(food.userId) === userId);
    if (!sql.includes(`"LogFood"`)) {
      const ids = second as number[];
      return ofPerson
        .filter(({ food }) => !/f\."Id" = ANY\(\$2\)/.test(sql) || ids.includes(Number(food.id)))
        .filter(({ food }) => !/f\."DelFlag" = false/.test(sql) || !food.delFlag)
        .map(({ label }) => label).reverse();
    }
    const [, logSql] = /FROM "LogFood" WHERE (.*?) GROUP BY/.exec(sql)!;
    const limit = /ORDER BY fl\."ScannedAt" DESC, f\."Id" DESC LIMIT (\d+)$/.exec(sql.trim())?.[1];
    const read = limit === undefined ? ofPerson : [...ofPerson]
      .sort((a, b) => b.label.scannedAt.getTime() - a.label.scannedAt.getTime() || Number(b.food.id) - Number(a.food.id))
      .slice(0, Number(limit));
    return read.map(({ food, label }) => {
      const times = logs
        .filter((log) => log.foodId === Number(food.id))
        .filter((log) => !logSql.includes(`"UserId" = $1`) || log.userId === userId)
        .filter((log) => !logSql.includes(`"DelFlag" = false`) || !log.deleted)
        .filter((log) => !logSql.includes(`"LoggedAt" >= $2`) || log.loggedAt >= (second as Date))
        .map((log) => log.loggedAt.getTime());
      return {
        id: food.id, deleted: food.delFlag, barcode: label.barcode, nameJa: label.label?.nameJa ?? null,
        foodName: food.foodName, hasKind: hasKind(sql, label.kind), scannedAt: label.scannedAt,
        loggedAt: times.length > 0 ? new Date(Math.max(...times)) : null,
      };
    });
  });
  const find = jest.fn(async (_entity: unknown, { where }: { where: Record<string, unknown> }) =>
    stored.map(({ food }) => food).filter((food) => Object.entries(where).every(([key, wanted]) => {
      const value = food[key as keyof FoodNutritionEntity];
      if (typeof wanted !== "object") return String(value) === String(wanted);
      return (wanted as FindOperator<number[]>).value.map(String).includes(String(value));
    })));
  const service = new ScannedFoodsService({ query, manager: { find } } as unknown as DataSource);
  const codes = async (userId: number, allergies: string[] = []) =>
    (await service.forUser(userId, allergies, NOW)).map(({ code }) => code);
  return { service, codes, query, find };
}

describe("ScannedFoodsService", () => {
  it("never offers an older scan when the newest one shows the allergen", async () => {
    const older = saved(1, { scannedAt: "2026-12-01", label: { nameJa: "おひるごはん" } });
    const newest = saved(2, { scannedAt: "2026-12-20", label: { nameJa: "おひるごはん", ...WITH_EGG } });
    await expect(build([older]).codes(7, ["Eggs"])).resolves.toEqual(["SCAN:1"]);
    await expect(build([older, newest]).codes(7, ["Eggs"])).resolves.toEqual([]);
    await expect(build([older, newest]).codes(7)).resolves.toEqual(["SCAN:2"]);
  });

  it("asks for the foods of this person only", async () => {
    const { codes, query, find } = build([saved(12), saved(13, { userId: 8 })]);
    await expect(codes(7)).resolves.toEqual(["SCAN:12"]);
    await expect(codes(8)).resolves.toEqual(["SCAN:13"]);

    expect(query.mock.calls.map(([, [userId]]) => userId)).toEqual([7, 7, 8, 8]);
    for (const [sql] of query.mock.calls) expect(sql).toContain(`f."UserId" = $1`);
    expect(find.mock.calls.map(([entity, { where }]) => [entity, where.userId, where.delFlag]))
      .toEqual([[FoodNutritionEntity, 7, false], [FoodNutritionEntity, 8, false]]);
  });

  it("gives every usable food of the 120 used last", async () => {
    expect(MAX_READ).toBe(120);
    const start = at("2026-12-20").getTime();
    const foods = Array.from({ length: 125 }, (_, i) => saved(i + 1, {
      scannedAt: new Date(start - i * 60_000).toISOString(), label: i < 3 ? WITHOUT_SALT : {},
    }));
    const expected = Array.from({ length: 117 }, (_, i) => `SCAN:${i + 4}`);
    await expect(build(foods).codes(7)).resolves.toEqual(expected);
  });

  it("looks at the 1,000 newest scans only", async () => {
    expect(MAX_SCANS).toBe(1000);
    const log = (foodId: number): Log => ({ userId: 7, foodId, loggedAt: at("2026-12-29"), deleted: false });
    const scans = Array.from({ length: MAX_SCANS + 1 }, (_, i) => saved(i + 1));
    // All were scanned at once, so the smallest id is the oldest.
    await expect(build(scans, [log(1), log(2)]).codes(7)).resolves.toEqual(expect.arrayContaining(["SCAN:2"]));
    await expect(build(scans, [log(1), log(2)]).codes(7)).resolves.not.toContain("SCAN:1");
    const { query, codes } = build(scans);
    await codes(7);
    expect(await query.mock.results[0].value).toHaveLength(MAX_SCANS);
  });

  it("takes a food that the person wants no suggestions of as one without a kind", async () => {
    const unwanted = (id: number, change?: SavedChange) => {
      const scan = saved(id, change);
      scan.label.kind = { ...KIND, role: "none" } as unknown as SavedKind;
      return scan;
    };
    const older = saved(1, { scannedAt: "2026-12-01", label: { nameJa: "おひるごはん" } });
    const newest = unwanted(2, { label: { nameJa: "おひるごはん" } });
    await expect(build([older, newest]).codes(7)).resolves.toEqual([]);

    // They do not use up the foods that are read.
    const many = Array.from({ length: MAX_READ }, (_, i) => unwanted(i + 100));
    const { codes, find } = build([...many, older]);
    await expect(codes(7)).resolves.toEqual(["SCAN:1"]);
    expect((find.mock.calls[0][1].where.id as FindOperator<number[]>).value).toEqual([1]);
  });

  it("finds without allergies every food it gave with them", async () => {
    const foods = Array.from({ length: 60 }, (_, i) => saved(i + 1, { label: i % 2 ? WITH_EGG : {} }));
    const { codes } = build(foods);
    const [all, withAllergy] = [await codes(7), await codes(7, ["Eggs"])];
    expect(all).toHaveLength(60);
    expect(withAllergy).toHaveLength(30);
    expect(all).toEqual(expect.arrayContaining(withAllergy));
  });

  it("loses a food the moment it is deleted, and one whose allergy was added later", async () => {
    const food = saved(12, { label: WITH_EGG });
    const { codes } = build([food]);
    await expect(codes(7)).resolves.toEqual(["SCAN:12"]);
    await expect(codes(7, ["Eggs"])).resolves.toEqual([]);
    food.food.delFlag = true;
    await expect(codes(7)).resolves.toEqual([]);
  });

  it("does not give a food that is deleted while it is being read", async () => {
    const [gone, left] = [saved(12), saved(13)];
    const { codes, query, find } = build([gone, left]);
    const readRows = query.getMockImplementation()!;
    query.mockImplementationOnce(async (...args) => {
      const rows = await readRows(...args);
      gone.food.delFlag = true;
      return rows;
    });
    await expect(codes(7)).resolves.toEqual(["SCAN:13"]);

    // Between the food and its label.
    gone.food.delFlag = false;
    query.mockImplementationOnce(readRows).mockImplementationOnce(async (...args) => {
      gone.food.delFlag = true;
      return readRows(...args);
    });
    await expect(codes(7)).resolves.toEqual(["SCAN:13"]);

    // Between the label and its food.
    gone.food.delFlag = false;
    find.mockResolvedValueOnce([left.food]);
    await expect(codes(7)).resolves.toEqual(["SCAN:13"]);
  });

  it("counts only entries that are in the diary of this person", async () => {
    const old = () => saved(12, { scannedAt: "2026-05-01" });
    const log: Log = { userId: 7, foodId: 12, loggedAt: at("2026-12-29"), deleted: false };
    await expect(build([old()], [log]).codes(7)).resolves.toEqual(["SCAN:12"]);
    await expect(build([old()], [{ ...log, userId: 8 }]).codes(7)).resolves.toEqual([]);
    await expect(build([old()], [{ ...log, deleted: true }]).codes(7)).resolves.toEqual([]);

    const { codes, query } = build([old()], [{ ...log, loggedAt: at("2026-10-01T02:59:00Z") }]);
    await expect(codes(7)).resolves.toEqual([]);
    expect(query.mock.calls[0][1]).toEqual([7, at("2026-10-01")]);
  });

  it("tells foods without a Japanese name apart by the name of the food", async () => {
    const noName = { nameJa: "　", nameVi: "Cơm" };
    const scans = [
      saved(1, { scannedAt: "2026-12-01", label: noName, foodName: "Cơm trưa" }),
      saved(2, { scannedAt: "2026-12-10", label: noName, foodName: "Cơm tối" }),
      saved(3, { scannedAt: "2026-12-20", label: noName, foodName: "cơm trưa" }),
    ];
    await expect(build(scans).codes(7)).resolves.toEqual(["SCAN:3", "SCAN:2"]);
  });

  it("keeps the other foods when one cannot be read", async () => {
    const odd = [null, "text", {}, { ...LABEL, nameJa: "odd", basis: null }].map((label, i) => {
      const scan = saved(i + 1);
      scan.label.label = label as SavedLabel;
      return scan;
    });
    await expect(build([...odd, saved(12)]).codes(7)).resolves.toEqual(["SCAN:12"]);
  });

  it("keeps the other foods when one has no name at all", async () => {
    const nameless = saved(1);
    Object.assign(nameless.food, { foodName: null });
    Object.assign(nameless.label.label, { nameJa: null });
    await expect(build([nameless, saved(12)]).codes(7)).resolves.toEqual(["SCAN:12"]);
  });

  it("reads no more when there is nothing to suggest", async () => {
    const { codes, query, find } = build([saved(12, { scannedAt: "2026-05-01" })]);
    await expect(codes(7)).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(find).not.toHaveBeenCalled();
  });
});
