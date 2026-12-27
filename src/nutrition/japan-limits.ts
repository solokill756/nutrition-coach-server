// Japan's limits, see docs/condition-nutrient-rules.md.
const SALT_G_PER_SODIUM_G = 2.54;

export const HYPERTENSION_SALT_LIMIT_G = 6;
export const SATURATED_FAT_MAX_ENERGY_SHARE = 0.07;

export function saltGToSodiumMg(g: number): number {
  return Math.round((g * 1000) / SALT_G_PER_SODIUM_G);
}

export function sodiumMgToSaltG(mg: number): number {
  return (mg * SALT_G_PER_SODIUM_G) / 1000;
}

/** Daily salt limit for adults. Unknown gender gets the lower (female) limit. */
export function generalSaltLimitG(gender: string | null | undefined): number {
  return String(gender || "").trim().toLowerCase() === "male" ? 7.5 : 6.5;
}
