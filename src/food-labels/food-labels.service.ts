import {
  BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, EntityManager } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { addOnce } from "../common/database/add-once";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { assessAllergies, detectAllergens, mergeHits } from "./allergens";
import { normalizeBarcode } from "./barcode";
import { FoodLabelEntity } from "./entities/food-label.entity";
import { normalizeKind } from "./food-kind";
import type { AllergyCheck, ChosenKind, RefusedKind, SavedKind, SavedLabel } from "./types";
import { PortionInfo, portionInfo, saltToSodiumMg } from "./units";

/** Without `kind`, as older apps send it, the stored kind stays. */
export type SaveLabelInput = SavedLabel & {
  barcode: string | null; source: "ai" | "manual"; kind?: (ChosenKind & { by: SavedKind["by"] }) | null;
};

export type LabelView = Omit<SaveLabelInput, "kind"> & {
  kind: SavedKind | null;
  foodId: number; scannedAt: string; owned: boolean; portion: PortionInfo; allergyChecks: AllergyCheck[];
};

const OWN_FOOD_BY_BARCODE = `
  SELECT f."Id" AS "id" FROM "Food" f
  JOIN "FoodLabel" fl ON fl."FoodId" = f."Id"
  WHERE f."UserId" = $1 AND f."DelFlag" = false AND fl."Barcode" = $2
  ORDER BY fl."ScannedAt" DESC
  LIMIT 1`;

// The caller's own food first, then the newest scan of anybody else. What a person typed in without a label is not passed on.
const FOOD_BY_BARCODE = `
  SELECT f."Id" AS "id", COALESCE(f."UserId" = $1, false) AS "owned" FROM "Food" f
  JOIN "FoodLabel" fl ON fl."FoodId" = f."Id"
  WHERE f."DelFlag" = false AND fl."Barcode" = $2 AND (f."UserId" = $1 OR ($3 AND fl."Source" = 'ai'))
  ORDER BY "owned" DESC, fl."ScannedAt" DESC
  LIMIT 1`;

/** Label reads per user and day. It caps the cost of the AI. */
const DAILY_READ_LIMIT = 30;

// One statement, so that concurrent requests cannot pass the limit. No row comes back once it is reached.
const CLAIM_READ = `
  INSERT INTO "FoodLabelRead" ("UserId", "DateKey", "Count") VALUES ($1, $2, 1)
  ON CONFLICT ("UserId", "DateKey") DO UPDATE SET "Count" = "FoodLabelRead"."Count" + 1
  WHERE "FoodLabelRead"."Count" < ${DAILY_READ_LIMIT}
  RETURNING "Count"`;

// Food columns a label never states. Kept values would belong to the old serving.
const NOT_ON_LABEL = {
  cholesterol: null, potassium: null, calcium: null, iron: null, magnesium: null, phosphorus: null, zinc: null,
  vitaminA: null, vitaminC: null, vitaminD: null, vitaminE: null, vitaminK: null, vitaminB6: null,
  vitaminB12: null, folateDfe: null, fdcId: null,
};

function badRequest(key: string, message: string): BadRequestException {
  return new BadRequestException({ errorKey: `foodLabels.errors.${key}`, message });
}

const notFound = () =>
  new NotFoundException({ errorKey: "foodLabels.errors.notFound", message: "Food not found" });

/** A blank barcode means the food has none. */
function parseBarcode(raw: string | null): ReturnType<typeof normalizeBarcode> {
  if (!raw?.trim()) return null;
  const barcode = normalizeBarcode(raw);
  if (!barcode) throw badRequest("invalidBarcode", "This barcode is not valid.");
  return barcode;
}

/** Vietnamese name with the Japanese one in brackets, so that food search finds either. */
export function parseFoodName({ nameVi, nameJa, nameEn }: Pick<SavedLabel, "nameVi" | "nameJa" | "nameEn">): string {
  const [vi, ja, en] = [nameVi.trim(), nameJa.trim(), nameEn.trim()];
  const name = vi && ja && vi !== ja ? `${vi} (${ja})` : vi || ja || en;
  if (!name) throw badRequest("nameRequired", "A food name is required.");
  return name;
}

/** What is stored as the label: allergens are re-detected, and a blank list is never complete. */
function toSavedLabel(reading: SavedLabel): SavedLabel {
  const hasIngredients = reading.ingredientsJa.trim() !== "";
  return {
    ...reading,
    allergens: mergeHits(reading.allergens, detectAllergens(reading.ingredientsJa)),
    ingredientsComplete: hasIngredients && reading.ingredientsComplete,
    ingredientsConfirmed: hasIngredients && reading.ingredientsConfirmed,
  };
}

/** What the `Food` row of a label holds, without its name. */
export function foodValuesOf(label: SavedLabel) {
  const portion = portionInfo(label.basis);
  const { calories, proteinG, fatG, carbsG, fiberG, saltG, sugarsG, saturatedFatG } = label.nutrients;
  // These Food columns cannot be null; the label keeps which numbers were not printed.
  return {
    ...NOT_ON_LABEL,
    category: label.brand.trim() || null,
    calories,
    protein: proteinG ?? 0,
    fat: fatG ?? 0,
    carbs: carbsG ?? 0,
    fiber: fiberG ?? 0,
    sodium: saltToSodiumMg(saltG ?? 0),
    sugars: sugarsG,
    saturatedFat: saturatedFatG,
    servingSize: portion.servingSize,
    servingUnit: portion.servingUnit,
    servingsPerContainer: portion.servingsPerPackage ?? 1,
    isVerified: false,
  };
}

const REFUSED: RefusedKind = { role: "none", style: "other", hasVegetables: false, by: "person" };

/** What is stored as the kind: null when it is skipped or not complete. */
function toSavedKind(kind: ChosenKind | null, by: SavedKind["by"]): SavedKind | null {
  if (kind?.role === "none") return { ...REFUSED };
  const known = normalizeKind(kind);
  return known && { ...known, by };
}

/** What somebody else chose is only a guess for the caller, and what they refused says nothing about the food. */
function kindForOthers(kind: SavedKind | null): SavedKind | null {
  return kind && kind.role !== "none" ? { ...kind, by: "ai" } : null;
}

@Injectable()
export class FoodLabelsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Counts one AI read for the user's day, or throws 429 when none is left. */
  async claimRead(userId: number, dateKey: string): Promise<void> {
    const rows = await this.dataSource.query(CLAIM_READ, [userId, dateKey]);
    if (rows.length === 0) {
      throw new HttpException(
        { errorKey: "foodLabels.errors.dailyLimit", message: "You have used all label reads for today." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Writes the food and its label together. Updates `foodId` when given, else the caller's food with the
   * same barcode, else creates one. A store's own barcode never picks the food: shops reuse them.
   */
  async save(userId: number, input: SaveLabelInput, foodId?: number): Promise<LabelView> {
    return this.dataSource.transaction(this.writer(userId, input, foodId));
  }

  /** `save` for a new label, once per request id when there is one. */
  async create(userId: number, { requestId, ...input }: SaveLabelInput & { requestId?: string }): Promise<LabelView> {
    if (!requestId) return this.save(userId, input);
    const write = this.writer(userId, input);
    let view: LabelView | undefined;
    // Only the food id is kept with the request: the view holds what the person is allergic to.
    const request = { kind: "saveLabel" as const, requestId, content: input };
    const { foodId } = await addOnce(this.dataSource.manager, userId, request, async (manager) => {
      view = await write(manager);
      return { foodId: view.foodId };
    });
    return view ?? this.storedView(userId, foodId);
  }

  /** The saved label with this barcode, or 404. A store's own barcode finds the caller's foods only: shops reuse them. */
  async findByBarcode(userId: number, raw: string): Promise<LabelView> {
    const barcode = parseBarcode(raw);
    if (!barcode) throw badRequest("invalidBarcode", "This barcode is not valid.");
    const [match] = await this.dataSource.query(FOOD_BY_BARCODE, [userId, barcode.code, !barcode.inStore]);
    if (!match) throw notFound();
    return this.storedView(userId, Number(match.id), match.owned);
  }

  /** The label of the caller's own food, or 404. */
  async findOwn(userId: number, foodId: number): Promise<LabelView> {
    await this.requireOwnFood(this.dataSource.manager, userId, foodId);
    return this.storedView(userId, foodId);
  }

  /** Stores what the person chose as the kind of their own food. The label, its scan date and the food stay as they are. */
  async setKind(userId: number, foodId: number, kind: ChosenKind | null): Promise<LabelView> {
    const { manager } = this.dataSource;
    await this.requireOwnFood(manager, userId, foodId);
    await manager.update(FoodLabelEntity, { foodId }, { kind: toSavedKind(kind, "person") });
    return this.storedView(userId, foodId);
  }

  /** The label as it is now. It is still there when its food was deleted. */
  private async storedView(userId: number, foodId: number, owned = true): Promise<LabelView> {
    const stored = await this.dataSource.manager.findOne(FoodLabelEntity, { where: { foodId } });
    if (!stored) throw notFound();
    return this.toView(this.dataSource.manager, userId, foodId, stored, owned);
  }

  private async toView(
    manager: EntityManager, userId: number, foodId: number,
    { label, barcode, source, kind, scannedAt }: Omit<FoodLabelEntity, "foodId">, owned = true,
  ): Promise<LabelView> {
    const user = await manager.findOne(AppUserEntity, {
      where: { id: userId }, select: { id: true, allergies: true },
    });
    return {
      ...label,
      barcode,
      source,
      kind: owned ? kind : kindForOthers(kind),
      foodId,
      scannedAt: scannedAt.toISOString(),
      owned,
      portion: portionInfo(label.basis),
      allergyChecks: assessAllergies(user?.allergies ?? [], label),
    };
  }

  /** Checks the input at once, and gives the function that writes it in a transaction. */
  private writer(userId: number, input: SaveLabelInput, foodId?: number): (manager: EntityManager) => Promise<LabelView> {
    const { barcode: rawBarcode, source, kind: rawKind, ...reading } = input;
    const parsed = parseBarcode(rawBarcode);
    const barcode = parsed?.code ?? null;
    const matchBarcode = foodId === undefined && parsed && !parsed.inStore ? parsed.code : null;
    const foodName = parseFoodName(reading);
    const { calories } = reading.nutrients;
    if (calories === null) throw badRequest("caloriesRequired", "Calories are required.");

    const label = toSavedLabel(reading);
    // `calories` again, because only here is it known not to be null.
    const values = { ...foodValuesOf(label), foodName, calories };
    const sentKind = rawKind && toSavedKind(rawKind, rawKind.by);
    const isPersonsChoice = rawKind?.by === "person" || sentKind?.by === "person";
    const scannedAt = new Date();

    return async (manager) => {
      if (matchBarcode) {
        // Held until commit, so two first saves of one barcode cannot both create a food.
        const key = `food-label:${userId}:${matchBarcode}`;
        await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
      }
      const existing = await this.findFoodToUpdate(manager, userId, matchBarcode, foodId);
      const food = existing
        ? Object.assign(existing, values, { updatedAt: scannedAt })
        : manager.create(FoodNutritionEntity, { ...values, userId, delFlag: false });
      const savedId = Number((await manager.save(FoodNutritionEntity, food)).id);
      // An upsert, because save() would not match the string id that pg returns for a bigint.
      const row = { foodId: savedId, barcode, source, label, scannedAt };
      // Found by its barcode, the app may not have known the food, nor what the person chose for it.
      const keepsKind = sentKind === undefined || (foodId === undefined && existing !== null && !isPersonsChoice
        && (await this.storedKind(manager, savedId, true))?.by === "person");
      // Only a column with a value is overwritten, so without a kind in the row the stored one stays.
      await manager.upsert(FoodLabelEntity, keepsKind ? row : { ...row, kind: sentKind }, ["foodId"]);
      const kind = keepsKind ? await this.storedKind(manager, savedId) : sentKind;

      return this.toView(manager, userId, savedId, { label, barcode, source, kind, scannedAt });
    };
  }

  /** With `hold`, nobody else can change it until the transaction ends. */
  private async storedKind(manager: EntityManager, foodId: number, hold = false): Promise<SavedKind | null> {
    const stored = await manager.findOne(FoodLabelEntity, {
      where: { foodId }, select: { foodId: true, kind: true }, ...(hold && { lock: { mode: "pessimistic_write" } }),
    });
    return stored?.kind ?? null;
  }

  private findOwnFood(manager: EntityManager, userId: number, id: number): Promise<FoodNutritionEntity | null> {
    return manager.findOne(FoodNutritionEntity, { where: { id, userId, delFlag: false } });
  }

  private async requireOwnFood(manager: EntityManager, userId: number, id: number): Promise<FoodNutritionEntity> {
    const food = await this.findOwnFood(manager, userId, id);
    if (!food) throw notFound();
    return food;
  }

  private async findFoodToUpdate(
    manager: EntityManager, userId: number, barcode: string | null, foodId?: number,
  ): Promise<FoodNutritionEntity | null> {
    if (foodId !== undefined) return this.requireOwnFood(manager, userId, foodId);
    if (!barcode) return null;
    const [match] = await manager.query(OWN_FOOD_BY_BARCODE, [userId, barcode]);
    return match ? this.findOwnFood(manager, userId, Number(match.id)) : null;
  }
}
