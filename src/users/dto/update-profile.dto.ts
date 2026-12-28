import { Transform } from "class-transformer";
import {
  IsEmail,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MinLength,
  ValidateIf,
} from "class-validator";

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  // One character is a whole name in Japanese (葵, 蓮).
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @MinLength(1)
  displayName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  /** Plain password; validated in AuthService (min 8 chars → 422 if weak). */
  @IsOptional()
  @IsString()
  newPassword?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined && value !== "")
  @IsUrl({ require_protocol: true }, { message: "avatarUrl must be a valid URL" })
  avatarUrl?: string;

  /** Custom meal split (% per meal, total 100); null resets to the default. Checked in AuthService. */
  @IsOptional()
  @IsObject()
  mealSplits?: Record<string, unknown> | null;
}
