import { ArgumentMetadata, BadRequestException, ValidationPipe } from "@nestjs/common";
import { SaveLabelDto } from "./save-label.dto";

// The options of the global pipe in main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const metadata: ArgumentMetadata = { type: "body", metatype: SaveLabelDto };

const valid = () => ({
  nameJa: "鮭おにぎり", nameVi: "Cơm nắm cá hồi", nameEn: "Salmon rice ball", brand: "セブン",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: 110, amountUnit: "g" },
  nutrients: {
    calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1, sugarsG: 3, fiberG: 1, saturatedFatG: 0.5,
  },
  estimated: false,
  ingredientsJa: "原材料名：ご飯、鮭、食塩", ingredientsVi: "cơm, cá hồi, muối", ingredientsEn: "rice, salmon, salt",
  allergens: [{ key: "fish", evidence: "鮭", level: "contains" }],
  ingredientsComplete: true, ingredientsConfirmed: true,
  barcode: "4901930017310", source: "ai",
});

type Body = Record<string, any>;

/** A valid body with the value at `path` replaced; `undefined` removes the key. */
function changed(path: string, value: unknown): Body {
  const body: Body = valid();
  const keys = path.split(".");
  const last = keys.pop()!;
  const target = keys.reduce((node, key) => node[key], body);
  if (value === undefined) delete target[last];
  else target[last] = value;
  return body;
}

const accepts = (body: unknown) => expect(pipe.transform(body, metadata)).resolves.toBeInstanceOf(SaveLabelDto);
const rejects = (body: unknown) => expect(pipe.transform(body, metadata)).rejects.toBeInstanceOf(BadRequestException);

describe("SaveLabelDto", () => {
  it.each([[[valid()]], [[]], [null], [undefined], ["label"]])("rejects the body %j", async (body) => {
    await rejects(body);
  });

  it("accepts a full label and keeps every field", async () => {
    const result = await pipe.transform(valid(), metadata);
    expect(JSON.parse(JSON.stringify(result))).toEqual(valid());
  });

  it.each([
    ["nutrients.saltG", null],
    ["nutrients.calories", null],
    ["basis.packageAmount", null],
    ["basis.amountUnit", null],
    ["barcode", null],
    ["nameJa", ""],
    ["allergens", []],
  ])("accepts %s = %j", async (path, value) => {
    await accepts(changed(path, value));
  });

  it.each([
    ["nutrients.saltG", -1],
    ["source", "x"],
    ["basis.kind", "1kg"],
    ["basis.amountUnit", "kg"],
    ["allergens.0.key", "x"],
    ["allergens.0.key", "toString"],
    ["allergens.0.level", "x"],
  ])("rejects %s = %j", async (path, value) => {
    await rejects(changed(path, value));
  });

  it.each(["extra", "userId", "foodId", "basis.extra", "nutrients.extra", "allergens.0.extra"])(
    "rejects the unknown field %s", async (path) => {
      await rejects(changed(path, 1));
    });

  it.each([
    "nameJa", "nameVi", "nameEn", "brand", "basis", "nutrients", "estimated", "ingredientsJa", "ingredientsVi",
    "ingredientsEn", "allergens", "ingredientsComplete", "ingredientsConfirmed", "barcode", "source",
    "basis.kind", "basis.servingAmount", "basis.servingsPerPackage", "basis.packageAmount", "basis.amountUnit",
    "nutrients.calories", "nutrients.proteinG", "nutrients.fatG", "nutrients.carbsG", "nutrients.saltG",
    "nutrients.sugarsG", "nutrients.fiberG", "nutrients.saturatedFatG",
    "allergens.0.key", "allergens.0.evidence", "allergens.0.level",
  ])("rejects a missing %s", async (path) => {
    await rejects(changed(path, undefined));
  });

  it.each(["nutrients.calories", "basis.packageAmount", "basis.servingAmount", "basis.servingsPerPackage"])(
    "rejects anything but a finite non-negative number or null in %s", async (path) => {
      for (const value of [NaN, Infinity, -Infinity, -0.1, "5", "", true, [5], {}]) {
        await rejects(changed(path, value));
      }
    });

  it.each([
    ["basis", null], ["basis", "package"], ["basis", []], ["basis", [valid().basis]],
    ["nutrients", null], ["nutrients", [valid().nutrients]],
    ["allergens", null], ["allergens", {}], ["allergens", "fish"],
    ["allergens", [null]], ["allergens", ["fish"]], ["allergens", [[valid().allergens[0]]]],
    ["estimated", "false"], ["ingredientsConfirmed", 1], ["nameVi", 5], ["brand", null],
  ])("rejects a wrong type in %s: %j", async (path, value) => {
    await rejects(changed(path, value));
  });

  it.each([
    ["package", "calories", 10000], ["package", "proteinG", 1000], ["package", "saltG", 100],
    ["serving", "saturatedFatG", 1000],
    ["100g", "calories", 950], ["100g", "fatG", 100], ["100ml", "carbsG", 100], ["100ml", "saltG", 100],
  ])("limits a %s label's %s to %d", async (kind, key, max) => {
    const body = changed("basis.kind", kind);
    body.nutrients[key] = max;
    await accepts(body);
    body.nutrients[key] = max + 0.1;
    await rejects(body);
  });

  it.each([
    ["nameJa", 200], ["nameVi", 200], ["nameEn", 200], ["brand", 200],
    ["ingredientsJa", 5000], ["ingredientsVi", 5000], ["ingredientsEn", 5000],
    ["allergens.0.evidence", 200], ["barcode", 20],
  ])("limits %s to %d characters", async (path, max) => {
    await accepts(changed(path, "a".repeat(max)));
    await rejects(changed(path, "a".repeat(max + 1)));
  });

  const TEXT_PATHS = [
    "nameJa", "nameVi", "nameEn", "brand", "ingredientsJa", "ingredientsVi", "ingredientsEn",
    "allergens.0.evidence", "barcode",
  ];

  it.each(TEXT_PATHS)("rejects a NUL character in %s", async (path) => {
    await rejects(changed(path, "a\u0000b"));
  });

  it.each(TEXT_PATHS)("rejects a lone surrogate in %s", async (path) => {
    for (const value of ["a\uD800b", "a\uDC00b", "a\uD83D", "\uDE00\uD83D"]) {
      await rejects(changed(path, value));
    }
  });

  it.each(TEXT_PATHS)("accepts emoji and rare kanji in %s", async (path) => {
    await accepts(changed(path, "😀𠮷"));
  });

  it.each([
    ["servingAmount", 100000], ["packageAmount", 100000], ["servingsPerPackage", 1000],
  ])("limits basis.%s to %d", async (key, max) => {
    await accepts(changed(`basis.${key}`, max));
    await rejects(changed(`basis.${key}`, max + 0.1));
  });

  const kind = { role: "starch", style: "rice", hasVegetables: false, by: "ai" };

  // An app from before the kind existed does not send it.
  it.each([undefined, null, kind])("accepts the kind %j", async (value) => {
    await accepts(changed("kind", value));
  });

  it("keeps every field of the kind, and no kind when there is none", async () => {
    await expect(pipe.transform(changed("kind", kind), metadata)).resolves.toMatchObject({ kind });
    await expect(pipe.transform(changed("kind", null), metadata)).resolves.toMatchObject({ kind: null });
    expect((await pipe.transform(valid(), metadata)).kind).toBeUndefined();
  });

  it.each([
    { role: "none", style: "other", hasVegetables: false, by: "person" }, { role: "none", by: "person" },
    { role: "none", style: "rice", hasVegetables: true, by: "ai" },
  ])("accepts the refusal %j", async (value) => {
    await accepts(changed("kind", value));
  });

  // The service stores no kind for these.
  it.each([{ role: "soup", by: "person" }, { role: "starch", hasVegetables: false, by: "ai" }])(
    "accepts the unfinished kind %j", async (value) => {
      await accepts(changed("kind", value));
    });

  it.each([
    "starch", [], [kind], {}, { ...kind, role: "x" }, { ...kind, role: ["starch"] }, { ...kind, style: "x" },
    { ...kind, hasVegetables: "false" }, { ...kind, by: "me" }, { ...kind, by: undefined }, { ...kind, note: "x" },
  ])("rejects the kind %j", async (value) => {
    await rejects(changed("kind", value));
  });

  it("limits the list to 50 allergens", async () => {
    const hit = valid().allergens[0];
    await accepts(changed("allergens", Array(50).fill(hit)));
    await rejects(changed("allergens", Array(51).fill(hit)));
  });
});
