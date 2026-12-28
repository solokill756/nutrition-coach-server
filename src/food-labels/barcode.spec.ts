import { normalizeBarcode } from "./barcode";

describe("normalizeBarcode", () => {
  it.each([
    ["4901930017310", { code: "4901930017310", inStore: false }],
    ["2006282196057", { code: "2006282196057", inStore: true }],
    ["49698633", { code: "49698633", inStore: false }],
    [" 4901930017310\n", { code: "4901930017310", inStore: false }],
    ["4901930017311", null], ["123", null], ["", null], ["490193001731a", null],
  ])("barcode %s", (raw, expected) => expect(normalizeBarcode(raw)).toEqual(expected));
});
