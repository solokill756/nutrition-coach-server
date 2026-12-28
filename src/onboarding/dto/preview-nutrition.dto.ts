import {
  ArrayUnique,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";
import { IsBodyWeightKg, IsHeightCm } from "../../nutrition/safe-targets";

export class PreviewNutritionDto {
  @IsString()
  gender!: string;

  @IsNumber()
  @Min(1)
  age!: number;

  @IsHeightCm()
  heightCm!: number;

  @IsBodyWeightKg()
  currentWeightKg!: number;

  @IsString()
  activityLevel!: string;

  @IsString()
  goalType!: string;

  // Only decides whether the preview has a protein goal. BMR/TDEE/macro preview
  // does not apply condition rules. Condition-specific
  // nutrient limits are applied at onboarding completion via the threshold
  // builder (UserThresholdBuilderService + ConditionNutrientRuleApplierService).
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  conditionTypes?: string[];

  @IsOptional()
  @IsBodyWeightKg()
  goalWeightKg?: number;
}
