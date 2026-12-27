import { assessAllergies, detectAllergens, mergeHits } from "./allergens";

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
    ["ココナッツ、ピーナッツバター", ["peanut:contains"]],
    ["カシューナッツ、アーモンド", ["cashew:contains", "other_nut:contains"]],
    ["いか、ほたて、大麦", ["barley_rye:contains", "mollusc:contains"]],
    ["食塩\n本品製造工場では、えび・そばを含む製品を製造しています。", ["buckwheat:may_contain", "shrimp:may_contain"]],
    ["えび、食塩。同一ラインでえびを含む製品を製造", ["shrimp:contains"]],
    ["え\nび、食塩\n本品製造工場では、えびを含む製品を製造しています。", ["shrimp:contains"]],
    ["原材料名：小麦粉、食塩 本品製造工場では、そばを含む製品を製造しています", ["buckwheat:may_contain", "wheat:contains"]],
    ["サーモン", ["fish:contains"]],
    ["シーフードエキス", ["fish:contains", "mollusc:contains"]],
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
  it("marks groups Japan does not require on labels", () => {
    expect(status("Soy").optionalOnLabels).toBe(true);
    expect(status("Shellfish").optionalOnLabels).toBe(true);
    expect(status("Eggs").optionalOnLabels).toBe(false);
    expect(status("Tree nuts").cashewNote).toBe(true);
  });
});
