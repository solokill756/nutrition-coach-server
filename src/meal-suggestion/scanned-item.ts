// Turns the label of a scanned food into a food that meals may be built from. Whatever is not clear makes it null.
import { cleanName, mayName } from "../advice/advice-foods";
import { detectAllergens, evenJapanese, mergeHits } from "../food-labels/allergens";
import type { FoodLabelEntity } from "../food-labels/entities/food-label.entity";
import { normalizeKind } from "../food-labels/food-kind";
import { foodValuesOf, parseFoodName } from "../food-labels/food-labels.service";
import { ALLERGEN_KEYS } from "../food-labels/parse-reading";
import type { FoodKind, LabelBasis, SavedLabel } from "../food-labels/types";
import type { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { MAIN_MEALS } from "./next-meal";
import { namesRawOrAlcohol } from "./shop-items/check";
import { allergensOfTexts, hasNatto, namesPotassiumFood, readIngredients } from "./shop-items/ingredients";
import type { Language, MainMeal, SuggestItem } from "./shop-items/types";

/** One portion: the label's figures times `factor`. `servingSize` is what the diary is given for it. */
export type LabelPortion = { factor: number; servingSize: number; grams: number | null; text: Record<Language, string> };

// In g or ml. More than this is hardly eaten at once.
const MOST_IN_PORTION = 700;
/** For a label per 100 g or 100 ml, which does not say how much is eaten at once. */
const MOST_IN_SMALL_PACKAGE = 300;
/** A smaller package per 100 g or ml is more likely a wrong reading than a food. */
const LEAST_IN_SMALL_PACKAGE = 10;
/** In one portion of a protein food or a full meal: with less, a meal of it has no protein food. The list starts at 6.3 g. */
export const LEAST_PROTEIN_G = 5;
/** How far a figure of the food may be from its label. */
const SAME_FIGURE = 0.01;
const EGG = "(?:卵|たまご|タマゴ|玉子)";
// What tells of a drink, of raw or soft egg, or of raw fish. 酒, ワイン, リキュール and the like are usual in sauces and
// cakes, and アルコール alone keeps food fresh, so they may pass: a drink made of them is known by its name.
const RAW_OR_ALCOHOL_INGREDIENT = new RegExp([
  "ウ[ォオ][ッツ]カ", "スピリッツ", "ホップ", "焼酎", "アルコール(?:分|度数|[(:]?\\d)",
  `生の?鶏?${EGG}`, `${EGG}[黄白]?\\(生\\)`, `温泉${EGG}`, "半熟", "いくら", "イクラ", "生食(?!パン|感)", "刺し?身", "さしみ",
].join("|"));

const amountFormat = (locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const AMOUNT_FORMATS: Record<Language, Intl.NumberFormat> = {
  vi: amountFormat("vi-VN"), ja: amountFormat("ja-JP"), en: amountFormat("en-US"),
};
const PORTION_WORDS: Record<"package" | "serving", Record<Language, string>> = {
  package: { vi: "1 gói", ja: "1包装", en: "1 package" },
  serving: { vi: "1 phần", ja: "1食分", en: "1 serving" },
};

// A label comes from JSON, so its figures may be anything.
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isAmountOrUnknown = (value: unknown) => value == null || isAmount(value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function portionText(kind: "package" | "serving", amount: number | null, unit: LabelBasis["amountUnit"]): Record<Language, string> {
  const textIn = (language: Language) => {
    const words = PORTION_WORDS[kind][language];
    if (amount === null || unit === null) return words;
    const size = `${AMOUNT_FORMATS[language].format(amount)} ${unit}`;
    return language === "ja" ? `${words}（${size}）` : `${words} (${size})`;
  };
  return { vi: textIn("vi"), ja: textIn("ja"), en: textIn("en") };
}

/** What one portion of the food is, or null when the label does not make it clear. */
export function portionOf(basis: LabelBasis): LabelPortion | null {
  const { kind, servingAmount, servingsPerPackage, packageAmount } = basis;
  if (![servingAmount, servingsPerPackage, packageAmount].every(isAmountOrUnknown)) return null;
  const unit = basis.amountUnit ?? null;
  if (unit !== null && unit !== "g" && unit !== "ml") return null;
  const gramsOf = (amount: number | null) => (unit === "g" ? amount : null);
  // A 0 is not an amount of food: it was not read.
  const isOverPackage = Boolean(servingAmount && packageAmount && servingAmount > packageAmount);
  const holdsSeveral = (servingsPerPackage ?? 0) > 1;

  if (kind === "package") {
    // "1袋(58g)当たり" is read as the serving, and the package stays empty when no 内容量 is printed.
    const amount = packageAmount || servingAmount || null;
    if (isOverPackage || holdsSeveral || (amount !== null && amount > MOST_IN_PORTION)) return null;
    return { factor: 1, servingSize: 1, grams: gramsOf(amount), text: portionText("package", amount, unit) };
  }
  if (kind === "serving") {
    if (!servingAmount || servingAmount > MOST_IN_PORTION || isOverPackage || unit === null) return null;
    return { factor: 1, servingSize: 1, grams: gramsOf(servingAmount), text: portionText("serving", servingAmount, unit) };
  }
  if (kind === "100g" || kind === "100ml") {
    // The serving amount is not compared: it may be the 100 that the figures are for.
    if (!packageAmount || packageAmount < LEAST_IN_SMALL_PACKAGE || packageAmount > MOST_IN_SMALL_PACKAGE) return null;
    if (holdsSeveral || unit !== kind.slice(3)) return null;
    return {
      factor: packageAmount / 100, servingSize: packageAmount, grams: gramsOf(packageAmount),
      text: portionText("package", packageAmount, unit),
    };
  }
  return null;
}

const isAllergen = (key: unknown) => typeof key === "string" && Object.prototype.hasOwnProperty.call(ALLERGEN_KEYS, key);

/** Whether a stored label has the parts read here, each of the right type. An allergen with an unknown key is a doubt too. */
function isReadable(label: unknown): label is SavedLabel {
  if (!isRecord(label) || !isRecord(label.basis) || !isRecord(label.nutrients)) return false;
  const texts = [label.nameJa, label.nameVi, label.nameEn, label.brand, label.ingredientsJa];
  return texts.every((text) => typeof text === "string")
    && Array.isArray(label.allergens)
    && label.allergens.every((hit) => isRecord(hit) && isAllergen(hit.key));
}

/** The figures of one portion, not rounded, or null when one that is needed is missing. */
function nutrientsOf({ nutrients }: SavedLabel, factor: number): SuggestItem["nutrients"] | null {
  const { calories, proteinG, fatG, carbsG, saltG, saturatedFatG } = nutrients;
  if (!isAmount(calories) || calories === 0) return null;
  if (!isAmount(proteinG) || !isAmount(fatG) || !isAmount(carbsG) || !isAmount(saltG)) return null;
  if (!isAmountOrUnknown(saturatedFatG)) return null;
  return {
    calories: calories * factor, proteinG: proteinG * factor, fatG: fatG * factor, carbsG: carbsG * factor,
    saltG: saltG * factor, saturatedFatG: saturatedFatG == null ? null : saturatedFatG * factor,
  };
}

/** Whether the food still has the figures of its label. The diary takes the food's, and the card shows the label's. */
function agrees(food: FoodNutritionEntity, label: SavedLabel): boolean {
  const values = foodValuesOf(label);
  const figures = ["calories", "protein", "fat", "carbs", "sodium", "saturatedFat", "servingSize"] as const;
  return food.servingUnit === values.servingUnit && figures.every((figure) => {
    const [now, onLabel] = [food[figure] ?? null, values[figure] ?? null];
    // NaN is never near enough.
    return now === null || onLabel === null ? now === onLabel : Math.abs(now - onLabel) <= SAME_FIGURE;
  });
}

/** The name in each language, as the app shows it. A name that the person gave takes the place of the translations. */
function shownName(food: FoodNutritionEntity, label: SavedLabel): Record<Language, string> {
  const [vi, ja, en] = [label.nameVi, label.nameJa, label.nameEn].map(cleanName);
  const given = food.foodName === parseFoodName(label) ? "" : cleanName(food.foodName);
  return { vi: given || vi || ja || en, ja: ja || vi || en, en: given || en || ja || vi };
}

const mealsOf = ({ role, style }: FoodKind): MainMeal[] =>
  (role === "full_meal" && style !== "bread" ? ["lunch", "dinner"] : [...MAIN_MEALS]);

/**
 * The scanned food as one that meals may be built from, or null when it may not be used or anything about it is unclear.
 * Never throws for a stored row: one odd row must not take the suggestions away.
 */
export function toScannedItem(food: FoodNutritionEntity, row: FoodLabelEntity, allergies: string[]): SuggestItem | null {
  const { label } = row;
  const foodId = Number(food.id); // Postgres gives a bigint as text
  if (!Number.isSafeInteger(foodId) || Number(row.foodId) !== foodId || !isReadable(label)) return null;

  const kind = normalizeKind(row.kind);
  const portion = portionOf(label.basis);
  if (!kind || !portion) return null;
  const nutrients = nutrientsOf(label, portion.factor);
  if (!nutrients || !agrees(food, label)) return null;
  if ((kind.role === "protein" || kind.role === "full_meal") && nutrients.proteinG < LEAST_PROTEIN_G) return null;

  const onLabel = [label.nameVi, label.nameJa, label.nameEn].map(cleanName);
  // Without a name on the label nothing tells what was scanned.
  if (!food.foodName || !onLabel.some(Boolean)) return null;
  const names = [cleanName(food.foodName), ...onLabel];
  // Without spaces and unseen characters: a word may be broken across two lines of the label.
  const ingredients = evenJapanese(label.ingredientsJa.replace(/[\s\p{Cf}]+/gu, ""));
  if (names.some(namesRawOrAlcohol) || RAW_OR_ALCOHOL_INGREDIENT.test(ingredients)) return null;

  // Only true counts, and a blank list was never read.
  const fresh: SavedLabel = {
    ...label,
    allergens: mergeHits(label.allergens, detectAllergens(label.ingredientsJa)),
    ingredientsComplete: label.ingredientsComplete === true && ingredients !== "",
    ingredientsConfirmed: label.ingredientsConfirmed === true && ingredients !== "",
  };
  if (!mayName({ name: food.foodName, label: fresh }, allergies.filter((allergy) => allergy.trim() !== ""))) return null;

  const allRead = fresh.ingredientsComplete && fresh.ingredientsConfirmed;
  return {
    code: `SCAN:${foodId}`,
    foodId,
    name: shownName(food, label),
    portion: portion.text,
    portionGrams: portion.grams,
    servingSize: portion.servingSize,
    nutrients,
    // Every name is read, also one that is not shown because the person renamed the food.
    allergens: [...new Set([...fresh.allergens.map((hit) => hit.key), ...allergensOfTexts(names)])].sort(),
    role: kind.role,
    style: kind.style,
    meals: mealsOf(kind),
    hasVegetables: kind.hasVegetables,
    highPotassium: !allRead || names.some(namesPotassiumFood) || readIngredients(label.ingredientsJa).potassiumFood,
    natto: hasNatto(names, label.ingredientsJa),
    maxServings: 1,
  };
}
