import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { WeightService } from "../weight/weight.service";
import type { AdviceProfile } from "./types";

/** Reads what decides which advice a person may receive. */
@Injectable()
export class AdviceProfileService {
  constructor(
    @InjectRepository(AppUserEntity) private readonly userRepo: Repository<AppUserEntity>,
    @InjectRepository(UserHealthConditionEntity)
    private readonly conditionRepo: Repository<UserHealthConditionEntity>,
    private readonly weightService: WeightService,
  ) {}

  async load(userId: number): Promise<AdviceProfile> {
    const [user, conditions, [latestWeight]] = await Promise.all([
      this.userRepo.findOne({
        where: { id: userId, delFlag: false },
        select: ["id", "age", "sex", "height", "weight", "allergies"],
      }),
      this.conditionRepo.find({ where: { userId, isActive: true } }),
      this.weightService.historyDescending(userId, 1),
    ]);
    if (!user) throw new NotFoundException("User not found");
    return {
      age: user.age,
      sex: user.sex,
      heightCm: user.height,
      weightKg: latestWeight ? Number(latestWeight.weightKg) : user.weight,
      conditions: conditions.map((condition) => condition.conditionName),
      allergies: user.allergies ?? [],
    };
  }
}
