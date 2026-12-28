import { type EntityManager, Like } from "typeorm";
import { FoodNutritionEntity } from "../entities/food-nutrition.entity";
import { MEXT_FOODS, MEXT_SOURCE_PREFIX, type MextFood, type MextFoodRow, toFoodRow } from "./mext-foods";

const ROWS_PER_INSERT = 500;

/**
 * Brings the "Food" rows with a MEXT source code in line with the file, and touches no other. Without `apply` it only
 * counts. A food that was hidden stays hidden. Call it inside a transaction.
 * `edited` counts the `changed` foods that an admin changed since the last import, which this one overwrites.
 */
export async function importMextFoods(manager: EntityManager, apply: boolean, foods: MextFood[] = MEXT_FOODS) {
  const rows = await manager.find(FoodNutritionEntity, { where: { sourceCode: Like(`${MEXT_SOURCE_PREFIX}%`) } });
  const stored = new Map(rows.map((row) => [row.sourceCode, row]));

  const added: MextFoodRow[] = [];
  const changed: string[] = [];
  let edited = 0;
  for (const food of foods.map(toFoodRow)) {
    const old = stored.get(food.sourceCode);
    if (!old) {
      added.push(food);
      continue;
    }
    const columns = Object.keys(food) as (keyof MextFoodRow)[];
    if (columns.every((column) => old[column] === food[column])) continue;
    changed.push(food.sourceCode!);
    // The import leaves both times the same, so that a later one here is an admin's.
    if (old.updatedAt.getTime() !== old.createdAt.getTime()) edited++;
    if (apply) await manager.update(FoodNutritionEntity, old.id, { ...food, updatedAt: old.createdAt });
  }
  // The ids follow the order of the file, so everyday foods come first among equal matches of a search.
  for (let i = 0; apply && i < added.length; i += ROWS_PER_INSERT) {
    await manager.insert(FoodNutritionEntity, added.slice(i, i + ROWS_PER_INSERT));
  }
  return { added: added.length, changed, edited, same: foods.length - added.length - changed.length };
}
