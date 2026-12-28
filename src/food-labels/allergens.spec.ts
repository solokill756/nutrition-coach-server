import { assessAllergies, detectAllergens, isKnownAllergy, mergeHits } from "./allergens";
import type { AllergenHit, AllergenKey } from "./types";

const keys = (text: string) => detectAllergens(text).map((h) => `${h.key}:${h.level}`).sort();

describe("detectAllergens", () => {
  it.each([
    ["原材料名：米、鮭、（一部に小麦・大豆・さけを含む）", ["fish:contains", "soy:contains", "wheat:contains"]],
    ["ｴﾋﾞ、ｶﾆ", ["crab:contains", "shrimp:contains"]],
    ["海老、蟹、胡桃、蕎麦、落花生", ["buckwheat:contains", "crab:contains", "peanut:contains", "shrimp:contains", "walnut:contains"]],
    ["小\n麦粉", ["wheat:contains"]],
    ["乳化剤、乳酸", []],
    ["乳化剤（乳由来）", ["milk:contains"]],
    ["豆乳", ["soy:contains"]],
    ["焼きそば", ["wheat:contains"]],
    ["中華そば", ["wheat:contains"]],
    ["すいか、タコス", []],
    ["オイスターソース", ["mollusc:contains"]],
    ["するめ", ["mollusc:contains"]],
    ["ナンプラー", ["fish:contains"]],
    ["ししゃも", ["fish:contains"]],
    ["ココナッツ、ピーナッツバター", ["peanut:contains"]],
    ["カシューナッツ、アーモンド", ["cashew:contains", "other_nut:contains"]],
    ["いか、ほたて、大麦", ["barley_rye:contains", "mollusc:contains"]],
    ["食塩\n本品製造工場では、えび・そばを含む製品を製造しています。", ["buckwheat:may_contain", "shrimp:may_contain"]],
    ["えび、食塩。同一ラインでえびを含む製品を製造", ["shrimp:contains"]],
    ["え\nび、食塩\n本品製造工場では、えびを含む製品を製造しています。", ["shrimp:contains"]],
    ["原材料名：小麦粉、食塩 本品製造工場では、そばを含む製品を製造しています", ["buckwheat:may_contain", "wheat:contains"]],
    ["サーモン", ["fish:contains"]],
    ["シーフードエキス", ["fish:contains", "mollusc:contains"]],
    ["原材料名：小麦粉、卵、砂糖、バター 製造者：○○製菓株式会社 △△工場", ["egg:contains", "milk:contains", "wheat:contains"]],
    ["小麦粉、卵(一部に小麦・卵を含む)同じ設備でそばを扱っています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["小麦粉、食塩当工場ではそばを含む製品を製造しています", ["buckwheat:may_contain", "wheat:contains"]],
    ["小麦粉、卵（製造ラインでは、えびを含む製品を製造しています）", ["egg:contains", "shrimp:may_contain", "wheat:contains"]],
    ["小麦粉、卵 A社製菓工場でそばを扱っています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["本製品は、えびを含む製品と同じ設備で製造しています。", ["shrimp:may_contain"]],
    ["えび・かにを含む製品と共通の設備で製造しています", ["crab:may_contain", "shrimp:may_contain"]],
    ["本品製造工場では、そばを含む製品を製造しています 原材料名：小麦粉、食塩", ["buckwheat:may_contain", "wheat:contains"]],
    ["コンタミネーション：えび", ["shrimp:may_contain"]],
    ["マツバガニ、食塩", ["crab:contains"]],
    ["上海がに", ["crab:contains"]],
    ["ハムエッグ", ["egg:contains"]],
    ["こむぎ胚芽", ["wheat:contains"]],
    ["コムギ", ["wheat:contains"]],
    ["アイスクリーム", ["milk:contains"]],
    ["乳酸菌飲料", ["milk:contains"]],
    ["乳酸、食塩", []],
    ["ダイズ", ["soy:contains"]],
    ["だいず", ["soy:contains"]],
    ["しゃけ", ["fish:contains"]],
    ["すじこ", ["fish:contains"]],
    ["セサミオイル", ["sesame:contains"]],
    ["シュリンプパウダー", ["shrimp:contains"]],
    ["マカデミアナッツ", ["other_nut:contains"]],
    ["ピ－ナッツ", ["peanut:contains"]],
    ["ピ-ナッツ", ["peanut:contains"]],
    ["本製品に含まれるアレルギー物質：小麦・卵（そばを含む製品と共通の設備で製造）", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["本品に含まれるアレルギー物質：小麦・卵 ○○工場製造", ["egg:contains", "wheat:contains"]],
    ["製造者：○○株式会社 △△工場 アレルギー物質：小麦・卵", ["egg:contains", "wheat:contains"]],
    ["※アレルギー物質：小麦・卵、えびを含む製品と同じ工場で製造しています", ["egg:contains", "shrimp:may_contain", "wheat:contains"]],
    ["オーガニック砂糖、食塩", []],
    ["オーガニック砂糖、ずわいがに", ["crab:contains"]],
    ["本製品は、えびを含む製品と同じ製造ラインで製造しています。", ["shrimp:may_contain"]],
    ["本製品は、えびを含む製品と共通の製造ラインで製造しています。", ["shrimp:may_contain"]],
    ["バタ－、食塩", ["milk:contains"]],
    ["ホエ－、食塩", ["milk:contains"]],
    ["本品は小麦・卵を含み、そばを含む製品と同じ設備で製造しています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["本製品は小麦・卵を使用しており、そばを含む製品と同じ工場で製造しています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["本製品は小麦・卵を使用していますが、そばを含む製品と同じ工場で製造しています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["※小麦・卵を含む、そばを含む製品と同じ工場で製造", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["小麦粉、卵同一の製造ラインでそばを含む製品を製造しています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["小麦粉、卵同一の工場でそばを扱っています", ["buckwheat:may_contain", "egg:contains", "wheat:contains"]],
    ["本製品は、えびを含む製品と同一の設備で製造しています。", ["shrimp:may_contain"]],
  ])("detects %j", (text, expected) => expect(keys(text)).toEqual(expected));

  it("quotes at most 40 characters of the label around the matched word", () => {
    const [hit] = detectAllergens(`${"米、".repeat(40)}乳化剤、卵、${"塩、".repeat(40)}`);
    expect(hit.evidence).toContain("乳化剤、卵、");
    expect(hit.evidence).toHaveLength(40);
  });
});

it("merges hits to one per allergen, keeping the stronger level", () => {
  const may = { key: "egg" as const, evidence: "設備で卵", level: "may_contain" as const };
  const contains = { key: "egg" as const, evidence: "卵", level: "contains" as const };
  expect(mergeHits([may], [contains])).toEqual([contains]);
  expect(mergeHits([contains], [may])).toEqual([contains]);
});

describe("assessAllergies", () => {
  const label = (over = {}) => ({ allergens: [], ingredientsComplete: true, ingredientsConfirmed: true, ...over });
  const status = (allergy: string, over = {}) => assessAllergies([allergy], label(over))[0];

  it("reports absence only when both the AI and the person confirm the whole list", () => {
    expect(status("Peanuts").status).toBe("not_seen");
    expect(status("Peanuts", { ingredientsComplete: false }).status).toBe("unchecked");
    expect(status("Peanuts", { ingredientsConfirmed: false }).status).toBe("unchecked");
  });
  it("still reports a hit on an incomplete label", () => {
    const allergens = [{ key: "crab" as const, evidence: "かに", level: "contains" as const }];
    expect(status("Shellfish", { allergens, ingredientsComplete: false }))
      .toMatchObject({ status: "contains", hits: allergens });
  });
  it("never clears an allergy the app does not know", () => expect(status("Durian").status).toBe("unchecked"));
  const hit = (key: AllergenKey, level: AllergenHit["level"]) => ({ key, level, evidence: key });
  it("reports a trace warning when that is the only hit", () => {
    expect(status("Eggs", { allergens: [hit("egg", "may_contain")] }).status).toBe("may_contain");
  });
  it("lets an ingredient outrank a trace warning within a group", () => {
    const allergens = [hit("shrimp", "may_contain"), hit("crab", "contains")];
    expect(status("Shellfish", { allergens })).toMatchObject({ status: "contains", hits: allergens });
  });
  it.each([
    ["Buckwheat (soba)", "buckwheat" as const],
    ["Wheat or gluten", "barley_rye" as const],
  ])("matches %s with a %s hit", (allergy, key) => {
    expect(status(allergy, { allergens: [hit(key, "contains")] }).status).toBe("contains");
  });
  it("marks groups Japan does not require on labels", () => {
    expect(status("Soy").optionalOnLabels).toBe(true);
    expect(status("Shellfish").optionalOnLabels).toBe(true);
    expect(status("Eggs").optionalOnLabels).toBe(false);
    expect(status("Tree nuts").cashewNote).toBe(true);
  });
});

describe("isKnownAllergy", () => {
  it.each(["Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame",
    "Buckwheat (soba)", " shellfish "])("knows %s", (label) => expect(isKnownAllergy(label)).toBe(true));
  it.each(["dâu tây", "Durian", "constructor", ""])("does not know %j", (label) => {
    expect(isKnownAllergy(label)).toBe(false);
  });
});
