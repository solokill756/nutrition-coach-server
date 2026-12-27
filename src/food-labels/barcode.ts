/** EAN-13 or EAN-8 with a valid check digit, otherwise null. */
export function normalizeBarcode(raw: string): { code: string; inStore: boolean } | null {
  const code = raw.trim();
  if (!/^(\d{8}|\d{13})$/.test(code)) return null;
  // Weights 3, 1, 3, 1… from the digit left of the check digit; the weighted total is a multiple of 10.
  const sum = [...code].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  // A 13-digit code starting with 2 is assigned by a shop and can repeat between shops.
  return sum % 10 === 0 ? { code, inStore: code.length === 13 && code.startsWith("2") } : null;
}
