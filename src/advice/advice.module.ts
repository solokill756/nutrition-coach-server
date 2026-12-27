import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { DashboardEventsModule } from "../dashboard/dashboard-events.module";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { WeightModule } from "../weight/weight.module";
import { AdviceConsentService } from "./advice-consent.service";
import { AdviceProfileService } from "./advice-profile.service";
import { AdviceSchemaService } from "./advice-schema.service";

// DashboardModule imports this module, so this one must not import it back.
@Module({
  imports: [
    DashboardEventsModule,
    WeightModule,
    TypeOrmModule.forFeature([AppUserEntity, UserHealthConditionEntity]),
  ],
  providers: [AdviceSchemaService, AdviceConsentService, AdviceProfileService],
  exports: [AdviceConsentService, AdviceProfileService],
})
export class AdviceModule {}
