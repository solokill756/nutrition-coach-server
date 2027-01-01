import { IsIn, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import type { Language } from "../shop-items/types";

export class MealSuggestionQueryDto {
  @IsIn(["vi", "ja", "en"]) language!: Language;
}

export class SelectMealDto {
  @IsString() @MinLength(1) @MaxLength(300) key!: string;
}

export class EatMealDto extends SelectMealDto {
  @IsUUID() requestId!: string;
}
