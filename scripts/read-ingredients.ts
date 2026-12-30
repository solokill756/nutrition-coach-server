/**
 * Reads the ingredient text of one label, to copy the result into a reading of the shop item list.
 *
 *   npx ts-node scripts/read-ingredients.ts < label.txt
 */
import { readFileSync } from "node:fs";
import { readIngredients } from "../src/meal-suggestion/shop-items/ingredients";

console.log(JSON.stringify(readIngredients(readFileSync(0, "utf8"))));
