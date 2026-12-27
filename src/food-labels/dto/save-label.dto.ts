import { Type } from "class-transformer";
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsObject, IsString, MaxLength, Min, ValidateBy, ValidateIf,
  ValidateNested, ValidationArguments,
} from "class-validator";
import type { SaveLabelInput } from "../food-labels.service";
import { ALLERGEN_KEYS, nutrientLimits } from "../parse-reading";
import type { AllergenHit, AllergenKey, LabelBasis, LabelNutrients } from "../types";

const MAX_NAME = 200;
const MAX_INGREDIENTS = 5000;
const MAX_EVIDENCE = 200;
const MAX_ALLERGENS = 50;
const MAX_BARCODE = 20;

/** The key must be present: `null` skips the other rules, `undefined` does not. */
const Nullable = () => ValidateIf((_object, value) => value !== null);

/** A finite number from 0 up, or null. */
function NullableAmount(): PropertyDecorator {
  return (target, key) => {
    Nullable()(target, key);
    IsNumber()(target, key);
    Min(0)(target, key);
  };
}

/** The parser's upper limits, which depend on what the label's numbers are given for. */
const WithinNutrientLimits = () => ValidateBy({
  name: "withinNutrientLimits",
  validator: {
    validate(nutrients: unknown, args?: ValidationArguments): boolean {
      const limits = nutrientLimits((args!.object as SaveLabelDto).basis?.kind);
      return Object.entries(nutrients ?? {}).every(
        ([key, value]) => typeof value !== "number" || value <= limits[key as keyof LabelNutrients]);
    },
  },
});

class LabelBasisDto implements LabelBasis {
  @IsIn(["package", "serving", "100g", "100ml"]) kind!: LabelBasis["kind"];
  @NullableAmount() servingAmount!: number | null;
  @NullableAmount() servingsPerPackage!: number | null;
  @NullableAmount() packageAmount!: number | null;
  @Nullable() @IsIn(["g", "ml"]) amountUnit!: "g" | "ml" | null;
}

class LabelNutrientsDto implements LabelNutrients {
  @NullableAmount() calories!: number | null;
  @NullableAmount() proteinG!: number | null;
  @NullableAmount() fatG!: number | null;
  @NullableAmount() carbsG!: number | null;
  @NullableAmount() saltG!: number | null;
  @NullableAmount() sugarsG!: number | null;
  @NullableAmount() fiberG!: number | null;
  @NullableAmount() saturatedFatG!: number | null;
}

class AllergenHitDto implements AllergenHit {
  @IsIn(Object.keys(ALLERGEN_KEYS)) key!: AllergenKey;
  @IsString() @MaxLength(MAX_EVIDENCE) evidence!: string;
  @IsIn(["contains", "may_contain"]) level!: AllergenHit["level"];
}

/**
 * The whole object is stored as the label, so every field is listed and nothing else is accepted.
 * `IsObject` is needed besides `ValidateNested`, which would accept an array of valid objects.
 */
export class SaveLabelDto implements SaveLabelInput {
  @IsString() @MaxLength(MAX_NAME) nameJa!: string;
  @IsString() @MaxLength(MAX_NAME) nameVi!: string;
  @IsString() @MaxLength(MAX_NAME) nameEn!: string;
  @IsString() @MaxLength(MAX_NAME) brand!: string;

  @IsObject() @ValidateNested() @Type(() => LabelBasisDto)
  basis!: LabelBasisDto;

  @IsObject() @ValidateNested() @Type(() => LabelNutrientsDto) @WithinNutrientLimits()
  nutrients!: LabelNutrientsDto;

  @IsBoolean() estimated!: boolean;
  @IsString() @MaxLength(MAX_INGREDIENTS) ingredientsJa!: string;
  @IsString() @MaxLength(MAX_INGREDIENTS) ingredientsVi!: string;
  @IsString() @MaxLength(MAX_INGREDIENTS) ingredientsEn!: string;

  @IsArray() @ArrayMaxSize(MAX_ALLERGENS) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => AllergenHitDto)
  allergens!: AllergenHitDto[];

  @IsBoolean() ingredientsComplete!: boolean;
  @IsBoolean() ingredientsConfirmed!: boolean;

  @Nullable() @IsString() @MaxLength(MAX_BARCODE)
  barcode!: string | null;

  @IsIn(["ai", "manual"]) source!: "ai" | "manual";
}
