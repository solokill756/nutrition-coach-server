import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { isDeepStrictEqual } from "util";
import { shiftDayKey } from "../advice/advice-amounts";
import { type DiaryInput, fingerprint, type SuggestDiary } from "../advice/advice-facts";
import { AdviceFactsService } from "../advice/advice-facts.service";
import { isFilled } from "../advice/advice-gate";
import { AdviceProfileService } from "../advice/advice-profile.service";
import type { AdviceProfile } from "../advice/types";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { localDateKeyFromInstant } from "../common/date/calendar-day-bounds";
import { conditionKey } from "../nutrition/condition-key";
import type { UserNutritionalThresholdEntity } from "../nutrition/entities/user-nutritional-threshold.entity";
import { type MealSplitsFraction, resolveMealSplits } from "../nutrition/meal-splits";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import type { RankInput } from "./build-meals";
import { summarizeDay } from "./day-diary";
import { hasAccess, ineligibleReason } from "./eligibility";
import { mainOf, rebuild } from "./meal-rules";
import {
  MealSuggestionStoreService, type NewSuggestion, type StoredSuggestion, suggestionChanged, suggestionNotFound,
} from "./meal-suggestion-store.service";
import { mealByClock, nextMeal } from "./next-meal";
import { type DayLimits, eatenMeals } from "./portion";
import type { Language, MainMeal, SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";
import { dayLimits, suggestMeals } from "./suggest-meals";
import { suggestionView } from "./suggestion-view";
import type { MealSuggestionResponse } from "./types";

/** A meal chosen within this many days before today is not offered again. */
const HISTORY_DAYS = 3;

const byCodeOf = (items: SuggestItem[]) => new Map<string, SuggestItem>(items.map((item) => [item.code, item]));

/** A blank label declares nothing. */
const allergiesOf = (profile: AdviceProfile) => profile.allergies.filter(isFilled);

/**
 * Changes when anything but the diary and the foods may change which meals fit. The limits are those a meal is held
 * to, so it does not matter where they come from. A hash, so that no health data is stored with it.
 */
function profileKeyOf({ profile, gate }: DiaryInput, limits: DayLimits, splits: MealSplitsFraction): string {
  const sorted = (labels: string[]) => [...new Set(labels)].sort();
  return fingerprint([
    sorted(allergiesOf(profile).map((label) => label.trim().toLowerCase())),
    sorted(profile.conditions.filter(isFilled).map(conditionKey)),
    limits, splits, gate.blockEatLess,
  ]);
}

/** The meals of today that were logged with the button and still have an entry in the diary, under any meal. */
function eatenByButton(rows: StoredSuggestion[], { items, todayKey }: SuggestDiary): Set<MainMeal> {
  const logged = new Set(items.map(({ id }) => id));
  return new Set(rows
    .filter(({ dateKey, eatenLogIds }) => dateKey === todayKey && eatenLogIds.some((id) => logged.has(id)))
    .map(({ meal }) => meal));
}

/** What was chosen before. A meal with a food that is gone still counts, but its main dish does not. */
function historyOf(rows: StoredSuggestion[], items: SuggestItem[]): Omit<RankInput, "recentStyles"> {
  const byCode = byCodeOf(items);
  const chosen = rows.flatMap(({ options, selectedKey }) => options.filter(({ key }) => key === selectedKey));
  const mains = chosen.flatMap((option) => {
    const picks = rebuild(option, byCode);
    return picks ? [mainOf(picks).code] : [];
  });
  return { excludedKeys: new Set(chosen.map(({ key }) => key)), recentMains: new Set(mains) };
}

const isStored = (row: StoredSuggestion, { options, facts, selectedKey, profileKey }: NewSuggestion) =>
  isDeepStrictEqual(
    [row.options, row.facts, row.selectedKey, row.profileKey], [options, facts, selectedKey, profileKey],
  );

/** Suggests the next meal of the day to people who may get suggestions, and logs it when they ate it. */
@Injectable()
export class MealSuggestionService {
  constructor(
    private readonly facts: AdviceFactsService,
    private readonly profiles: AdviceProfileService,
    private readonly items: SuggestItemsService,
    private readonly store: MealSuggestionStoreService,
    private readonly calculator: NutritionCalculatorService,
    @InjectRepository(AppUserEntity) private readonly userRepo: Repository<AppUserEntity>,
    private readonly config: ConfigService,
  ) {}

  async get(
    userId: number, now: Date, tzOffsetMinutes: number, language: Language,
  ): Promise<MealSuggestionResponse> {
    if (!this.mayUse(userId)) return { state: "off" };
    const dateKey = localDateKeyFromInstant(now, tzOffsetMinutes);
    const { thresholds, ...diary } = await this.facts.loadInput(userId, dateKey, tzOffsetMinutes);
    const reason = ineligibleReason(diary.profile);
    if (reason) return { state: "ineligible", reason };

    const today = diary.items.filter(({ dayKey }) => dayKey === dateKey);
    const loggedFoodIds = new Set(today.flatMap(({ foodId }) => (foodId === null ? [] : [foodId])));
    const [user, rows, measuredFoodIds] = await Promise.all([
      this.userRepo.findOne({ where: { id: userId, delFlag: false }, select: ["id", "mealSplits"] }),
      this.store.recent(userId, shiftDayKey(dateKey, -HISTORY_DAYS)),
      this.store.measuredFoodIds([...loggedFoodIds]),
    ]);
    const limits = this.limitsOf(diary, thresholds);
    const splits = resolveMealSplits(user?.mealSplits);
    const day = summarizeDay(diary.items, dateKey, measuredFoodIds);
    const byButton = eatenByButton(rows, diary);
    const meal = nextMeal(mealByClock(now, tzOffsetMinutes), eatenMeals(day, limits.calories, splits, byButton));
    if (!meal) return { state: "done_today" };

    const [usable, all] = await Promise.all([
      this.items.forUser(userId, allergiesOf(diary.profile)), this.items.forUser(userId, []),
    ]);
    const current = rows.find((row) => row.dateKey === dateKey && row.meal === meal);
    const profileKey = profileKeyOf(diary, limits, splits);
    const input = {
      diary, meal, splits, measuredFoodIds, proteinG: limits.proteinG, items: usable, eatenByButton: byButton,
      styleByFoodId: new Map(all.map(({ foodId, style }) => [foodId, style])),
      // After a flight to the east and back, there may be rows of tomorrow.
      history: historyOf(rows.filter((row) => row !== current && row.dateKey <= dateKey), all),
    };
    const suggest = (row?: StoredSuggestion): NewSuggestion => {
      const { options, facts } = suggestMeals({
        ...input, stored: row && { ...row, sameProfile: row.profileKey === profileKey },
      });
      const kept = row && options.some(({ key }) => key === row.selectedKey) ? row : undefined;
      return {
        options, facts, profileKey,
        selectedKey: kept?.selectedKey ?? options[0]?.key ?? "", selectedByUser: kept?.selectedByUser ?? false,
      };
    };

    const saved = await this.save(userId, dateKey, meal, current, suggest);
    if (!saved) return { state: "none", meal };
    return suggestionView({
      ...saved, dateKey, meal, day, byCode: byCodeOf(usable), hasAllergies: allergiesOf(diary.profile).length > 0, language,
    });
  }

  /** Chooses a meal that was offered, if it still may be. */
  async select(userId: number, id: number, key: string): Promise<void> {
    if (!this.mayUse(userId)) throw suggestionNotFound();
    const row = await this.store.find(userId, id);
    if (!row) throw suggestionNotFound();

    const profile = await this.profiles.load(userId);
    const option = row.options.find((other) => other.key === key);
    if (!option || ineligibleReason(profile)) throw suggestionChanged();
    const items = await this.items.forUser(userId, allergiesOf(profile));
    if (!rebuild(option, byCodeOf(items))) throw suggestionChanged();
    if (!(await this.store.select(userId, id, key))) throw suggestionNotFound();
  }

  /** Logs a meal. What was eaten is a fact and no suggestion, so an allergy declared since does not matter. */
  async eat(userId: number, id: number, key: string, requestId: string): Promise<{ ids: number[]; dateKey: string }> {
    if (!this.mayUse(userId)) throw suggestionNotFound();
    return this.store.eat(userId, id, key, requestId, byCodeOf(await this.items.forUser(userId, [])));
  }

  private mayUse(userId: number): boolean {
    return hasAccess(this.config.get<string>("MEAL_SUGGESTION_ACCESS"), userId);
  }

  private limitsOf(diary: DiaryInput, thresholds: UserNutritionalThresholdEntity[]): DayLimits {
    const limits = dayLimits(diary, 0);
    const { proteinG } = this.calculator.macroBreakdownFromThresholds(limits.calories, thresholds)
      ?? this.calculator.macroBreakdownFromTargetCalories(limits.calories);
    return { ...limits, proteinG };
  }

  /** Writes the suggestion when it is new or has changed. Null when there is no meal to offer. */
  private async save(
    userId: number, dateKey: string, meal: MainMeal, current: StoredSuggestion | undefined,
    suggest: (row?: StoredSuggestion) => NewSuggestion,
  ): Promise<{ id: number; suggestion: NewSuggestion } | null> {
    let row = current;
    if (!row) {
      const first = suggest();
      if (first.options.length === 0) return null;
      row = await this.store.insert(userId, dateKey, meal, first);
    }
    // A row just added is checked too: it may be that of another request, made before the profile changed.
    const suggestion = suggest(row);
    if (!isStored(row, suggestion)) await this.store.replace(userId, row.id, suggestion);
    return suggestion.options.length > 0 ? { id: row.id, suggestion } : null;
  }
}
