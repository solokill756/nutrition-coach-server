import { Type } from "class-transformer";
import { IsDateString, IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";

export class AddWaterDto {
  @Type(() => Number)
  @IsInt()
  @Min(50)
  @Max(3000)
  amountMl!: number;

  @IsOptional()
  @IsDateString()
  date?: string;

  /** The same id again gets the first answer, and nothing is added twice. */
  @IsOptional() @IsUUID()
  requestId?: string;
}
