import { withoutAllergens } from "./meal-rules";
import type { ShopItem, SuggestItem } from "./shop-items/types";

/** The foods that meals are built from. */
export class SuggestItemsService {
  constructor(
    private readonly items: readonly ShopItem[],
    private readonly foods: { foodIds(): Promise<Map<string, number>> },
  ) {}

  /** The foods this person may be offered. A food that is not in the database cannot be logged, so it is left out. */
  async forUser(_userId: number, allergies: string[]): Promise<SuggestItem[]> {
    const foodIds = await this.foods.foodIds();
    const items = this.items.flatMap(({ sources: _sources, ...item }): SuggestItem[] => {
      const foodId = foodIds.get(item.code);
      return foodId === undefined ? [] : [{ ...item, foodId }];
    });
    return withoutAllergens(items, allergies);
  }
}
