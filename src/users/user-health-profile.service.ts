import { BadRequestException, Injectable, UnauthorizedException, UnprocessableEntityException } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { validateMealSplits } from "../nutrition/meal-splits";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { isMinor, refuseHeight, refuseUnsafeGoal } from "../nutrition/safe-targets";
import { UserThresholdBuilderService } from "../nutrition/user-threshold-builder.service";
import { UserThresholdPersistenceService } from "../nutrition/user-threshold-persistence.service";
import { WeightEntity } from "../weight/entities/weight.entity";
import { UpdateUserHealthProfileDto } from "./dto/update-health-profile.dto";

function conditionKey(value: string): string {
  return value.trim().toLowerCase();
}

/** The conditions as the limits see them: spaces, case and order do not count. */
export function conditionKeys(values: string[]): Set<string> {
  return new Set(values.map(conditionKey).filter(Boolean));
}

export function sameConditions(before: Set<string>, after: Set<string>): boolean {
  return before.size === after.size && [...before].every((key) => after.has(key));
}

function distinctLabels(values: string[]): Map<string, string> {
  return new Map(values.map((value) => [conditionKey(value), value.trim()]));
}

@Injectable()
export class UserHealthProfileService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly calculator: NutritionCalculatorService,
    private readonly thresholdBuilder: UserThresholdBuilderService,
    private readonly thresholdPersistence: UserThresholdPersistenceService,
  ) {}

  async update(userId: number, dto: UpdateUserHealthProfileDto): Promise<void> {
    const mealSplits = dto.mealSplits == null ? dto.mealSplits : validateMealSplits(dto.mealSplits);
    if (dto.mealSplits != null && mealSplits === null) {
      throw new BadRequestException({
        errorKey: "users.errors.invalidMealSplits",
        message: "Meal split must contain four whole percentages totaling 100%.",
      });
    }

    await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(AppUserEntity, {
        where: { id: userId, delFlag: false },
        lock: { mode: "pessimistic_write" },
      });
      if (!user) throw new UnauthorizedException("User not found");
      if (!user.isProfileComplete) {
        throw new UnprocessableEntityException({
          errorKey: "auth.errors.profileIncomplete",
          message: "Complete onboarding before editing your health profile.",
        });
      }

      const changes: Partial<AppUserEntity> = {};
      if (dto.age !== undefined && dto.age !== user.age) changes.age = dto.age;
      if (dto.gender !== undefined && conditionKey(dto.gender) !== user.sex) changes.sex = conditionKey(dto.gender);
      if (dto.heightCm !== undefined && dto.heightCm !== user.height) {
        refuseHeight(dto.heightCm, user.height);
        changes.height = dto.heightCm;
      }
      if (dto.activityLevel !== undefined && dto.activityLevel !== user.fitnessLevel) changes.fitnessLevel = dto.activityLevel;
      const measurementsChanged = Object.keys(changes).length > 0;
      // The goal weight does not feed any target, so it never triggers a rebuild.
      if (dto.goalWeightKg !== undefined && dto.goalWeightKg !== user.goalWeight) {
        changes.goalWeight =
          await this.refuseUnsafeGoal(manager, userId, user, changes, { goalWeightKg: dto.goalWeightKg });
      }
      if (dto.allergies !== undefined) changes.allergies = [...distinctLabels(dto.allergies).values()];
      if (mealSplits !== undefined) changes.mealSplits = mealSplits;

      if (measurementsChanged || dto.conditionTypes !== undefined) {
        const active = await manager.find(UserHealthConditionEntity, { where: { userId, isActive: true } });
        const before = conditionKeys(active.map((row) => row.conditionName));
        const after = dto.conditionTypes === undefined ? before : conditionKeys(dto.conditionTypes);
        const conditionsChanged = !sameConditions(before, after);

        if (conditionsChanged) {
          const removals = active.filter((row) => !after.has(conditionKey(row.conditionName)));
          const now = new Date();
          for (const row of removals) {
            row.isActive = false;
            row.updatedAt = now;
          }
          const additions = [...after]
            .filter((key) => !before.has(key))
            .map((key) => manager.create(UserHealthConditionEntity, { userId, conditionName: key, isActive: true }));
          await manager.save(UserHealthConditionEntity, [...removals, ...additions]);
        }

        if (measurementsChanged || conditionsChanged) {
          await this.rebuildThresholds(manager, userId, user, changes, [...after]);
        }
      }

      if (Object.keys(changes).length > 0) {
        await manager.update(AppUserEntity, userId, { ...changes, updatedAt: new Date() });
      }
    });
  }

  /**
   * Refuses a goal or goal weight that is not safe for a completed account. `user` is the row as stored and `changes`
   * what is saved next to it. Gives the goal weight to save.
   */
  async refuseUnsafeGoal(
    manager: EntityManager,
    userId: number,
    user: AppUserEntity,
    changes: Partial<AppUserEntity>,
    asked: { goalType?: string; goalWeightKg?: number | null },
  ): Promise<number | null | undefined> {
    const goal = asked.goalType === undefined ? null : await this.activeGoal(manager, userId);
    return refuseUnsafeGoal({
      age: changes.age ?? user.age,
      heightCm: changes.height ?? user.height,
      currentWeightKg: (await this.latestLoggedWeight(manager, userId)) ?? changes.weight ?? user.weight,
    }, asked, {
      goalType: goal && this.calculator.normalizeGoalType(goal.goalType),
      goalWeightKg: user.goalWeight,
    });
  }

  private activeGoal(manager: EntityManager, userId: number): Promise<UserGoalEntity | null> {
    return manager.findOne(UserGoalEntity, {
      where: { userId, isActive: true },
      order: { startDate: "DESC", id: "DESC" },
    });
  }

  private async latestLoggedWeight(manager: EntityManager, userId: number): Promise<number | null> {
    const latest = await manager.findOne(WeightEntity, {
      where: { userId, delFlag: false },
      order: { recordedOn: "DESC", recordedAt: "DESC" },
      select: { weightKg: true },
    });
    const weight = Number(latest?.weightKg);
    return weight > 0 ? weight : null;
  }

  /**
   * Rebuilds the person's limits and calorie target. `user` is the row as stored and `changes` what the caller, who
   * holds the lock on the user, saves next to it. A `goalType` other than the current one starts a new goal.
   */
  async rebuildThresholds(
    manager: EntityManager,
    userId: number,
    user: AppUserEntity,
    changes: Partial<AppUserEntity>,
    conditionTypes: string[],
    goalType?: string,
  ): Promise<void> {
    const goal = await this.activeGoal(manager, userId);
    const loggedWeight = await this.latestLoggedWeight(manager, userId);
    const oldInput = {
      age: user.age,
      gender: user.sex,
      heightCm: user.height,
      currentWeightKg: loggedWeight ?? user.weight,
      activityLevel: user.fitnessLevel,
      goalType: goal?.goalType ?? "maintenance",
    };
    const oldPlan = this.calculator.computeNutritionPlan(oldInput);
    const currentWeightKg = loggedWeight ?? changes.weight ?? user.weight;
    const age = changes.age ?? oldInput.age;
    const plan = this.calculator.computeNutritionPlan({
      ...oldInput,
      age,
      gender: changes.sex ?? oldInput.gender,
      heightCm: changes.height ?? oldInput.heightCm,
      currentWeightKg,
      activityLevel: changes.fitnessLevel ?? oldInput.activityLevel,
      goalType: goalType ?? oldInput.goalType,
    });

    // Goal rows older than the customCalories flag do not mark manual calories, so
    // a stored target that differs from the computed one also survives profile edits.
    // Under 18 there are no own calories, so a stored number gives way to the calculated one.
    const storedCalories = Number(goal?.targetCalories);
    const isCalculated = storedCalories === oldPlan.targetCalories
      || storedCalories === this.calculator.targetBeforeSafetyRules(oldInput);
    const keepsOwn = !isMinor(age) && storedCalories > 0 && Boolean(goal?.customCalories || !isCalculated);
    const customCalories = keepsOwn && Boolean(goal?.customCalories);
    const targetCalories = keepsOwn ? storedCalories : plan.targetCalories;
    const scale = (grams: number) => Math.round(grams * targetCalories / plan.targetCalories * 10) / 10;
    const { thresholds } = await this.thresholdBuilder.build({
      userId,
      targetCalories,
      macroCenter: {
        proteinG: scale(plan.proteinG),
        carbsG: scale(plan.carbsG),
        fatG: scale(plan.fatG),
        proteinPercent: plan.proteinPercent,
        carbsPercent: plan.carbsPercent,
        fatPercent: plan.fatPercent,
      },
      conditionTypes,
      gender: changes.sex ?? oldInput.gender,
      allowAutoRebalance: true,
      bodyWeightKg: currentWeightKg ?? undefined,
    }, manager);
    await this.thresholdPersistence.replaceUserThresholds(manager, userId, thresholds, { preserveCustom: true });

    const newGoalType = goalType ?? oldInput.goalType;
    if (!goal || goal.goalType !== newGoalType) {
      await manager.update(UserGoalEntity, { userId, isActive: true }, { isActive: false, updatedAt: new Date() });
      await manager.save(UserGoalEntity, manager.create(UserGoalEntity, {
        userId, goalType: newGoalType, targetCalories, customCalories,
        startDate: new Date(), isActive: true,
      }));
    } else if (goal.targetCalories !== targetCalories || (goal.customCalories && !customCalories)) {
      await manager.update(UserGoalEntity, goal.id, {
        targetCalories, ...(goal.customCalories && { customCalories }), updatedAt: new Date(),
      });
    }
  }
}
