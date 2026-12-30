import { fromMext } from "./combine";
import { SIMPLE_ITEMS } from "./simple-items";
import type { ShopItem } from "./types";

export const SHOP_ITEMS: readonly ShopItem[] = SIMPLE_ITEMS.map(fromMext);
