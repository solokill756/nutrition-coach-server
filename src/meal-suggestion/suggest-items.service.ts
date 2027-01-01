import { Logger } from "@nestjs/common";
import { withoutAllergens } from "./meal-rules";
import type { ScannedFoodsService } from "./scanned-foods.service";
import type { ShopItem, SuggestItem } from "./shop-items/types";

/** The foods that meals are built from. */
export class SuggestItemsService {
  private readonly logger = new Logger(SuggestItemsService.name);

  constructor(
    private readonly items: readonly ShopItem[],
    private readonly foods: { foodIds(): Promise<Map<string, number>> },
    private readonly scanned: Pick<ScannedFoodsService, "forUser">,
  ) {}

  /**
   * The foods this person may be offered: the listed ones, and then those they scanned. A listed food that is not in
   * the database cannot be logged, so it is left out.
   */
  async forUser(userId: number, allergies: string[]): Promise<SuggestItem[]> {
    const [foodIds, scanned] = await Promise.all([this.foods.foodIds(), this.scannedOf(userId, allergies)]);
    const listed = this.items.flatMap(({ sources: _sources, ...item }): SuggestItem[] => {
      const foodId = foodIds.get(item.code);
      return foodId === undefined ? [] : [{ ...item, foodId }];
    });
    // The scanned ones were checked against their labels, with other words. Both checks must let a food through.
    return withoutAllergens([...listed, ...scanned], allergies);
  }

  /**
   * None when they cannot be read: there are still meals of the list. The error may hold a food, so only the code of the
   * database is logged.
   */
  private async scannedOf(userId: number, allergies: string[]): Promise<SuggestItem[]> {
    try {
      return await this.scanned.forUser(userId, allergies);
    } catch (error: unknown) {
      const code = (error as { code?: unknown } | null)?.code;
      const shown = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? ` (${code})` : "";
      this.logger.warn(`Scanned foods could not be read${shown}`);
      return [];
    }
  }
}
