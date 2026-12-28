import { In, Repository } from "typeorm";
import { FoodLabelEntity } from "./entities/food-label.entity";

/**
 * Which of these foods have a label, in one query. Their numbers were read from a package, so 0 kcal is a
 * reading and must not be replaced by energy derived from the macros.
 */
export async function labelledFoodIds(
  labelRepo: Repository<FoodLabelEntity>, foodIds: number[],
): Promise<Set<number>> {
  if (foodIds.length === 0) return new Set();
  const labels = await labelRepo.find({ select: { foodId: true }, where: { foodId: In(foodIds) } });
  // pg returns a bigint as a string.
  return new Set(labels.map((label) => Number(label.foodId)));
}
