import { runCommand } from "./common/database/run-command";
import { FoodNutritionEntity } from "./meal-planning/entities/food-nutrition.entity";
import { addFoodSourceSchema, hasFoodSourceSchema } from "./meal-planning/food-source-schema.service";
import { importMextFoods } from "./meal-planning/mext-foods/import";
import { MEXT_FOODS } from "./meal-planning/mext-foods/mext-foods";

if (require.main === module) {
  void runCommand({
    name: "Import of the MEXT foods",
    entities: [FoodNutritionEntity],
    prepare: addFoodSourceSchema,
    work: async (manager, apply) => {
      if (!(await hasFoodSourceSchema(manager))) {
        return `Columns this import needs are missing and will be added. ${MEXT_FOODS.length} foods to add or bring up to date.`;
      }
      const { added, changed, edited, same } = await importMextFoods(manager, apply);
      const list = changed.length > 0 ? ` (${changed.slice(0, 20).join(", ")}${changed.length > 20 ? ", ..." : ""})` : "";
      const overwritten = edited > 0
        ? ` Of the changed foods, an admin had edited ${edited} since the last import; the file ${apply ? "replaced" : "will replace"} those edits.` : "";
      return `${added} foods ${apply ? "added" : "to add"}, ${changed.length} ${apply ? "changed" : "to change"}${list}, ${same} already the same.${overwritten}`;
    },
  });
}
