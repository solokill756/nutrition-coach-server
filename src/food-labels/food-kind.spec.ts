import { normalizeKind, parseKind } from "./food-kind";

describe("normalizeKind", () => {
  it.each([
    [{ role: "starch", style: "rice", hasVegetables: true }, { role: "starch", style: "rice", hasVegetables: false }],
    [{ role: "protein", style: "unsure", hasVegetables: null }, { role: "protein", style: "other", hasVegetables: false }],
    [{ role: "vegetable" }, { role: "vegetable", style: "other", hasVegetables: true }],
    [{ role: "soup", style: "", hasVegetables: true }, { role: "soup", style: "other", hasVegetables: true }],
    [{ role: " Full_Meal ", style: "NOODLE", hasVegetables: false }, { role: "full_meal", style: "noodle", hasVegetables: false }],
  ])("reads %j", (value, kind) => expect(normalizeKind(value)).toEqual(kind));

  it.each([
    undefined, null, "starch", 5, [], {}, { role: "unsure", style: "rice", hasVegetables: true }, { role: "dessert" },
    // Only a person can say that a food is not to be suggested.
    { role: "none" }, { role: "none", style: "other", hasVegetables: false },
    { role: "toString" }, { role: "starch", style: "unsure" }, { role: "full_meal", style: "rice", hasVegetables: "yes" },
    { role: "soup" }, { role: "__proto__" }, { role: ["starch"], style: "rice" }, { role: 1, style: "rice" },
    { role: "starch", style: "__proto__" }, { role: "starch", style: ["rice"] }, { role: "starch", style: 0 },
    { role: "full_meal", hasVegetables: true }, { role: "full_meal", style: "rice" },
  ])("leaves %j empty", (value) => expect(normalizeKind(value)).toBeNull());
});

describe("parseKind", () => {
  it("leaves an answer that is no JSON empty", () => expect(parseKind("sorry")).toBeNull());

  it("leaves a refusal by the AI empty", () => {
    expect(parseKind(JSON.stringify({ kind: { role: "none", style: "other", hasVegetables: false } }))).toBeNull();
  });
});
