/**
 * Writes the table of shop foods that the owner of the app approves. Run it again after a change to the list.
 *
 *   npx ts-node scripts/shop-items-table.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { reviewTable } from "../src/meal-suggestion/shop-items/review-table";

writeFileSync(join(__dirname, "../docs/shop-items/danh-sach.md"), reviewTable());
