import { IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from "class-validator";
import { Type } from "class-transformer";

export class CreateFoodDto {
  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  brandName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  servingSize?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  servingUnit?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  servingsPerContainer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  servingPerContainer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  servings_per_container?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  calories?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  totalFatG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  saturatedFatG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  cholesterolMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  totalCarbohydratesG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  dietaryFibersG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sugarsG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  proteinG?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sodiumMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  potassiumMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  calciumMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  ironMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  magnesiumMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  phosphorusMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  zincMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminAUg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminCMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminDUg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminEMg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminKUg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminB6Mg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vitaminB12Ug?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  folateDfeUg?: number;

  /** The same id again gets the first answer, and nothing is added twice. */
  @IsOptional() @IsUUID()
  requestId?: string;
}
