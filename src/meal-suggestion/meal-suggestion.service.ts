import { Injectable, Logger } from "@nestjs/common";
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
import { isStarch, mainOf, rebuild } from "./meal-rules";
import {
  MealSuggestionStoreService, type NewSuggestion, type StoredSuggestion, suggestionChanged, suggestionNotFound,
} from "./meal-suggestion-store.service";
import { mealByClock, nextMeal } from "./next-meal";
import { type DayLimits, eatenMeals } from "./portion";
import { SHOP_SOURCE_PREFIX } from "./shop-items/shop-source";
import type { Language, MainMeal, SuggestItem } from "./shop-items/types";
import { SuggestItemsService } from "./suggest-items.service";
import { dayLimits, type SuggestInput, suggestMeals } from "./suggest-meals";
import { suggestionView } from "./suggestion-view";
import type { MealSuggestionResponse } from "./types";

/** A meal chosen within this many days before today is not offered again. */
const HISTORY_DAYS = 3;
/** How often one request tries to write, each time from a fresh read, when the stored suggestion keeps changing. */
const WRITE_TRIES = 3;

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

/**
 * What was chosen before. The main dish is left out when a food of the meal is gone, or when none of them is a starch
 * or a full meal any more.
 */
function historyOf(rows: StoredSuggestion[], items: SuggestItem[]): Omit<RankInput, "recentStyles"> {
  const byCode = byCodeOf(items);
  const chosen = rows.flatMap(({ options, selectedKey }) => options.filter(({ key }) => key === selectedKey));
  const mains = chosen.flatMap((option) => {
    const picks = rebuild(option, byCode);
    return picks?.some(({ item }) => isStarch(item)) ? [mainOf(picks).code] : [];
  });
  return { excludedKeys: new Set(chosen.map(({ key }) => key)), recentMains: new Set(mains) };
}

const isStored = (row: StoredSuggestion, { options, facts, selectedKey, profileKey }: NewSuggestion) =>
  isDeepStrictEqual(
    [row.options, row.facts, row.selectedKey, row.profileKey], [options, facts, selectedKey, profileKey],
  );

/** The meals to offer now: the stored ones while all of them fit, or new ones. The choice stays while it fits. */
function calculateSuggestion(
  input: Omit<SuggestInput, "stored">, profileKey: string, row?: StoredSuggestion,
): NewSuggestion {
  const { options, facts } = suggestMeals({
    ...input, stored: row && { ...row, sameProfile: row.profileKey === profileKey },
  });
  const kept = row && options.some(({ key }) => key === row.selectedKey) ? row : undefined;
  return {
    options, facts, profileKey,
    selectedKey: kept?.selectedKey ?? options[0]?.key ?? "", selectedByUser: kept?.selectedByUser ?? false,
  };
}

/** Suggests the next meal of the day to people who may get suggestions, and logs it when they ate it. */
@Injectable()
export class MealSuggestionService {
  private readonly logger = new Logger(MealSuggestionService.name);
  private hasWarnedOfNoFoods = false;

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
    for (let tries = 0; tries < WRITE_TRIES; tries += 1) {
      const { answer, isStale } = await this.suggest(userId, now, tzOffsetMinutes, language, true);
      if (!isStale) return answer;
    }
    return (await this.suggest(userId, now, tzOffsetMinutes, language, false)).answer;
  }

  /** `isStale`: the stored suggestion changed since it was read, so this one was not written. */
  private async suggest(
    userId: number, now: Date, tzOffsetMinutes: number, language: Language, mayReplace: boolean,
  ): Promise<{ answer: MealSuggestionResponse; isStale: boolean }> {
    const final = (answer: MealSuggestionResponse) => ({ answer, isStale: false });
    const dateKey = localDateKeyFromInstant(now, tzOffsetMinutes);
    // Read before everything else, so that a row is never replaced by what an older profile or diary gives.
    const rows = await this.store.recent(userId, shiftDayKey(dateKey, -HISTORY_DAYS));
    const { thresholds, ...diary } = await this.facts.loadInput(userId, dateKey, tzOffsetMinutes);
    const reason = ineligibleReason(diary.profile);
    if (reason) return final({ state: "ineligible", reason });

    const today = diary.items.filter(({ dayKey }) => dayKey === dateKey);
    const loggedFoodIds = new Set(today.flatMap(({ foodId }) => (foodId === null ? [] : [foodId])));
    const [user, measuredFoodIds] = await Promise.all([
      this.userRepo.findOne({ where: { id: userId, delFlag: false }, select: ["id", "mealSplits"] }),
      this.store.measuredFoodIds([...loggedFoodIds]),
    ]);
    const limits = this.limitsOf(diary, thresholds);
    const splits = resolveMealSplits(user?.mealSplits);
    const day = summarizeDay(diary.items, dateKey, measuredFoodIds);
    const byButton = eatenByButton(rows, diary);
    const meal = nextMeal(mealByClock(now, tzOffsetMinutes), eatenMeals(day, limits.calories, splits, byButton));
    if (!meal) return final({ state: "done_today" });

    const allergies = allergiesOf(diary.profile);
    const everyFood = this.items.forUser(userId, []);
    const [items, all] = await Promise.all([
      allergies.length ? this.items.forUser(userId, allergies) : everyFood, everyFood,
    ]);
    this.warnWithoutShopFoods(all);
    const current = rows.find((row) => row.dateKey === dateKey && row.meal === meal);
    const calculate = (row?: StoredSuggestion) => calculateSuggestion({
      diary, meal, items, splits, measuredFoodIds, proteinG: limits.proteinG, eatenByButton: byButton,
      styleByFoodId: new Map(all.map(({ foodId, style }) => [foodId, style])),
      // After a flight to the east and back, there may be rows of tomorrow.
      history: historyOf(rows.filter((other) => other !== current && other.dateKey <= dateKey), all),
    }, profileKeyOf(diary, limits, splits), row);

    const first = current ? null : calculate();
    if (first?.options.length === 0) return final({ state: "none", meal });
    // The row that comes back may be that of another request, so it is checked like one that was read.
    const row = current ?? await this.store.insert(userId, dateKey, meal, first!);
    const suggestion = calculate(row);
    const isSaved = isStored(row, suggestion)
      || (current !== undefined && mayReplace && await this.store.replace(userId, current, suggestion));
    const answer: MealSuggestionResponse = suggestion.options.length === 0 ? { state: "none", meal } : suggestionView({
      id: row.id, suggestion, dateKey, meal, day, byCode: byCodeOf(items), hasAllergies: allergies.length > 0, language,
    });
    return { answer, isStale: !isSaved };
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

  /** The import was never run, so nobody gets a meal. Said once, not for every request. */
  private warnWithoutShopFoods(items: SuggestItem[]): void {
    if (this.hasWarnedOfNoFoods || items.some(({ code }) => code.startsWith(SHOP_SOURCE_PREFIX))) return;
    this.hasWarnedOfNoFoods = true;
    this.logger.warn("[MEAL-SUGGESTION] reason=no_shop_foods");
  }

  private limitsOf(diary: DiaryInput, thresholds: UserNutritionalThresholdEntity[]): DayLimits {
    const limits = dayLimits(diary, 0);
    const { proteinG } = this.calculator.macroBreakdownFromThresholds(limits.calories, thresholds)
      ?? this.calculator.macroBreakdownFromTargetCalories(limits.calories);
    return { ...limits, proteinG };
  }
}
