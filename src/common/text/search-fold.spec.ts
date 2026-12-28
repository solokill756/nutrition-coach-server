import { DataSource } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { foldSql, foldText, isNameToSearch, nameSearch, phraseSearch } from "./search-fold";

/** The names a search finds, best first: the real conditions on an in-memory SQLite database with the functions of Postgres. */
function search(query: string, names: string[]): string[] {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const define = (name: string, run: (...args: any[]) => string | number) => db.function(name, { deterministic: true }, run);
  define("strpos", (text, part) => text.indexOf(part) + 1);
  define("normalize", (text, form) => text.normalize(form));
  define("lower", (text) => text.toLowerCase());
  define("translate", (text, from, to) =>
    Array.from(text as string, (c) => (from.includes(c) ? to[from.indexOf(c)] ?? "" : c)).join(""));
  const { where, rank, params } = nameSearch("name", query);
  const sql = (text: string) => text.replace(/, (NFK?[CD])\)/g, ", '$1')");
  const used = Object.fromEntries(Object.entries(params).filter(([key]) => new RegExp(`:${key}\\b`).test(where + rank)));
  db.exec(`CREATE TABLE food (name)`);
  names.forEach((name) => db.prepare("INSERT INTO food VALUES (?)").run(name));
  const rows = db.prepare(`SELECT name FROM food WHERE ${sql(where)} ORDER BY ${sql(rank)}, rowid`).all(used);
  db.close();
  return rows.map(({ name }) => name as string);
}
const finds = (name: string, query: string) => search(query, [name]).length > 0;

describe("foldText", () => {
  it.each([
    ["Phở bò", "pho bo"],
    ["PHỞ BÒ", "pho bo"],
    ["Đậu phụ sốt cà chua", "dau phu sot ca chua"],
    ["Bún đậu mắm tôm", "bun dau mam tom"],
    ["Cơm tấm sườn bì chả", "com tam suon bi cha"],
    ["Bánh mì thịt nướng".normalize("NFD"), "banh mi thit nuong"],
    ["ラーメン", "ラーメン"],
    ["らーめん", "ラーメン"],
    ["ﾗｰﾒﾝ", "ラーメン"],
    ["ぎゅうどん", "ギュウドン"],
    ["ｷﾞｭｳﾄﾞﾝ", "ギュウドン"],
    ["ギュウドン".normalize("NFD"), "ギュウドン"],
    ["ゔぁにら", "ヴァニラ"],
    ["ＣＡＬＰＩＳ　１００％", "calpis 100%"],
    ["牛丼（並盛）", "牛丼(並盛)"],
    ["Crème brûlée à la façon Ōsaka", "creme brulee a la facon osaka"],
    ["Jalapeño, Gruyère, Müsli, Åland", "jalapeno, gruyere, musli, aland"],
  ])("folds %p to %p", (name, folded) => {
    expect(foldText(name)).toBe(folded);
  });

  it("keeps the voiced marks that make another kana", () => {
    expect(foldText("か")).not.toBe(foldText("が"));
    expect(foldText("は")).not.toBe(foldText("ぱ"));
  });
});

describe("isNameToSearch", () => {
  it.each([["卵", true], [" 塩 ", true], ["ca", true], ["a", false], ["ơ", false], ["の", false], ["  ", false], ["", false]])(
    "%p: %p", (name, expected) => expect(isNameToSearch(name)).toBe(expected),
  );
});

describe("nameSearch", () => {
  it.each([
    ["Phở bò", "pho bo"],
    ["Phở bò", "bo pho"],
    ["Phở bò", "  PHỞ   "],
    ["Phở bò".normalize("NFD"), "phở bò"],
    ["Đùi gà chiên", "dui ga"],
    ["味噌ラーメン", "らーめん"],
    ["とんこつらーめん", "ラーメン"],
    ["カツカレー", "ｶﾂｶﾚｰ"],
    ["CoCo壱番屋 カレー", "ｃｏｃｏ　かれー"],
  ])("finds %p when the user types %p", (name, query) => {
    expect(finds(name, query)).toBe(true);
  });

  it.each([
    ["Phở gà", "pho bo"],
    ["ラーメン", "らめん"],
    ["かき氷", "がき"],
  ])("does not find %p for %p", (name, query) => {
    expect(finds(name, query)).toBe(false);
  });

  it("asks for each word once, and for a limited number of them", () => {
    expect(nameSearch("f.foodName", "bo pho BO").params).toEqual({
      nameExact: "bo pho BO",
      namePhrase: "bo pho bo",
      nameWord0: "bo",
      nameWord1: "pho",
    });
    const long = Array.from({ length: 500 }, (_, i) => `w${i}`).join(" ");
    expect(Object.keys(nameSearch("f.foodName", long).params).filter((k) => k.startsWith("nameWord"))).toHaveLength(12);
  });

  it("keeps %, _ and \\ as ordinary characters, also in their full-width forms", () => {
    const { where, params } = nameSearch("f.foodName", "100％ a_b c\\d");
    expect(where).not.toMatch(/like/i);
    expect([params.nameWord0, params.nameWord1, params.nameWord2]).toEqual(["100%", "a_b", "c\\d"]);
  });

  it("builds a query that TypeORM turns into SQL with the text only in parameters", async () => {
    const source = new DataSource({ type: "postgres", entities: [FoodNutritionEntity] });
    await (source as any).buildMetadatas();
    const { where, rank, params } = nameSearch("f.foodName", "Bo' OR 1=1 --");

    const [sql, values] = source
      .createQueryBuilder(FoodNutritionEntity, "f")
      .where(where, params)
      .orderBy(rank, "ASC")
      .addOrderBy("f.id", "ASC")
      .skip(20)
      .take(10)
      .getQueryAndParameters();

    const folded = foldSql(`"f"."food_name"`);
    expect(sql).toContain(`strpos(${folded}, $1) > 0 AND strpos(${folded}, $2) > 0`);
    expect(sql).toContain(`ORDER BY CASE WHEN lower(normalize("f"."food_name", NFC)) = lower(normalize($`);
    expect(sql).toContain(`WHEN strpos(${folded}, $`);
    expect(sql).toContain("THEN 1 ELSE 2 END");
    expect(sql).toContain(`"f"."Id" ASC LIMIT 10 OFFSET 20`);
    expect(sql).not.toContain("foodName");
    expect(sql).not.toContain("1=1");
    expect(values).toContain("1=1");
  });
});

describe("nameSearch for words with accents", () => {
  it.each([
    ["phở", "Phô mai Edam (エダムチーズ)"],
    ["cơm tấm", "Cá cơm khô tẩm gia vị"],
    ["giò lụa", "Vỏ gói chả giò, lúa mạch"],
    ["cá basa", "Cánh gà chiên tebasaki"],
    ["trà sữa", "Sữa trái cây"],
    ["cá kho", "Cánh gà xông khói"],
    ["nhãn", "Bánh nhân đậu đỏ"],
    ["mơ", "Mỡ lợn"],
  ])("does not find by %p the other word in %p", (query, name) => {
    expect(finds(name, query)).toBe(false);
  });

  it.each([
    ["phở", "PHỞ BÒ".normalize("NFD")],
    ["PHỞ", "phở bò"],
    ["phở bò", "Pho bo tai"],
    ["phở bo", "Phở bò"],
    ["đậu hũ", "Canh|đậu hũ|とうふ"],
    ["cà-phê", "Cà-phê sữa"],
    ["sô cô la", "Kẹo sô-cô-la（ミルク）"],
    ["trứ", "Trứng gà"],
    ["cà phê hoà tan", "Bột cà phê hòa tan, chưa pha"],
    ["cà phê hòa tan", "Cà phê hoà tan"],
    ["thuỷ", "Thủy đậu"],
    ["cơm ´", "Cơm trắng"],
    ["cơm -", "Cơm - trắng"],
    ["- ´", "Cơm - trắng"],
  ])("finds by %p the name %p", (query, name) => {
    expect(finds(name, query)).toBe(true);
  });

  it.each(["pho", "com trang", "ca basa", "tra sua"])("ignores the accents of the names when %p has none", (query) => {
    const names = ["Phô mai", "Phở bò", "Cơm trắng", "Cánh gà tebasaki", "Sữa trái cây"];
    const words = query.split(" ");
    expect(search(query, names)).toEqual(names.filter((name) => words.every((word) => foldText(name).includes(word))));
  });

  it("puts the whole words before longer ones", () => {
    expect(search("cá", ["Bánh mì nguyên cám", "Cánh gà", "Canh cá", "Cá hồi"])).toEqual(["Canh cá", "Cá hồi", "Bánh mì nguyên cám", "Cánh gà"]);
    expect(search("cơm tr", ["Cơm gà trộn", "Cơm trắng"])).toEqual(["Cơm trắng", "Cơm gà trộn"]);
  });

  it("puts names without accents, and those where only part of the words has them, after the others", () => {
    expect(search("cá kho", ["Cá hồi xông khói", "Ca kho to", "Cá thu Nhật kho", "Cá kho tộ", "Cá kho"]))
      .toEqual(["Cá kho", "Cá kho tộ", "Cá thu Nhật kho", "Ca kho to", "Cá hồi xông khói"]);
  });
});

describe("nameSearch order", () => {
  const asTyped = `strpos(lower(normalize(f.foodName, NFC)), lower(normalize(:nameExact, NFC))) > 0`;

  it.each(["bơ", "Bơ".normalize("NFD"), "đậu"])("puts names with the accents of %p before the other matches", (query) => {
    expect(nameSearch("f.foodName", query).rank).toContain(`THEN 1 WHEN ${asTyped} THEN 2 WHEN strpos(`);
  });

  it.each(["pho bo", "PHO", "が", "ﾗｰﾒﾝ"])("has no accent step for %p", (query) => {
    const { rank } = nameSearch("f.foodName", query);
    expect(rank).not.toContain(asTyped);
    expect(rank).toContain("THEN 1 ELSE 2 END");
  });

  it.each(["´", "¨", "\u0301", "´ ¨"])("matches nothing for %p, which folds to nothing", (query) => {
    expect(nameSearch("f.foodName", query).where).toBe("1 = 0");
  });
});

describe("nameSearch with a column of other names", () => {
  const NAMES = "f.searchNames";
  const { rank } = nameSearch("f.foodName", "cơm lứt", NAMES);
  const stored = (sql: string) => `lower(normalize(${sql}, NFC))`;

  it("looks for the words in all names together", () => {
    const all = foldSql(`concat_ws(' ', f.foodName, ${NAMES})`);
    expect(nameSearch("f.foodName", "com lut", NAMES).where).toBe(`strpos(${all}, :nameWord0) > 0 AND strpos(${all}, :nameWord1) > 0`);
  });

  it("keeps the order of the ranks, and any of the names can earn one", () => {
    expect(rank.replace(/WHEN strpos\(' ' \|\| .*? THEN 1/, "WHEN whole words THEN 1").replace(/(?<=THEN 2 )WHEN strpos\(.*? THEN 3/, "WHEN every word THEN 3")).toBe(
      `CASE WHEN (${stored("f.foodName")} = ${stored(":nameExact")}` +
      ` OR strpos(${stored(NAMES)}, '|' || ${stored(":nameExact")} || '|') > 0) THEN 0 WHEN whole words THEN 1` +
      ` WHEN strpos(${stored(`concat_ws(' ', f.foodName, ${NAMES})`)}, ${stored(":nameExact")}) > 0 THEN 2 WHEN every word THEN 3` +
      ` WHEN (strpos(${foldSql("f.foodName")}, :namePhrase) = 1` +
      ` OR strpos(${foldSql(NAMES)}, '|' || :namePhrase) > 0) THEN 4 ELSE 5 END`,
    );
  });
});

describe("phraseSearch", () => {
  const stored = (sql: string) => `lower(normalize(${sql}, NFC))`;

  it("asks for the whole phrase with its accents, and puts the exact name before names that start with it", () => {
    const { where, rank, params } = phraseSearch("f.foodName", "f.searchNames", "  Trứng   gà ".normalize("NFD"));

    expect(where).toBe(`strpos(${stored("concat_ws(' ', f.foodName, f.searchNames)")}, ${stored(":nameExact")}) > 0`);
    expect(rank).toBe(
      `CASE WHEN (${stored("f.foodName")} = ${stored(":nameExact")}` +
      ` OR strpos(${stored("f.searchNames")}, '|' || ${stored(":nameExact")} || '|') > 0) THEN 0` +
      ` WHEN (strpos(${stored("f.foodName")}, ${stored(":nameExact")}) = 1` +
      ` OR strpos(${stored("f.searchNames")}, '|' || ${stored(":nameExact")}) > 0) THEN 1 ELSE 2 END`,
    );
    expect(params.nameExact.normalize("NFC")).toBe("Trứng gà");
  });

  it("knows the exact name, also among the other names", () => {
    const { isExact } = phraseSearch("f.foodName", "f.searchNames", "trứng gà");
    expect(isExact("TRỨNG GÀ", null)).toBe(true);
    expect(isExact("Trứng gà luộc", null)).toBe(false);
    expect(isExact("Trung ga", null)).toBe(false);
    expect(isExact("Trứng gà sống (卵)", "|Trứng gà sống|trứng|Trứng gà|".normalize("NFD"))).toBe(true);
    expect(isExact("Trứng gà sống (卵)", "|Trứng gà sống|trứng|")).toBe(false);
  });
});
