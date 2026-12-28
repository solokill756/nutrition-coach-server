import { IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { IsBodyWeightKg, IsHeightCm } from "../../nutrition/safe-targets";

export class UpdateBasicInfoDto {
  @IsString()
  gender!: string;

  @IsNumber()
  @Min(1)
  age!: number;

  @IsHeightCm()
  heightCm!: number;

  @IsBodyWeightKg()
  currentWeightKg!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @IsBodyWeightKg()
  goalWeightKg?: number;
}
