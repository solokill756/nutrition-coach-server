import { IsBoolean, IsIn } from "class-validator";
import type { AdviceLanguage } from "../types";

export class AdviceQueryDto {
  @IsIn(["vi", "ja", "en"]) language!: AdviceLanguage;
}

export class AdviceConsentDto {
  @IsBoolean() allowed!: boolean;
}
