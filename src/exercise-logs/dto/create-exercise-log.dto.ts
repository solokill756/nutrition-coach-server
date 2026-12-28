import { Type } from "class-transformer";
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsUUID, Min } from "class-validator";

export class CreateExerciseLogDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  exerciseId!: number;

  @IsOptional()
  @IsDateString()
  startedAt?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  minutesPerformed!: number;

  @IsOptional()
  @IsIn(["manual", "ai", "device"])
  source?: "manual" | "ai" | "device";

  /** The same id again gets the first answer, and nothing is added twice. */
  @IsOptional() @IsUUID()
  requestId?: string;
}
