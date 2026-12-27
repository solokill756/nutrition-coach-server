import { detectAllergens, mergeHits } from "./allergens";
import type { AllergenHit, AllergenKey, LabelBasis, LabelNutrients, LabelReading } from "./types";

type Row = Record<string, unknown>;

// A Record, so that the compiler reports a key missing from this list.
const ALLERGEN_KEYS: Record<AllergenKey, true> = {
  shrimp: true, crab: true, walnut: true, wheat: true, buckwheat: true, egg: true, milk: true, peanut: true,
  cashew: true, soy: true, sesame: true, fish: true, mollusc: true, barley_rye: true, other_nut: true,
};

const asRow = (value: unknown): Row => (typeof value === "object" && value !== null ? (value as Row) : {});
const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * A non-negative number up to `max`, optionally followed by `unit`. Anything else is null, never 0:
 * a qualified value such as "0.5g未満" is not an exact reading.
 */
function asNumber(value: unknown, unit = "", max = Infinity): number | null {
  let parsed = value;
  if (typeof value === "string") {
    const text = value.normalize("NFKC").trim().replace(new RegExp(`\\s*(?:${unit})$`, "i"), "");
    parsed = /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
  }
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
}

function parseBasis(value: unknown): LabelBasis {
  const row = asRow(value);
  const kind = row.kind === "serving" || row.kind === "100g" || row.kind === "100ml" ? row.kind : "package";
  const unit = asText(row.amountUnit).normalize("NFKC").toLowerCase();
  const amountUnit = unit === "g" || unit === "ml" ? unit : null;
  const amount = (raw: unknown) => asNumber(raw, amountUnit ?? "g|ml");
  const mismatched = (kind === "100g" && amountUnit !== "g") || (kind === "100ml" && amountUnit !== "ml");
  return {
    kind,
    servingAmount: amount(row.servingAmount),
    servingsPerPackage: asNumber(row.servingsPerPackage),
    packageAmount: mismatched ? null : amount(row.packageAmount),
    amountUnit,
  };
}

function parseNutrients(value: unknown, kind: LabelBasis["kind"]): LabelNutrients {
  const row = asRow(value);
  const per100 = kind === "100g" || kind === "100ml";
  const saltMax = 100;
  const gramsMax = per100 ? 100 : 1000;
  const grams = (raw: unknown) => asNumber(raw, "g", gramsMax);

  let saltG = asNumber(row.saltG, "g", saltMax);
  // Sodium counts only when no salt value is printed at all, not when the printed one is unreadable.
  if (row.saltG === undefined || row.saltG === null) {
    const sodiumMg = asNumber(row.sodiumMg, "mg");
    // Salt equivalent in g = sodium in mg * 2.54 / 1000.
    saltG = sodiumMg === null ? null : asNumber(Math.round(sodiumMg * 2.54) / 1000, "g", saltMax);
  }

  return {
    calories: asNumber(row.calories, "kcal", per100 ? 950 : 10000),
    proteinG: grams(row.proteinG),
    fatG: grams(row.fatG),
    carbsG: grams(row.carbsG),
    saltG,
    sugarsG: grams(row.sugarsG),
    fiberG: grams(row.fiberG),
    saturatedFatG: grams(row.saturatedFatG),
  };
}

function parseAllergens(value: unknown): AllergenHit[] {
  if (!Array.isArray(value)) return [];
  return value.map(asRow).flatMap((row) => {
    const key = asText(row.key);
    if (!Object.prototype.hasOwnProperty.call(ALLERGEN_KEYS, key)) return [];
    // An unclear level counts as "contains": a false alarm is safer than a missed allergen.
    const level = row.level === "may_contain" ? "may_contain" : "contains";
    return [{ key: key as AllergenKey, level, evidence: asText(row.evidence) }];
  });
}

function parseObject(raw: string): Row {
  try {
    // The model may wrap the object in a code fence or a sentence.
    return asRow(JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? ""));
  } catch {
    return {};
  }
}

/** Validates the model's answer. Returns null when it has no name, number or ingredients. */
export function parseReading(raw: string): LabelReading | null {
  const row = parseObject(raw);
  const basis = parseBasis(row.basis);
  const nutrients = parseNutrients(row.nutrients, basis.kind);
  const [nameJa, nameVi, nameEn] = [asText(row.nameJa), asText(row.nameVi), asText(row.nameEn)];
  const ingredientsJa = asText(row.ingredientsJa);
  const hasNumber = Object.values(nutrients).some((n) => n !== null);
  if (!nameJa && !nameVi && !nameEn && !ingredientsJa && !hasNumber) return null;

  return {
    nameJa, nameVi, nameEn,
    brand: asText(row.brand),
    basis,
    nutrients,
    estimated: row.estimated === true,
    ingredientsJa,
    ingredientsVi: asText(row.ingredientsVi),
    ingredientsEn: asText(row.ingredientsEn),
    allergens: mergeHits(detectAllergens(ingredientsJa), parseAllergens(row.allergens)),
    ingredientsComplete: row.ingredientsComplete === true && ingredientsJa.normalize("NFKC").includes("原材料名"),
  };
}
