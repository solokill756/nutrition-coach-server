/** Begins the "SourceCode" of every shop food. */
export const SHOP_SOURCE_PREFIX = "SHOP:";

/**
 * SQL condition on a `Food` row: true unless it is a shop food. For recipes, which read an amount in grams as a number
 * of servings where one serving is a whole portion.
 */
export function notShopFoodSql(alias: string): string {
  return `(${alias}."SourceCode" IS NULL OR ${alias}."SourceCode" NOT LIKE '${SHOP_SOURCE_PREFIX}%')`;
}
