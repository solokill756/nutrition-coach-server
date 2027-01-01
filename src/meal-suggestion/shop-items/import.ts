import { type EntityManager, Like } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { type ShopFoodRow, toShopFoodRow } from "./shop-food-row";
import { SHOP_ITEMS } from "./shop-items";
import { SHOP_SOURCE_PREFIX } from "./shop-source";
import type { ShopItem } from "./types";

/**
 * Brings the "Food" rows with a SHOP source code in line with the list, and touches no other. A food that left the list
 * is hidden, never deleted, as diaries point to it; one that returns is shown again. Without `apply` it only counts.
 * Call it inside a transaction.
 */
export async function importShopFoods(manager: EntityManager, apply: boolean, items: readonly ShopItem[] = SHOP_ITEMS) {
  if (items.length === 0) throw new Error("The list of shop foods is empty, which would hide every shop food");

  const rows = await manager.find(FoodNutritionEntity, { where: { sourceCode: Like(`${SHOP_SOURCE_PREFIX}%`) } });
  const stored = new Map(rows.map((row) => [row.sourceCode, row]));

  const added: ShopFoodRow[] = [];
  const changed: string[] = [];
  for (const food of items.map(toShopFoodRow)) {
    const old = stored.get(food.sourceCode);
    stored.delete(food.sourceCode);
    if (!old) {
      added.push(food);
      continue;
    }
    const columns = Object.keys(food) as (keyof ShopFoodRow)[];
    if (columns.every((column) => old[column] === food[column])) continue;
    changed.push(food.sourceCode!);
    if (apply) await manager.update(FoodNutritionEntity, old.id, food);
  }
  if (apply && added.length > 0) await manager.insert(FoodNutritionEntity, added);

  // What is still in `stored` has left the list.
  const hidden: string[] = [];
  for (const old of stored.values()) {
    if (old.delFlag) continue;
    hidden.push(old.sourceCode!);
    if (apply) await manager.update(FoodNutritionEntity, old.id, { delFlag: true });
  }
  return { added: added.length, changed, hidden, same: items.length - added.length - changed.length };
}
