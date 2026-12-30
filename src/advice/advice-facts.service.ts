import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Between, In, Repository } from "typeorm";
import { calendarDayBounds, localDateKeyFromInstant } from "../common/date/calendar-day-bounds";
import { HydrationTargetService } from "../common/hydration/hydration-target.service";
import { ExerciseLogEntity } from "../exercise-logs/entities/exercise-log.entity";
import { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { ConditionNutrientUnitService } from "../nutrition/condition-nutrient-unit.service";
import { LogFoodEntity } from "../nutrition/entities/log-food.entity";
import { UserGoalEntity } from "../nutrition/entities/user-goal.entity";
import { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { sodiumMgToSaltG } from "../nutrition/japan-limits";
import { UNNAMED_ENTRY } from "../nutrition/log-food.service";
import { MEAL_SPLIT_SLOTS } from "../nutrition/meal-splits";
import { WaterLogService } from "../water-log/water-log.service";
import { WeightService } from "../weight/weight.service";
import { shiftDayKey } from "./advice-amounts";
import {
  AVERAGE_DAYS, buildAdviceData, type DiaryEntry, fingerprint, type SuggestDiary, WEIGHT_DAYS,
} from "./advice-facts";
import { FOOD_DAYS } from "./advice-foods";
import { adviceGate } from "./advice-gate";
import { AdviceProfileService } from "./advice-profile.service";
import type { AdviceData, LimitSource } from "./types";

const LIMIT_SOURCES: Record<UserNutritionalThresholdEntity["origin"], LimitSource> = {
  user_custom: "custom",
  admin_rule: "condition_rule",
  rebalance: "condition_rule",
  system: "japan_2025",
};

/** Reads the diary, goal and limits that advice and meal suggestions are based on. */
@Injectable()
export class AdviceFactsService {
  constructor(
    @InjectRepository(LogFoodEntity) private readonly logRepo: Repository<LogFoodEntity>,
    @InjectRepository(FoodLabelEntity) private readonly labelRepo: Repository<FoodLabelEntity>,
    @InjectRepository(UserGoalEntity) private readonly goalRepo: Repository<UserGoalEntity>,
    @InjectRepository(UserNutritionalThresholdEntity)
    private readonly thresholdRepo: Repository<UserNutritionalThresholdEntity>,
    @InjectRepository(ExerciseLogEntity) private readonly exerciseRepo: Repository<ExerciseLogEntity>,
    private readonly units: ConditionNutrientUnitService,
    private readonly profileService: AdviceProfileService,
    private readonly weightService: WeightService,
    private readonly waterLogService: WaterLogService,
    private readonly hydrationTargetService: HydrationTargetService,
  ) {}

  async load(userId: number, todayKey: string, tzOffsetMinutes: number): Promise<AdviceData> {
    return buildAdviceData(await this.loadInput(userId, todayKey, tzOffsetMinutes));
  }

  /** What advice is computed from, with all of the person's active limits. */
  async loadInput(
    userId: number, todayKey: string, tzOffsetMinutes: number,
  ): Promise<SuggestDiary & { thresholds: UserNutritionalThresholdEntity[] }> {
    const { start } = calendarDayBounds(shiftDayKey(todayKey, -FOOD_DAYS), tzOffsetMinutes);
    const { end } = calendarDayBounds(todayKey, tzOffsetMinutes);
    const { start: averageStart } = calendarDayBounds(shiftDayKey(todayKey, -AVERAGE_DAYS), tzOffsetMinutes);
    const { end: averageEnd } = calendarDayBounds(shiftDayKey(todayKey, -1), tzOffsetMinutes);
    const [profile, rows, goal, thresholds, exercise, weights, water, waterTargetMl] = await Promise.all([
      this.profileService.load(userId),
      this.logRepo.find({
        select: [
          "id", "foodId", "foodName", "mealId", "meal", "calories", "proteinG", "sodiumMg", "saturatedFatG",
          "incompleteNutrients", "loggedAt", "createdAt", "updatedAt",
        ],
        where: { userId, delFlag: false, loggedAt: Between(start, end) },
        order: { loggedAt: "DESC", id: "DESC" },
      }),
      this.goalRepo.findOne({ where: { userId, isActive: true }, order: { startDate: "DESC", id: "DESC" } }),
      // All of them, because a nutrient's name may be written in several ways.
      this.thresholdRepo.find({ where: { userId, isActive: true } }),
      this.exerciseRepo.find({
        select: ["id", "startedAt", "caloriesBurned"],
        where: { userId, delFlag: false, startedAt: Between(averageStart, averageEnd) },
      }),
      this.weightService.latestByDay(userId, shiftDayKey(todayKey, 1 - WEIGHT_DAYS), todayKey),
      this.waterLogService.history(userId, shiftDayKey(todayKey, -AVERAGE_DAYS), todayKey),
      this.hydrationTargetService.getTargetMlForUser(userId),
    ]);

    const items = await this.toItems(rows, tzOffsetMinutes);
    return {
      items,
      todayKey,
      profile,
      gate: adviceGate(profile),
      diaryKey: fingerprint(rows.map((row, index) => [
        row.id, row.foodName, row.calories, row.sodiumMg, row.saturatedFatG, row.loggedAt, row.updatedAt,
        items[index].labelScannedAt,
      ])),
      targetCalories: goal?.targetCalories ?? null,
      limits: {
        salt: this.limitOf(thresholds, "sodium", sodiumMgToSaltG),
        saturatedFat: this.limitOf(thresholds, "saturatedFat", (grams) => grams),
      },
      weights: [...weights].map(([dayKey, kg]) => ({ dayKey, kg })),
      water: water.map(({ date, amountMl }) => ({ dayKey: date, ml: amountMl })),
      waterTargetMl,
      exercise: exercise.map(({ startedAt, caloriesBurned }) =>
        ({ dayKey: localDateKeyFromInstant(startedAt, tzOffsetMinutes), kcal: Number(caloriesBurned) })),
      thresholds,
    };
  }

  /** The person's stored limit in grams. A row without a usable maximum or unit counts as no row. */
  private limitOf(
    rows: UserNutritionalThresholdEntity[], nutrient: string, toGrams: (amount: number) => number,
  ): { grams: number; source: LimitSource } | null {
    const key = this.units.normalizeNutrient(nutrient);
    const row = rows.find((candidate) => this.units.normalizeNutrient(candidate.nutrient) === key);
    if (!row?.maxAmount || row.maxAmount < 0) return null;
    try {
      // No share of energy is ever stored, so the target does not matter here.
      const { amount } = this.units.normalizeAmount(key, row.maxAmount, row.unit?.trim() || this.units.canonicalUnit(key), 0);
      return { grams: toGrams(amount), source: LIMIT_SOURCES[row.origin] };
    } catch {
      return null;
    }
  }

  private async toItems(rows: LogFoodEntity[], tzOffsetMinutes: number): Promise<DiaryEntry[]> {
    // pg returns bigint and numeric as strings.
    const foodIds = [...new Set(rows.flatMap((row) => (row.foodId === null ? [] : [Number(row.foodId)])))];
    const labels = foodIds.length > 0 ? await this.labelRepo.find({ where: { foodId: In(foodIds) } }) : [];
    const labelByFood = new Map(labels.map((label) => [Number(label.foodId), label]));
    return rows.map((row) => {
      const foodId = row.foodId === null ? null : Number(row.foodId);
      const label = foodId === null ? undefined : labelByFood.get(foodId);
      return {
        id: Number(row.id),
        // Any other number is shown as breakfast in the diary. Without a meal, the entry would not count.
        meal: MEAL_SPLIT_SLOTS[row.meal - 1] ?? "breakfast",
        dayKey: localDateKeyFromInstant(row.loggedAt, tzOffsetMinutes),
        foodId,
        name: row.foodName === UNNAMED_ENTRY ? "" : row.foodName,
        savedMeal: foodId === null && row.mealId !== null,
        calories: Number(row.calories),
        proteinG: Number(row.proteinG),
        sodiumMg: Number(row.sodiumMg),
        saturatedFatG: Number(row.saturatedFatG),
        hasSaturatedFat: row.saturatedFatG !== null,
        incompleteNutrients: row.incompleteNutrients ?? [],
        loggedCreatedAt: row.createdAt,
        label: label?.label ?? null,
        labelScannedAt: label?.scannedAt ?? null,
      };
    });
  }
}
