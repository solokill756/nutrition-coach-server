import { SHOP_ITEMS } from "./shop-items";
import { notShopFoodSql, SHOP_SOURCE_PREFIX } from "./shop-source";

it("begins the source of every listed food", () =>
  expect(SHOP_ITEMS.filter(({ code }) => !code.startsWith(SHOP_SOURCE_PREFIX))).toEqual([]));

// NULL NOT LIKE '…' is NULL, which would leave out every food that people add.
it("keeps foods without a source", () =>
  expect(notShopFoodSql("f2")).toBe(`(f2."SourceCode" IS NULL OR f2."SourceCode" NOT LIKE 'SHOP:%')`));
