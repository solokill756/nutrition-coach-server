import { runCommand } from "./common/database/run-command";
import { hideUsdaFoods, showUsdaFoods } from "./meal-planning/hide-usda-foods";

if (require.main === module) {
  void runCommand({
    name: "Hiding of the USDA foods",
    work: async (manager, apply, options) => {
      if (options.includes("--undo")) {
        const { foods } = await showUsdaFoods(manager, apply);
        return `${foods} foods ${apply ? "shown again" : "to show again"}.`;
      }
      const { foods, inDiary, inMeals } = await hideUsdaFoods(manager, apply);
      return `${foods} foods ${apply ? "hidden" : "to hide"}. Diaries use ${inDiary} of them and saved meals ${inMeals}; those entries keep them.`;
    },
  }, ["--undo"]);
}
