import { Transform } from "class-transformer";
import { IsEmail, IsOptional, IsString, MinLength } from "class-validator";

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  // One character is a whole name in Japanese (葵, 蓮).
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @MinLength(1)
  displayName?: string;
}
