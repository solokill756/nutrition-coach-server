import { runCommand } from "./common/database/run-command";
import { FoodNutritionEntity } from "./meal-planning/entities/food-nutrition.entity";
import { addFoodSourceSchema, hasFoodSourceSchema } from "./meal-planning/food-source-schema.service";
import { importShopFoods } from "./meal-suggestion/shop-items/import";
import { SHOP_ITEMS } from "./meal-suggestion/shop-items/shop-items";

if (require.main === module) {
  void runCommand({
    name: "Import of the shop foods",
    entities: [FoodNutritionEntity],
    prepare: addFoodSourceSchema,
    work: async (manager, apply) => {
      if (!(await hasFoodSourceSchema(manager))) {
        return `Columns this import needs are missing and will be added. ${SHOP_ITEMS.length} foods to add.`;
      }
      const { added, changed, hidden, same } = await importShopFoods(manager, apply);
      const list = (codes: string[]) => (codes.length > 0 ? ` (${codes.join(", ")})` : "");
      return `${added} added, ${changed.length} changed${list(changed)}, ${hidden.length} hidden${list(hidden)}, ${same} already the same`;
    },
  });
}
