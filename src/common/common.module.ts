import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { WeightModule } from "../weight/weight.module";
import { HydrationTargetService } from "./hydration/hydration-target.service";
import { MailService } from "./mail/mail.service";

@Module({
  imports: [TypeOrmModule.forFeature([AppUserEntity, UserHealthConditionEntity]), WeightModule],
  providers: [HydrationTargetService, MailService],
  exports: [HydrationTargetService, MailService],
})
export class CommonModule {}
