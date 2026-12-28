import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, EntityManager, Repository } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { UserHealthConditionEntity } from "../nutrition/entities/user-health-condition.entity";
import { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { normalizeGoalType } from "../nutrition/goal-type";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { isUnsafeGoalWeight, refuseHeight, refuseUnsafeGoal, withoutGeneralMinimums, withoutProteinGoal } from "../nutrition/safe-targets";
import { UserThresholdBuilderService } from "../nutrition/user-threshold-builder.service";
import { UserThresholdPersistenceService } from "../nutrition/user-threshold-persistence.service";
import { conditionKeys, sameConditions, UserHealthProfileService } from "../users/user-health-profile.service";
import { CompleteOnboardingDto } from "./dto/complete-onboarding.dto";
import { PreviewNutritionDto } from "./dto/preview-nutrition.dto";
import { UpdateBasicInfoDto } from "./dto/update-basic-info.dto";
import { UpdateGoalPreferencesDto } from "./dto/update-goal-preferences.dto";
import { UpdateHealthProfileDto } from "./dto/update-health-profile.dto";

@Injectable()
export class OnboardingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly nutritionCalculator: NutritionCalculatorService,
    private readonly thresholdBuilder: UserThresholdBuilderService,
    private readonly thresholdPersistence: UserThresholdPersistenceService,
    @InjectRepository(AppUserEntity)
    private readonly userRepo: Repository<AppUserEntity>,
    @InjectRepository(UserGoalEntity)
    private readonly goalRepo: Repository<UserGoalEntity>,
    @InjectRepository(UserHealthConditionEntity)
    private readonly healthRepo: Repository<UserHealthConditionEntity>,
    @InjectRepository(UserNutritionalThresholdEntity)
    private readonly thresholdRepo: Repository<UserNutritionalThresholdEntity>,
    private readonly healthProfile: UserHealthProfileService,
  ) {}

  async previewNutrition(userId: number, dto: PreviewNutritionDto) {
    refuseHeight(dto.heightCm, (await this.userRepo.findOne({ where: { id: userId, delFlag: false } }))?.height);
    const slug = this.nutritionCalculator.normalizeGoalType(dto.goalType);
    const plan = this.nutritionCalculator.computeNutritionPlan({
      gender: dto.gender.trim().toLowerCase(),
      age: Math.floor(dto.age),
      heightCm: dto.heightCm,
      currentWeightKg: dto.currentWeightKg,
      activityLevel: dto.activityLevel.trim().toLowerCase(),
      goalType: slug,
    });
    return withoutProteinGoal(plan, dto.conditionTypes ?? []);
  }

  async getSnapshot(userId: number) {
    const user = await this.getUser(userId);
    const activeGoal = await this.goalRepo.findOne({
      where: { userId, isActive: true },
    });
    const activeHealth = await this.healthRepo.find({
      where: { userId, isActive: true },
    });
    const activeThresholds = await this.thresholdRepo.find({
      where: { userId, isActive: true },
    });
    const storedMacros =
      activeGoal?.targetCalories != null
        ? this.nutritionCalculator.macroBreakdownFromThresholds(
            activeGoal.targetCalories,
            activeThresholds,
          )
        : null;
    const macros = storedMacros && withoutProteinGoal(storedMacros, activeHealth.map((item) => item.conditionName));

    const completedSteps = this.computeCompletedSteps(
      user,
      activeGoal,
      activeHealth.length > 0,
    );
    return {
      profileStatus: user.isProfileComplete ? "COMPLETE" : "INCOMPLETE",
      isProfileComplete: user.isProfileComplete,
      completedSteps,
      missingRequiredFields: this.getMissingFields(user, activeGoal),
      draftData: {
        displayName: user.displayName,
        gender: user.sex,
        age: user.age,
        heightCm: user.height,
        currentWeightKg: user.weight,
        goalWeightKg: user.goalWeight,
        activityLevel: user.fitnessLevel || null,
        goalType: activeGoal?.goalType || null,
        targetCalories: activeGoal?.targetCalories ?? null,
        carbsPercent: macros?.carbsPercent ?? null,
        proteinPercent: macros?.proteinPercent ?? null,
        fatPercent: macros?.fatPercent ?? null,
        conditionTypes: activeHealth.map((item) => item.conditionName),
        conditionSeverities: activeHealth.reduce<Record<string, string>>(
          (acc, item) => {
            if (item.severity?.trim()) {
              acc[item.conditionName] = item.severity.trim();
            }
            return acc;
          },
          {},
        ),
        barriers: user.allergies || [],
      },
    };
  }

  async updateBasicInfo(userId: number, dto: UpdateBasicInfoDto) {
    const changes: Partial<AppUserEntity> = {
      sex: dto.gender.trim().toLowerCase(),
      age: Math.floor(dto.age),
      height: dto.heightCm,
      weight: dto.currentWeightKg,
      updatedAt: new Date(),
    };
    if (dto.displayName !== undefined && dto.displayName !== null) {
      const trimmed = dto.displayName.trim();
      if (trimmed.length > 0) {
        changes.displayName = trimmed;
      }
    }
    await this.dataSource.transaction(async (manager) => {
      const user = await this.getUser(userId, manager);
      refuseHeight(dto.heightCm, user.height);
      if (user.startWeight == null || user.startWeight <= 0) {
        changes.startWeight = dto.currentWeightKg;
      }
      const goalWeight = await this.refuseUnsafeGoal(manager, userId, user, changes, { goalWeightKg: dto.goalWeightKg });
      if (goalWeight != null) {
        changes.goalWeight = goalWeight;
      } else if (!user.isProfileComplete && isUnsafeGoalWeight(user.goalWeight, this.bodyOf(user, changes))) {
        // The app cannot clear a goal weight before setup is complete, it only leaves it out. One that the new answers
        // rule out would then block the last step.
        changes.goalWeight = null;
      }
      if (user.isProfileComplete) await this.rebuildLimits(manager, userId, user, changes);
      await manager.update(AppUserEntity, { id: userId }, changes);
    });
    return this.buildStepSaveResponse(userId);
  }

  async updateHealthProfile(userId: number, dto: UpdateHealthProfileDto) {
    await this.dataSource.transaction(async (manager) => {
      const user = await this.getUser(userId, manager);
      const active = await manager.find(UserHealthConditionEntity, { where: { userId, isActive: true } });
      await manager.update(
        UserHealthConditionEntity,
        { userId, isActive: true },
        { isActive: false, updatedAt: new Date() },
      );
      const normalizedConditions = dto.conditionTypes
        .map((value) => value.trim())
        .filter((value) => value.length > 0);

      if (normalizedConditions.length > 0) {
        const severities = dto.conditionSeverities ?? {};
        const newRows = normalizedConditions.map((conditionName) =>
          manager.getRepository(UserHealthConditionEntity).create({
            userId,
            conditionName,
            severity:
              typeof severities[conditionName] === "string" &&
              severities[conditionName].trim().length > 0
                ? severities[conditionName].trim()
                : undefined,
            isActive: true,
          }),
        );
        await manager.save(newRows);
      }

      // Before that, complete() builds the limits.
      const after = conditionKeys(normalizedConditions);
      if (user.isProfileComplete && !sameConditions(conditionKeys(active.map((row) => row.conditionName)), after)) {
        await this.healthProfile.rebuildThresholds(manager, userId, user, {}, [...after]);
      }
    });

    return this.buildStepSaveResponse(userId);
  }

  async updateGoalPreferences(userId: number, dto: UpdateGoalPreferencesDto) {
    const slug = this.nutritionCalculator.normalizeGoalType(dto.goalType);

    await this.dataSource.transaction(async (manager) => {
      const user = await this.getUser(userId, manager);
      const fitnessLevel = dto.activityLevel.trim().toLowerCase();
      await this.refuseUnsafeGoal(manager, userId, user, {}, { goalType: slug });
      if (user.isProfileComplete) {
        await this.rebuildLimits(manager, userId, user, { fitnessLevel }, slug);
      }
      user.fitnessLevel = fitnessLevel;
      if (dto.barriers) {
        user.allergies = dto.barriers
          .map((value) => value.trim())
          .filter((value) => value.length > 0);
      }
      if (dto.mealFrequency?.trim()) {
        user.dietType = dto.mealFrequency.trim();
      }
      user.updatedAt = new Date();
      await manager.save(user);
      // A completed account keeps its limits. For a new one, complete() builds them for this goal.
      if (user.isProfileComplete) return;
      await manager.update(
        UserGoalEntity,
        { userId, isActive: true },
        { isActive: false, updatedAt: new Date() },
      );
      await manager.update(
        UserNutritionalThresholdEntity,
        { userId, isActive: true },
        { isActive: false, updatedAt: new Date() },
      );
      await manager.save(
        manager.create(UserGoalEntity, {
          userId,
          goalType: slug,
          targetCalories: null,
          startDate: new Date(),
          endDate: null,
          isActive: true,
        }),
      );
    });

    return this.buildStepSaveResponse(userId);
  }

  async complete(userId: number, _dto: CompleteOnboardingDto) {
    const snapshot = await this.getSnapshot(userId);
    if (snapshot.isProfileComplete) {
      // The app sends everything again when it got no answer. An account that lost its limits gets them back here.
      await this.dataSource.transaction(async (manager) => {
        await this.rebuildLimits(manager, userId, await this.getUser(userId, manager));
      });
      const thresholds = await this.thresholdRepo.find({
        where: { userId, isActive: true },
      });
      const plan = this.nutritionCalculator.computeNutritionPlan({
        gender: snapshot.draftData.gender,
        age: snapshot.draftData.age,
        heightCm: snapshot.draftData.heightCm,
        currentWeightKg: snapshot.draftData.currentWeightKg,
        activityLevel: snapshot.draftData.activityLevel,
        goalType: snapshot.draftData.goalType,
      });
      return {
        completed: true,
        isProfileComplete: true,
        bmr: plan.bmr,
        tdee: plan.tdee,
        goalSummary: {
          goalType: snapshot.draftData.goalType,
          thresholds: withoutGeneralMinimums(thresholds, snapshot.draftData.conditionTypes).map((item) => ({
            nutrient: item.nutrient,
            minAmount: item.minAmount,
            maxAmount: item.maxAmount,
            unit: item.unit,
          })),
        },
      };
    }

    if (snapshot.missingRequiredFields.length > 0) {
      throw new UnprocessableEntityException({
        errorKey: "onboarding.errors.missingRequiredFields",
        message: "Missing required onboarding fields",
        details: { missingRequiredFields: snapshot.missingRequiredFields },
      });
    }

    const plan = this.nutritionCalculator.computeNutritionPlan({
      gender: snapshot.draftData.gender,
      age: snapshot.draftData.age,
      heightCm: snapshot.draftData.heightCm,
      currentWeightKg: snapshot.draftData.currentWeightKg,
      activityLevel: snapshot.draftData.activityLevel,
      goalType: snapshot.draftData.goalType,
    });
    const { bmr, tdee, targetCalories: adjustedCalories } = plan;

    await this.dataSource.transaction(async (manager) => {
      const user = await this.getUser(userId, manager);
      const goal = await manager.findOne(UserGoalEntity, { where: { userId, isActive: true } });
      // Each answer was safe with the ones before it, but a later one can rule it out. Checked on the locked account,
      // because an answer can still change after the snapshot.
      refuseUnsafeGoal(this.bodyOf(user), {
        goalType: normalizeGoalType(goal?.goalType ?? null), goalWeightKg: user.goalWeight,
      });
      const { thresholds: thresholdRows } = await this.thresholdBuilder.build({
        userId,
        targetCalories: adjustedCalories,
        macroCenter: {
          proteinG: plan.proteinG,
          carbsG: plan.carbsG,
          fatG: plan.fatG,
          proteinPercent: plan.proteinPercent,
          carbsPercent: plan.carbsPercent,
          fatPercent: plan.fatPercent,
        },
        conditionTypes: snapshot.draftData.conditionTypes || [],
        gender: snapshot.draftData.gender,
        allowAutoRebalance: true,
        bodyWeightKg: snapshot.draftData.currentWeightKg ?? undefined,
      }, manager);
      await this.thresholdPersistence.replaceUserThresholds(manager, userId, thresholdRows);

      await manager.update(
        UserGoalEntity,
        { userId, isActive: true },
        { targetCalories: adjustedCalories, updatedAt: new Date() },
      );

      await manager.update(
        AppUserEntity,
        { id: userId },
        { isProfileComplete: true, updatedAt: new Date() },
      );
    });

    return {
      completed: true,
      isProfileComplete: true,
      bmr,
      tdee,
      goalSummary: {
        goalType: snapshot.draftData.goalType,
        targetCalories: adjustedCalories,
      },
    };
  }

  /** Before the account is completed nothing is in use yet, so what is stored gives no exception. */
  private async refuseUnsafeGoal(
    manager: EntityManager,
    userId: number,
    user: AppUserEntity,
    changes: Partial<AppUserEntity>,
    asked: { goalType?: string; goalWeightKg?: number | null },
  ): Promise<number | null | undefined> {
    if (user.isProfileComplete) return this.healthProfile.refuseUnsafeGoal(manager, userId, user, changes, asked);
    return refuseUnsafeGoal(this.bodyOf(user, changes), asked);
  }

  private bodyOf(user: AppUserEntity, changes: Partial<AppUserEntity> = {}) {
    return {
      age: changes.age ?? user.age,
      heightCm: changes.height ?? user.height,
      currentWeightKg: changes.weight ?? user.weight,
    };
  }

  /** For a completed account whose data changes: `user` is still the stored row and `changes` is saved after this. */
  private async rebuildLimits(
    manager: EntityManager,
    userId: number,
    user: AppUserEntity,
    changes: Partial<AppUserEntity> = {},
    goalType?: string,
  ): Promise<void> {
    const conditions = await manager.find(UserHealthConditionEntity, { where: { userId, isActive: true } });
    const keys = conditionKeys(conditions.map((row) => row.conditionName));
    await this.healthProfile.rebuildThresholds(manager, userId, user, changes, [...keys], goalType);
  }

  private async buildStepSaveResponse(userId: number) {
    const snapshot = await this.getSnapshot(userId);
    return {
      saved: true,
      profileStatus: snapshot.profileStatus,
      completedSteps: snapshot.completedSteps,
      missingRequiredFields: snapshot.missingRequiredFields,
    };
  }

  private computeCompletedSteps(
    user: AppUserEntity,
    activeGoal: UserGoalEntity | null,
    hasHealthData: boolean,
  ): number[] {
    const completed: number[] = [];
    if (user.sex && user.age && user.height && user.weight) completed.push(1);
    if (hasHealthData) completed.push(2);
    if (activeGoal && user.fitnessLevel) completed.push(3);
    if (user.isProfileComplete) completed.push(4);
    return completed;
  }

  private getMissingFields(
    user: AppUserEntity,
    activeGoal: UserGoalEntity | null,
  ): string[] {
    const missing: string[] = [];
    if (!user.sex) missing.push("gender");
    if (!user.age) missing.push("age");
    if (!user.height) missing.push("heightCm");
    if (!user.weight) missing.push("currentWeightKg");
    if (!user.fitnessLevel) missing.push("activityLevel");
    if (!activeGoal?.goalType) missing.push("goalType");
    return missing;
  }

  /** With a manager, the account also stays locked until the transaction ends, so it cannot be deleted meanwhile. */
  private async getUser(userId: number, manager?: EntityManager): Promise<AppUserEntity> {
    const where = { id: userId, delFlag: false };
    const user = manager
      ? await manager.findOne(AppUserEntity, { where, lock: { mode: "pessimistic_write" } })
      : await this.userRepo.findOne({ where });
    if (!user) {
      throw new NotFoundException({
        errorKey: "onboarding.errors.userNotFound",
        message: "User not found",
      });
    }
    return user;
  }
}
