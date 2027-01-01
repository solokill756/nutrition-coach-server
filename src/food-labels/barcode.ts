// Codes that GS1 leaves to each shop, so that they can repeat between shops: 02, 04 and 2 of the 13-digit ones (a UPC
// gets a 0 in front), 0 and 2 of the short ones.
const IN_STORE = /^(?:(?:0[24]|2\d)\d{11}|[02]\d{7})$/;

/** EAN-13 or EAN-8 with a valid check digit, otherwise null. */
export function normalizeBarcode(raw: string): { code: string; inStore: boolean } | null {
  const code = raw.trim();
  if (!/^(\d{8}|\d{13})$/.test(code)) return null;
  // Weights 3, 1, 3, 1… from the digit left of the check digit; the weighted total is a multiple of 10.
  const sum = [...code].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0 ? { code, inStore: IN_STORE.test(code) } : null;
}
