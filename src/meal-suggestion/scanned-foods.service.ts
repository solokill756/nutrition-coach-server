import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, In } from "typeorm";
import { cleanName } from "../advice/advice-foods";
import { normalizeBarcode } from "../food-labels/barcode";
import type { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { toScannedItem } from "./scanned-item";
import type { SuggestItem } from "./shop-items/types";

/** A food neither scanned nor logged for longer is not suggested: what is in a package changes. */
export const SCANNED_DAYS = 90;
/** The newest scans of a person, which are compared. One with more must not hold up the server. */
export const MAX_SCANS = 1000;
/** The most foods whose whole label is read. */
export const MAX_READ = 120;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What decides whether a scanned food is read. `loggedAt` is the last time within SCANNED_DAYS. */
export type ScannedRow = {
  id: number; deleted: boolean; barcode: string | null; name: string; hasKind: boolean; scannedAt: Date; loggedAt: Date | null;
};

type Row = Omit<ScannedRow, "id" | "name"> & { id: string; nameJa: string | null; foodName: string | null };

// The newest scans of the person, also a deleted one and one that is too old: it may be the newest of its product.
// A scan that is not read is older than all that are, so it replaces none of them. It may only have told which barcode a
// name belongs to.
// A kind with the role "none" means that the person wants no suggestions of the food.
// The diary is summed up once, and not searched again for each food.
const SCANS = `
  SELECT f."Id" AS "id", f."DelFlag" AS "deleted", fl."Barcode" AS "barcode", fl."Label"->>'nameJa' AS "nameJa",
    f."food_name" AS "foodName", COALESCE(fl."Kind"->>'role', 'none') <> 'none' AS "hasKind",
    fl."ScannedAt" AS "scannedAt", diary."loggedAt"
  FROM "Food" f
  JOIN "FoodLabel" fl ON fl."FoodId" = f."Id"
  LEFT JOIN (
    SELECT "FoodId", max("LoggedAt") AS "loggedAt" FROM "LogFood"
    WHERE "UserId" = $1 AND "DelFlag" = false AND "LoggedAt" >= $2
    GROUP BY "FoodId"
  ) diary ON diary."FoodId" = f."Id"
  WHERE f."UserId" = $1
  ORDER BY fl."ScannedAt" DESC, f."Id" DESC LIMIT ${MAX_SCANS}`;

// A label does not say whose it is, so its food is asked.
const LABELS = `
  SELECT fl."FoodId" AS "foodId", fl."Barcode" AS "barcode", fl."Source" AS "source", fl."Label" AS "label",
    fl."Kind" AS "kind", fl."ScannedAt" AS "scannedAt"
  FROM "FoodLabel" fl
  JOIN "Food" f ON f."Id" = fl."FoodId"
  WHERE f."UserId" = $1 AND f."DelFlag" = false AND f."Id" = ANY($2)`;

const firstUsed = (now: Date) => new Date(now.getTime() - SCANNED_DAYS * DAY_MS);
const lastUsed = ({ scannedAt, loggedAt }: ScannedRow) => Math.max(scannedAt.getTime(), loggedAt?.getTime() ?? 0);

/** The barcode when it stands for one product everywhere. Shops reuse their own codes. */
function productCode(barcode: string | null): string | null {
  const known = barcode === null ? null : normalizeBarcode(barcode);
  return known && !known.inStore ? known.code : null;
}

// Without spaces and unseen characters: a name may be broken across two lines of the label.
const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[\s\p{Cf}]+/gu, "");

/**
 * The newest scan of each product: the same barcode, or the same name when a barcode does not tell two scans apart.
 * A scan without a barcode may be any product that ever had its name, so it counts for the barcodes of all of them.
 * Compares with every newer scan, also one that was left out.
 */
function newestScans(rows: ScannedRow[]): ScannedRow[] {
  const scans = rows.map((row) => ({ row, code: productCode(row.barcode), name: nameKey(row.name) }));
  const codesOfName = new Map<string, Set<string>>();
  for (const { code, name } of scans) {
    if (code !== null) codesOfName.set(name, (codesOfName.get(name) ?? new Set()).add(code));
  }
  // A scan with neither tells nothing of any other.
  const productsOf = ({ code, name }: (typeof scans)[number]) => {
    if (code !== null) return [`code:${code}`];
    return name ? [`name:${name}`, ...[...(codesOfName.get(name) ?? [])].map((other) => `code:${other}`)] : [];
  };

  const seen = new Set<string>();
  // The first scan that has only this name has marked every barcode of it: going through them each time would be slow.
  const isMarked = ({ code, name }: (typeof scans)[number]) => code === null && seen.has(`name:${name}`);
  const newestFirst = scans.sort(({ row: a }, { row: b }) => b.scannedAt.getTime() - a.scannedAt.getTime() || b.id - a.id);
  return newestFirst.filter((scan) => {
    if (isMarked(scan)) return false;
    const products = productsOf(scan);
    const isOlder = products.some((product) => seen.has(product));
    products.forEach((product) => seen.add(product));
    return !isOlder;
  }).map(({ row }) => row);
}

/**
 * The ids of the foods that may be suggested, the one used last first. The newest scan of a product decides, also when
 * it cannot be used: an older recipe must never stand in for a new one that has an allergen.
 */
export function pickScanned(rows: ScannedRow[], now: Date): number[] {
  const from = firstUsed(now).getTime();
  return newestScans(rows)
    .filter((row) => !row.deleted && row.hasKind && lastUsed(row) >= from)
    .sort((a, b) => lastUsed(b) - lastUsed(a))
    .map(({ id }) => id);
}

// Postgres gives a bigint as text.
const toScannedRow = ({ id, nameJa, foodName, ...row }: Row): ScannedRow =>
  ({ ...row, id: Number(id), name: cleanName(nameJa ?? "") || (foodName ?? "") });

/** The foods that a person scanned, as foods that meals may be built from. Nobody else ever gets them. */
@Injectable()
export class ScannedFoodsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Every food that can be used, the one used last first. Read anew each time, so a deleted food is gone at once. */
  async forUser(userId: number, allergies: string[], now = new Date()): Promise<SuggestItem[]> {
    const rows: Row[] = await this.dataSource.query(SCANS, [userId, firstUsed(now)]);
    const ids = pickScanned(rows.map(toScannedRow), now).slice(0, MAX_READ);
    if (ids.length === 0) return [];

    const [foods, labels]: [FoodNutritionEntity[], FoodLabelEntity[]] = await Promise.all([
      this.dataSource.manager.find(FoodNutritionEntity, { where: { id: In(ids), userId, delFlag: false } }),
      this.dataSource.query(LABELS, [userId, ids]),
    ]);
    const foodById = new Map(foods.map((food) => [Number(food.id), food]));
    const labelById = new Map(labels.map((label) => [Number(label.foodId), label]));
    return ids.flatMap((id) => {
      const [food, label] = [foodById.get(id), labelById.get(id)];
      const item = food && label ? toScannedItem(food, label, allergies) : null;
      return item ? [item] : [];
    });
  }
}
