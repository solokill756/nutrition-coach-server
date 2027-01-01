import { Type } from "class-transformer";
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, NotContains,
  ValidateBy, ValidateIf, ValidateNested, ValidationArguments,
} from "class-validator";
import { ROLES, STYLES } from "../food-kind";
import type { SaveLabelInput } from "../food-labels.service";
import {
  MAX_BASIS_AMOUNT, MAX_EVIDENCE_LENGTH, MAX_INGREDIENTS_LENGTH, MAX_NAME_LENGTH, MAX_SERVINGS_PER_PACKAGE,
} from "../limits";
import { ALLERGEN_KEYS, nutrientLimits } from "../parse-reading";
import type { AllergenHit, AllergenKey, ChosenKind, LabelBasis, LabelNutrients, SavedKind } from "../types";

const MAX_ALLERGENS = 50;
const MAX_BARCODE = 20;

/** The key must be present: `null` skips the other rules, `undefined` does not. */
const Nullable = () => ValidateIf((_object, value) => value !== null);

/** A string of at most `max` characters. Postgres cannot store a NUL character or a lone surrogate. */
function Text(max: number): PropertyDecorator {
  return (target, key) => {
    IsString()(target, key);
    MaxLength(max)(target, key);
    NotContains("\0")(target, key);
    Matches(/^\P{Surrogate}*$/u)(target, key);
  };
}

/** A finite number from 0 up to `max`, or null. */
function NullableAmount(max?: number): PropertyDecorator {
  return (target, key) => {
    Nullable()(target, key);
    IsNumber()(target, key);
    Min(0)(target, key);
    if (max !== undefined) Max(max)(target, key);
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
  @NullableAmount(MAX_BASIS_AMOUNT) servingAmount!: number | null;
  @NullableAmount(MAX_SERVINGS_PER_PACKAGE) servingsPerPackage!: number | null;
  @NullableAmount(MAX_BASIS_AMOUNT) packageAmount!: number | null;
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
  @Text(MAX_EVIDENCE_LENGTH) evidence!: string;
  @IsIn(["contains", "may_contain"]) level!: AllergenHit["level"];
}

/** Not every role needs a style and vegetables. The service stores no kind when one that is needed is missing. */
class ChosenKindDto implements ChosenKind {
  @IsIn([...ROLES, "none"]) role!: ChosenKind["role"];
  @IsOptional() @IsIn(STYLES) style!: ChosenKind["style"];
  @IsOptional() @IsBoolean() hasVegetables!: boolean;
}

class SentKindDto extends ChosenKindDto {
  @IsIn(["ai", "person"]) by!: SavedKind["by"];
}

/**
 * All but the barcode, the source and the kind is stored as the label, so every field is listed and nothing else is accepted.
 * `IsObject` is needed besides `ValidateNested`, which would accept an array of valid objects.
 */
export class SaveLabelDto implements SaveLabelInput {
  @Text(MAX_NAME_LENGTH) nameJa!: string;
  @Text(MAX_NAME_LENGTH) nameVi!: string;
  @Text(MAX_NAME_LENGTH) nameEn!: string;
  @Text(MAX_NAME_LENGTH) brand!: string;

  @IsObject() @ValidateNested() @Type(() => LabelBasisDto)
  basis!: LabelBasisDto;

  @IsObject() @ValidateNested() @Type(() => LabelNutrientsDto) @WithinNutrientLimits()
  nutrients!: LabelNutrientsDto;

  @IsBoolean() estimated!: boolean;
  @Text(MAX_INGREDIENTS_LENGTH) ingredientsJa!: string;
  @Text(MAX_INGREDIENTS_LENGTH) ingredientsVi!: string;
  @Text(MAX_INGREDIENTS_LENGTH) ingredientsEn!: string;

  @IsArray() @ArrayMaxSize(MAX_ALLERGENS) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => AllergenHitDto)
  allergens!: AllergenHitDto[];

  @IsBoolean() ingredientsComplete!: boolean;
  @IsBoolean() ingredientsConfirmed!: boolean;

  @Nullable() @Text(MAX_BARCODE)
  barcode!: string | null;

  @IsIn(["ai", "manual"]) source!: "ai" | "manual";

  /**
   * Left out by apps from before it existed: the stored kind then stays. Null empties it,
   * but not what the person chose for a food that a new label finds by its barcode.
   */
  @IsOptional() @IsObject() @ValidateNested() @Type(() => SentKindDto)
  kind?: SentKindDto | null;
}

/** A kind that the person chooses for a food already saved. */
export class SetKindDto {
  @Nullable() @IsObject() @ValidateNested() @Type(() => ChosenKindDto)
  kind!: ChosenKindDto | null;
}

/** For a new label only: changing one can be repeated anyway. */
export class CreateLabelDto extends SaveLabelDto {
  /** The same id again gets the first answer, and nothing is added twice. */
  @IsOptional() @IsUUID()
  requestId?: string;
}
