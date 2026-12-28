import { Type } from "class-transformer";
import { IsDateString, IsOptional, IsString } from "class-validator";
import { IsBodyWeightKg } from "../../nutrition/safe-targets";

export class CreateWeightDto {
  @Type(() => Number)
  @IsBodyWeightKg()
  weightKg!: number;

  @IsDateString()
  recordedAt!: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;
}
