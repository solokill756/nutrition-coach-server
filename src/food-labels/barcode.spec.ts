import { normalizeBarcode } from "./barcode";

describe("normalizeBarcode", () => {
  it.each([
    ["4901930017310", { code: "4901930017310", inStore: false }],
    ["2006282196057", { code: "2006282196057", inStore: true }],
    ["49698633", { code: "49698633", inStore: false }],
    [" 4901930017310\n", { code: "4901930017310", inStore: false }],
    ["4901930017311", null], ["123", null], ["", null], ["490193001731a", null],
  ])("barcode %s", (raw, expected) => expect(normalizeBarcode(raw)).toEqual(expected));

  // GS1 keeps 02, 04 and 2 for use inside a shop, and 0 and 2 at the start of a short code.
  it.each([
    ["0212345602980", true],
    ["0412345678903", true],
    ["2999999999991", true],
    ["01234565", true],
    ["21234569", true],
    ["0312345678906", false],
    ["0123456789012", false],
    ["0512345678900", false],
    ["4512345678906", false],
    ["4912345678904", false],
    ["41234563", false],
    ["11234562", false],
    ["31234566", false],
  ])("barcode %s is a shop's own: %s", (code, inStore) => expect(normalizeBarcode(code)).toEqual({ code, inStore }));
});
