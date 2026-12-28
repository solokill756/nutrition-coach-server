import { Type } from "class-transformer";
import { IsDateString, IsOptional, IsString } from "class-validator";
import { IsBodyWeightKg } from "../../nutrition/safe-targets";

export class UpdateWeightDto {
  @IsOptional()
  @Type(() => Number)
  @IsBodyWeightKg()
  weightKg?: number;

  @IsOptional()
  @IsDateString()
  recordedAt?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;
}
