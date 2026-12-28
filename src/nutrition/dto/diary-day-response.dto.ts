export class WaterLogDto {
  amountMl!: number;
  targetMl!: number;
}

export class ExerciseEntryDto {
  id!: string;
  name!: string;
  caloriesBurned!: number;
  duration!: number;
}

export class LogFoodItemDto {
  id!: number;
  foodId?: number | null;
  foodName!: string;
  calories!: number;
  numberOfServings!: number;
  servingSize!: number | null;
  unit?: string | null;
  proteinG!: number;
  totalCarbohydratesG!: number;
  totalFatG!: number;
  sodiumMg!: number;
  dietaryFibersG!: number;
  /** null: not known. */
  sugarsG!: number | null;
  saturatedFatG!: number | null;
  /** The figures of this entry that are only the known part. */
  incompleteNutrients!: string[];
  cholesterolMg!: number;
  potassiumMg!: number;
  calciumMg!: number;
  ironMg!: number;
  magnesiumMg!: number;
  phosphorusMg!: number;
  zincMg!: number;
  vitaminAUg!: number;
  vitaminCMg!: number;
  vitaminDUg!: number;
  vitaminEMg!: number;
  vitaminKUg!: number;
  vitaminB6Mg!: number;
  vitaminB12Ug!: number;
  folateDfeUg!: number;
  /** `source`: the table the food was taken from, such as MEXT:01088. */
  food?: { description?: string; brandName?: string; source?: string | null; servingUnit?: string } | null;
  loggedMeal?: { name?: string } | null;
  loggedRecipe?: { title?: string } | null;
}

export class MealGroupDto {
  mealType!: string;
  logs!: LogFoodItemDto[];
}

export class DiaryDayResponseDto {
  date!: string;
  targetCalories!: number;
  caloriesRemaining!: number;
  totalCalories!: number;
  totalProtein!: number;
  totalCarbs!: number;
  totalFat!: number;
  totalSodiumMg!: number;
  totalDietaryFibersG!: number;
  totalSugarsG!: number;
  totalSaturatedFatG!: number;
  totalCholesterolMg!: number;
  totalPotassiumMg!: number;
  totalCalciumMg!: number;
  totalIronMg!: number;
  totalMagnesiumMg!: number;
  totalPhosphorusMg!: number;
  totalZincMg!: number;
  totalVitaminAUg!: number;
  totalVitaminCMg!: number;
  totalVitaminDUg!: number;
  totalVitaminEMg!: number;
  totalVitaminKUg!: number;
  totalVitaminB6Mg!: number;
  totalVitaminB12Ug!: number;
  totalFolateDfeUg!: number;
  /** The totals above that miss the figure of at least one entry, so the real amount may be higher. */
  incompleteNutrients!: string[];
  exerciseCaloriesBurned!: number;
  exercises!: ExerciseEntryDto[];
  isCompleted!: boolean;
  note!: string | null;
  mealGroups!: MealGroupDto[];
  waterLog!: WaterLogDto;
}
