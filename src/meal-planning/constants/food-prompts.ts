export const FOOD_PROMPTS = {
  /** AI estimate nutritional values for a food when not found in DB */
  NUTRITION_ESTIMATION: (name: string): string =>
    `Estimate typical nutritional values for 100g of "${name}". \
Return ONLY a JSON object with keys: calories, protein, carbs, fat, sodium (mg). \
Be conservative and realistic. Format: {"calories": X, "protein": X, "carbs": X, "fat": X, "sodium": X}`,
};
