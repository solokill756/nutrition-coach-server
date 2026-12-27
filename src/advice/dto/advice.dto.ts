import { IsBoolean, IsIn } from "class-validator";
import type { AdviceFeedback } from "../advice-view";
import type { AdviceLanguage } from "../types";

export class AdviceQueryDto {
  @IsIn(["vi", "ja", "en"]) language!: AdviceLanguage;
}

export class AdviceFeedbackDto {
  @IsIn(["helpful", "not_for_me"]) value!: AdviceFeedback;
}

export class AdviceConsentDto {
  @IsBoolean() allowed!: boolean;
}
