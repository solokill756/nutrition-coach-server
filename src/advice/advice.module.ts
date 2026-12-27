import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { CommonModule } from "../common/common.module";
import { DashboardEventsModule } from "../dashboard/dashboard-events.module";
import { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { LogFoodEntity } from "../nutrition/entities/log-food.entity";
import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { OllamaModule } from "../ollama/ollama.module";
import { RetrievalModule } from "../retrieval/retrieval.module";
import { WaterLogModule } from "../water-log/water-log.module";
import { WeightModule } from "../weight/weight.module";
import { AdviceAiCallService } from "./advice-ai-call.service";
import { AdviceAiService } from "./advice-ai.service";
import { AdviceConsentService } from "./advice-consent.service";
import { AdviceFactsService } from "./advice-facts.service";
import { AdviceProfileService } from "./advice-profile.service";
import { AdviceSchemaService } from "./advice-schema.service";
import { AdviceStoreService } from "./advice-store.service";
import { AdviceController } from "./advice.controller";
import { AdviceService } from "./advice.service";

// DashboardModule imports this module, so this one must not import it back.
@Module({
  imports: [
    CommonModule,
    DashboardEventsModule,
    OllamaModule,
    RetrievalModule,
    WaterLogModule,
    WeightModule,
    TypeOrmModule.forFeature([
      AppUserEntity, FoodLabelEntity, LogFoodEntity, UserGoalEntity, UserHealthConditionEntity,
      UserNutritionalThresholdEntity,
    ]),
  ],
  controllers: [AdviceController],
  providers: [
    AdviceSchemaService, AdviceConsentService, AdviceFactsService, AdviceProfileService, AdviceStoreService, AdviceAiCallService,
    AdviceAiService, AdviceService,
  ],
  exports: [AdviceConsentService, AdviceFactsService, AdviceProfileService],
})
export class AdviceModule {}
