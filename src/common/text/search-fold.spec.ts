import { DataSource } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { foldSql, foldText, isNameToSearch, nameSearch, phraseSearch } from "./search-fold";

/** What the database does with the condition: every typed word is somewhere in the folded name. */
function finds(name: string, query: string): boolean {
  const { params } = nameSearch("f.foodName", query);
  const words = Object.keys(params).filter((key) => /^nameWord\d+$/.test(key));
  return words.every((key) => foldText(name).includes(params[key]));
}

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
    expect(nameSearch("f.foodName", "bo pho BÒ").params).toEqual({
      nameExact: "bo pho BÒ",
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

describe("nameSearch order", () => {
  const asTyped = `strpos(lower(normalize(f.foodName, NFC)), lower(normalize(:nameExact, NFC))) > 0`;

  it.each(["bơ", "Bơ".normalize("NFD"), "đậu"])("puts names with the accents of %p before the other matches", (query) => {
    expect(nameSearch("f.foodName", query).rank).toContain(`THEN 0 WHEN ${asTyped} THEN 1 WHEN strpos(`);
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
  const { where, rank } = nameSearch("f.foodName", "cơm lứt", NAMES);
  const stored = (sql: string) => `lower(normalize(${sql}, NFC))`;

  it("looks for the words in all names together", () => {
    const all = foldSql(`concat_ws(' ', f.foodName, ${NAMES})`);
    expect(where).toBe(`strpos(${all}, :nameWord0) > 0 AND strpos(${all}, :nameWord1) > 0`);
  });

  it("keeps the order of the ranks, and any of the names can earn one", () => {
    expect(rank).toBe(
      `CASE WHEN (${stored("f.foodName")} = ${stored(":nameExact")}` +
      ` OR strpos(${stored(NAMES)}, '|' || ${stored(":nameExact")} || '|') > 0) THEN 0` +
      ` WHEN strpos(${stored(`concat_ws(' ', f.foodName, ${NAMES})`)}, ${stored(":nameExact")}) > 0 THEN 1` +
      ` WHEN (strpos(${foldSql("f.foodName")}, :namePhrase) = 1` +
      ` OR strpos(${foldSql(NAMES)}, '|' || :namePhrase) > 0) THEN 2 ELSE 3 END`,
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
