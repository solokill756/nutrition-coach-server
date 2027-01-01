import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, type EntityManager } from "typeorm";
import { LOCKED_ACTIVE_USER } from "../advice/active-user-sql";
import { addOnce } from "../common/database/add-once";
import { LogFoodService } from "../nutrition/log-food.service";
import { rebuild } from "./meal-rules";
import type { MainMeal, SuggestItem } from "./shop-items/types";
import type { AiReason, MealOption, SuggestionFact } from "./types";

export type StoredSuggestion = {
  id: number; dateKey: string; meal: MainMeal; options: MealOption[]; facts: SuggestionFact[]; selectedKey: string;
  selectedByUser: boolean; aiReason: AiReason | null; eatenKey: string | null; eatenLogIds: number[]; profileKey: string;
};

export type NewSuggestion = Pick<StoredSuggestion, "options" | "facts" | "selectedKey" | "selectedByUser" | "profileKey">;

type Row = {
  Id: string; DateKey: string; Meal: MainMeal; Options: MealOption[]; Facts: SuggestionFact[]; SelectedKey: string;
  SelectedByUser: boolean; AiReason: AiReason | null; EatenKey: string | null; EatenLogIds: number[] | null;
  ProfileKey: string;
};

// DateKey as text, because pg would turn a date into a Date in the server's timezone.
const SELECT = `
  SELECT "Id", "DateKey"::text AS "DateKey", "Meal", "Options", "Facts", "SelectedKey", "SelectedByUser", "AiReason",
    "EatenKey", "EatenLogIds", "ProfileKey"
  FROM "MealSuggestion" WHERE "UserId" = $1`;

const RECENT = `${SELECT} AND "DateKey" >= $2::date ORDER BY "MealSuggestion"."DateKey" DESC, "Id" DESC`;
const BY_ID = `${SELECT} AND "Id" = $2`;
// A second phone waits here until the first one has logged the meal, and then reads what it logged.
const LOCKED_BY_ID = `${BY_ID} FOR UPDATE`;
const BY_MEAL = `${SELECT} AND "DateKey" = $2::date AND "Meal" = $3`;

const INSERT = `
  INSERT INTO "MealSuggestion"
    ("UserId", "DateKey", "Meal", "Options", "Facts", "SelectedKey", "SelectedByUser", "ProfileKey")
  SELECT "Id", $2::date, $3::text, $4::jsonb, $5::jsonb, $6::text, $7::boolean, $8::text ${LOCKED_ACTIVE_USER}
  ON CONFLICT ("UserId", "DateKey", "Meal") DO NOTHING`;

// The sentence of the AI was written for the meals before, so it goes with every new calculation.
// The row must be as it was read: a choice, a meal eaten or a newer calculation since then is never overwritten.
// EatenLogIds too, because the same meal may be eaten again.
const REPLACE = `
  UPDATE "MealSuggestion" SET "Options" = $3::jsonb, "Facts" = $4::jsonb, "SelectedKey" = $5,
    "SelectedByUser" = $6, "ProfileKey" = $7, "AiReason" = NULL
  WHERE "UserId" = $1 AND "Id" = $2 AND "Options" = $8::jsonb AND "ProfileKey" = $9 AND "SelectedKey" = $10
    AND "SelectedByUser" = $11 AND "EatenKey" IS NOT DISTINCT FROM $12::text
    AND COALESCE("EatenLogIds", '[]'::jsonb) = $13::jsonb`;

const CHOOSE = `
  UPDATE "MealSuggestion" SET "SelectedKey" = $3::text, "SelectedByUser" = true
  WHERE "UserId" = $1 AND "Id" = $2 AND "Options" @> jsonb_build_array(jsonb_build_object('key', $3::text))`;

const STILL_LOGGED = `SELECT "Id" FROM "LogFood" WHERE "UserId" = $1 AND "Id" = ANY($2) AND "DelFlag" = false`;

const EATEN = `
  UPDATE "MealSuggestion" SET "EatenKey" = $3::text, "EatenLogIds" = $4::jsonb, "SelectedKey" = $3::text,
    "SelectedByUser" = true
  WHERE "UserId" = $1 AND "Id" = $2`;

// Figures from the MEXT table or from a label, where a zero is a real zero.
const MEASURED = `
  SELECT "Id" FROM "Food" WHERE "Id" = ANY($1) AND ("SourceCode" LIKE 'SHOP:%' OR "SourceCode" LIKE 'MEXT:%')`;

export const suggestionNotFound = () =>
  new NotFoundException({ errorKey: "mealSuggestion.errors.notFound", message: "Meal suggestion not found" });
export const suggestionChanged = () =>
  new ConflictException({ errorKey: "mealSuggestion.errors.changed", message: "This meal has changed" });

const toSuggestion = (row: Row): StoredSuggestion => ({
  id: Number(row.Id),
  dateKey: row.DateKey,
  meal: row.Meal,
  options: row.Options,
  facts: row.Facts,
  selectedKey: row.SelectedKey,
  selectedByUser: row.SelectedByUser,
  aiReason: row.AiReason,
  eatenKey: row.EatenKey,
  eatenLogIds: row.EatenLogIds ?? [],
  profileKey: row.ProfileKey,
});

/** Reads and writes the meals suggested to each person. Never adds a row for a deleted account. */
@Injectable()
export class MealSuggestionStoreService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly logFood: LogFoodService,
  ) {}

  /** Suggestions from `fromKey` on, newest first. */
  async recent(userId: number, fromKey: string): Promise<StoredSuggestion[]> {
    const rows: Row[] = await this.dataSource.query(RECENT, [userId, fromKey]);
    return rows.map(toSuggestion);
  }

  /** The row of this day and meal. When another request added it first, that one is kept and returned. */
  async insert(userId: number, dateKey: string, meal: MainMeal, row: NewSuggestion): Promise<StoredSuggestion> {
    const { options, facts, selectedKey, selectedByUser, profileKey } = row;
    await this.dataSource.query(INSERT,
      [userId, dateKey, meal, JSON.stringify(options), JSON.stringify(facts), selectedKey, selectedByUser, profileKey]);
    const rows: Row[] = await this.dataSource.query(BY_MEAL, [userId, dateKey, meal]);
    // No row: the account was deleted meanwhile.
    if (rows.length === 0) {
      throw new NotFoundException({ errorKey: "auth.errors.userNotFound", message: "User not found" });
    }
    return toSuggestion(rows[0]);
  }

  /** Keeps what was eaten. False, and nothing is written, when the row is no longer as it was read. */
  async replace(userId: number, was: StoredSuggestion, row: NewSuggestion): Promise<boolean> {
    const { options, facts, selectedKey, selectedByUser, profileKey } = row;
    // For an UPDATE, TypeORM answers [rows, count].
    const [, count]: [unknown, number] = await this.dataSource.query(REPLACE, [
      userId, was.id, JSON.stringify(options), JSON.stringify(facts), selectedKey, selectedByUser, profileKey,
      JSON.stringify(was.options), was.profileKey, was.selectedKey, was.selectedByUser, was.eatenKey,
      JSON.stringify(was.eatenLogIds),
    ]);
    return count > 0;
  }

  async find(userId: number, id: number): Promise<StoredSuggestion | null> {
    const rows: Row[] = await this.dataSource.query(BY_ID, [userId, id]);
    return rows.length > 0 ? toSuggestion(rows[0]) : null;
  }

  /** False when the person has no such suggestion, or it has no meal with this key. */
  async select(userId: number, id: number, key: string): Promise<boolean> {
    // For an UPDATE, TypeORM answers [rows, count].
    const [, count]: [unknown, number] = await this.dataSource.query(CHOOSE, [userId, id, key]);
    return count > 0;
  }

  /**
   * Logs every food of a meal, or none, once per request id. While an entry of an earlier press is still in the diary,
   * nothing is logged and the entries that are left are given. `items` are today's foods by code: a meal whose figures
   * are no longer those of the card is refused.
   */
  async eat(
    userId: number, id: number, key: string, requestId: string, items: ReadonlyMap<string, SuggestItem>,
  ): Promise<{ ids: number[]; dateKey: string }> {
    const request = { kind: "eatSuggestion" as const, requestId, content: { id, key } };
    return addOnce(this.dataSource.manager, userId, request, async (manager) => {
      const rows: Row[] = await manager.query(LOCKED_BY_ID, [userId, id]);
      if (rows.length === 0) throw suggestionNotFound();
      const { dateKey, meal, options, eatenLogIds } = toSuggestion(rows[0]);

      const logged = await this.stillLogged(manager, userId, eatenLogIds);
      if (logged.length > 0) return { ids: logged, dateKey };

      const option = options.find((other) => other.key === key);
      const picks = option ? rebuild(option, items) : null;
      if (!picks) throw suggestionChanged();

      const ids = await this.logFood.addFoods(manager, userId, picks.map(({ item, servings }) => ({
        foodId: item.foodId, meal, loggedOn: dateKey, numberOfServings: servings,
        ...(item.servingSize != null ? { servingSize: item.servingSize } : {}),
      })));
      await manager.query(EATEN, [userId, id, key, JSON.stringify(ids)]);
      return { ids, dateKey };
    });
  }

  /** Those of these entries that the person has not deleted, in the same order. */
  private async stillLogged(manager: EntityManager, userId: number, ids: number[]): Promise<number[]> {
    if (ids.length === 0) return [];
    const rows: { Id: string }[] = await manager.query(STILL_LOGGED, [userId, ids]);
    const left = new Set(rows.map((row) => Number(row.Id)));
    return ids.filter((logId) => left.has(logId));
  }

  /** Which of these foods have measured figures. */
  async measuredFoodIds(foodIds: number[]): Promise<Set<number>> {
    if (foodIds.length === 0) return new Set();
    const rows: { Id: string }[] = await this.dataSource.query(MEASURED, [foodIds]);
    return new Set(rows.map((row) => Number(row.Id)));
  }
}
