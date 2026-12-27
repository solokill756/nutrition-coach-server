import { IsEmail, IsIn, IsOptional } from "class-validator";

export class ForgotPasswordDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsIn(["vi", "ja", "en"])
  language?: "vi" | "ja" | "en";
}
