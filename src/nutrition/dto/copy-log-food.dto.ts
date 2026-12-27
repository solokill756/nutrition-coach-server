import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsISO8601, IsOptional, IsUUID, Matches, Max, Min } from "class-validator";
import { LOG_FOOD_MEALS, LogFoodMeal } from "./update-log-food.dto";

export class CopyLogFoodDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique()
  @IsInt({ each: true }) @Min(1, { each: true }) @Max(Number.MAX_SAFE_INTEGER, { each: true })
  ids!: number[];

  // The pattern keeps out times and compact forms; the strict ISO check keeps out days that do not exist.
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true })
  loggedOn!: string;

  @IsOptional() @IsIn(LOG_FOOD_MEALS)
  meal?: LogFoodMeal;

  @IsUUID()
  requestId!: string;
}
