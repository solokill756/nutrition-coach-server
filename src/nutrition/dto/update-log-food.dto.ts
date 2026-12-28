import { IsIn, IsNumber, IsOptional, Max, Min } from "class-validator";

export const LOG_FOOD_MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type LogFoodMeal = (typeof LOG_FOOD_MEALS)[number];

export class UpdateLogFoodDto {
  @IsOptional() @IsIn(LOG_FOOD_MEALS)
  meal?: LogFoodMeal;

  // 0.01 is the smallest amount the column can hold.
  @IsOptional() @IsNumber() @Min(0.01) @Max(1000)
  numberOfServings?: number;

  @IsOptional() @IsNumber() @Min(0.01) @Max(100000)
  servingSize?: number;
}
