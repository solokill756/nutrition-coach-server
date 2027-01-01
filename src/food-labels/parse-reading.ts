import { detectAllergens, mergeHits } from "./allergens";
import {
  MAX_BASIS_AMOUNT, MAX_EVIDENCE_LENGTH, MAX_INGREDIENTS_LENGTH, MAX_NAME_LENGTH, MAX_SERVINGS_PER_PACKAGE,
} from "./limits";
import type { AllergenHit, AllergenKey, LabelBasis, LabelNutrients, LabelReading } from "./types";

type Row = Record<string, unknown>;

// A Record, so that the compiler reports a key missing from this list.
export const ALLERGEN_KEYS: Record<AllergenKey, true> = {
  shrimp: true, crab: true, walnut: true, wheat: true, buckwheat: true, egg: true, milk: true, peanut: true,
  cashew: true, soy: true, sesame: true, fish: true, mollusc: true, barley_rye: true, other_nut: true,
};

// Marks of a list that was not fully read. NFKC turns … and ‥ into dots.
const UNREADABLE = /■|□|〓|⋯|\.\./;
// "See elsewhere on the package".
const LISTED_ELSEWHERE = /(?:枠外|欄外|別途|別記|側面|裏面|表面|上部|下部|底面)[\s\S]{0,10}?(?:記載|表示|参照|ご覧|確認)/;
const HEADING = "原材料名";
// A conjunction right after the heading means a sentence about the list, such as "原材料名及び内容量は…".
const HEADING_IN_SENTENCE = /^(?:及び|および|並びに|ならびに|または|又は|と|や)/;
// The ingredient list ends where the next field of the label box starts.
const NEXT_FIELD = /内容量|固形量|賞味期限|消費期限|保存方法|製造者|製造所|加工者|販売者|輸入者|原産国|原料原産地名|期限表示|栄養成分/;

// Printed amounts that are a part of the package: "1個包装2枚(36g)当たり", "大さじ1杯".
const PART_OF_PACKAGE = /1個包装|大さじ|小さじ|コップ/;
// A piece is a part too, unless it is all there is, such as a bar of chocolate. "1袋(2枚)当たり" is the whole bag.
const ONE_PIECE = /(?<![\d(])1(?:枚|粒|杯|切れ)/;
// Printed foods without an allergen key of ours. The model sometimes files them under another key.
const NOT_OUR_ALLERGENS = /牛肉|豚肉|鶏肉|とり肉|ゼラチン|りんご|バナナ|オレンジ|キウイフルーツ|もも|やまいも|まつたけ/g;

const asRow = (value: unknown): Row => (typeof value === "object" && value !== null ? (value as Row) : {});
// NUL characters and lone surrogates are removed: Postgres cannot store them. NUL goes first, because
// removing it can join the two halves of a pair.
const asText = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\0/g, "").replace(/\p{Surrogate}/gu, "").trim() : "";

/** At most `max` characters, without leaving half of a surrogate pair at the end. */
const clip = (text: string, max: number): string =>
  text.length <= max ? text : text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

/**
 * A non-negative number up to `max`, optionally followed by `unit`. Anything else is null, never 0:
 * a qualified value such as "0.5g未満" is not an exact reading.
 */
function asNumber(value: unknown, unit = "", max = Infinity): number | null {
  let parsed = value;
  if (typeof value === "string") {
    const text = value.normalize("NFKC").trim().replace(new RegExp(`\\s*(?:${unit})$`, "i"), "");
    // Commas are accepted only as well-formed thousands separators: "0,050" is a decimal comma.
    parsed = /^(\d+|[1-9]\d{0,2}(,\d{3})+)(\.\d+)?$/.test(text) ? Number(text.replace(/,/g, "")) : null;
  }
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
}

function parseBasis(value: unknown): LabelBasis {
  const row = asRow(value);
  const printed = asText(row.kind).normalize("NFKC").toLowerCase().replace(/\s/g, "")
    .replace(/(?:あたり|当たり|当り)$/, "");
  const kind = printed === "serving" || printed === "100g" || printed === "100ml" ? printed : "package";
  const unit = asText(row.amountUnit).normalize("NFKC").toLowerCase();
  const amountUnit = unit === "g" || unit === "ml" ? unit : null;
  const amount = (raw: unknown) => asNumber(raw, amountUnit ?? "g|ml", MAX_BASIS_AMOUNT);
  const servingAmount = amount(row.servingAmount);
  const servingsPerPackage = asNumber(row.servingsPerPackage, "", MAX_SERVINGS_PER_PACKAGE);
  const printedPackage = amount(row.packageAmount);
  // A package amount below one serving is a count of pieces read as an amount.
  const packageAmount = printedPackage !== null && printedPackage < (servingAmount ?? 0) ? null : printedPackage;
  if (kind === "package" || kind === "serving") {
    const wording = asText(row.printed).normalize("NFKC").replace(/\s/g, "");
    const sameAmount = servingAmount !== null && servingAmount === packageAmount;
    const holdsMore = Boolean(servingAmount && packageAmount && packageAmount > servingAmount);
    const isPart = holdsMore || PART_OF_PACKAGE.test(wording) || (!sameAmount && ONE_PIECE.test(wording));
    if (kind === "package" && isPart) {
      // The model took one piece for the whole package: its count of 1 and an equal package amount are not printed facts.
      const count = holdsMore ? Math.round((packageAmount! / servingAmount!) * 100) / 100 : null;
      return {
        kind: "serving",
        servingAmount,
        servingsPerPackage: servingsPerPackage !== null && servingsPerPackage > 1 ? servingsPerPackage : count,
        packageAmount: sameAmount ? null : packageAmount,
        amountUnit,
      };
    }
    if (kind === "serving" && !isPart && (servingsPerPackage === 1 || sameAmount)) {
      // One serving is all there is.
      return { kind: "package", servingAmount, servingsPerPackage, packageAmount: servingAmount ?? packageAmount, amountUnit };
    }
  }
  const mismatched = (kind === "100g" && amountUnit !== "g") || (kind === "100ml" && amountUnit !== "ml");
  return {
    kind,
    servingAmount,
    servingsPerPackage,
    packageAmount: mismatched ? null : packageAmount,
    amountUnit,
  };
}

/** The largest believable value of each nutrient on a label of this kind. */
export function nutrientLimits(kind: LabelBasis["kind"]): Record<keyof LabelNutrients, number> {
  const per100 = kind === "100g" || kind === "100ml";
  const grams = per100 ? 100 : 1000;
  return {
    calories: per100 ? 950 : 10000,
    proteinG: grams, fatG: grams, carbsG: grams, saltG: 100, sugarsG: grams, fiberG: grams, saturatedFatG: grams,
  };
}

function parseNutrients(value: unknown, kind: LabelBasis["kind"]): LabelNutrients {
  const row = asRow(value);
  const max = nutrientLimits(kind);
  const grams = (key: keyof LabelNutrients) => asNumber(row[key], "g", max[key]);

  let saltG = grams("saltG");
  // Sodium counts only when no salt value is printed at all, not when the printed one is unreadable.
  const printedSalt = row.saltG ?? "";
  if (typeof printedSalt === "string" && ["", "-"].includes(printedSalt.normalize("NFKC").trim())) {
    const sodiumMg = asNumber(row.sodiumMg, "mg");
    // Salt equivalent in g = sodium in mg * 2.54 / 1000.
    saltG = sodiumMg === null ? null : asNumber(Math.round(sodiumMg * 2.54) / 1000, "g", max.saltG);
  }

  return {
    calories: asNumber(row.calories, "kcal", max.calories),
    proteinG: grams("proteinG"),
    fatG: grams("fatG"),
    carbsG: grams("carbsG"),
    saltG,
    sugarsG: grams("sugarsG"),
    fiberG: grams("fiberG"),
    saturatedFatG: grams("saturatedFatG"),
  };
}

/** `understood` is false when an entry could not be used, so the reading cannot be called complete. */
function parseAllergens(value: unknown): { hits: AllergenHit[]; understood: boolean } {
  let understood = true;
  const entries: unknown[] = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const hits = entries.flatMap((entry): AllergenHit[] => {
    const row = typeof entry === "string" ? { key: entry } : asRow(entry);
    const key = asText(row.key).normalize("NFKC").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(ALLERGEN_KEYS, key)) {
      understood = false;
      return detectAllergens(asText(row.evidence));
    }
    const evidence = asText(row.evidence);
    // Dropped only when the evidence names nothing but such foods. A missing or unclear evidence keeps the allergen.
    if (evidence && !/[\p{L}\p{N}?]/u.test(evidence.replace(NOT_OUR_ALLERGENS, ""))) return [];
    // An unclear level counts as "contains": a false alarm is safer than a missed allergen.
    const level = row.level === "may_contain" ? "may_contain" : "contains";
    return [{ key: key as AllergenKey, level, evidence }];
  });
  return { hits, understood };
}

/** `heading` is the printed heading when the model gives it apart from the list. */
function isWholeList(ingredientsJa: string, heading: string): boolean {
  const list = ingredientsJa.normalize("NFKC");
  const text = !list.includes(HEADING) && heading.normalize("NFKC").includes(HEADING) ? `${HEADING}:${list}` : list;
  const sections = text.split(HEADING).slice(1);
  if (sections.length === 0 || UNREADABLE.test(text)) return false;
  return sections.every((section) => {
    const list = section.split(NEXT_FIELD)[0].trim();
    return /[\p{L}\p{N}]/u.test(list) && !HEADING_IN_SENTENCE.test(list) && !LISTED_ELSEWHERE.test(list);
  });
}

export function parseObject(raw: string): Row {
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

  const reported = parseAllergens(row.allergens);
  // Allergens are detected on the full text; only the stored copies are cut.
  const allergens = mergeHits(detectAllergens(ingredientsJa), reported.hits)
    .map((hit) => ({ ...hit, evidence: clip(hit.evidence, MAX_EVIDENCE_LENGTH) }));
  const [ingredientsVi, ingredientsEn] = [asText(row.ingredientsVi), asText(row.ingredientsEn)];
  const isCut = [ingredientsJa, ingredientsVi, ingredientsEn].some((text) => text.length > MAX_INGREDIENTS_LENGTH);
  // Anything but an empty text says that a part of the list is out of sight.
  const hidden = row.ingredientsHidden ?? "";
  const isHidden = typeof hidden !== "string" || hidden.trim() !== "";
  const name = (text: string) => clip(text, MAX_NAME_LENGTH);
  const ingredients = (text: string) => clip(text, MAX_INGREDIENTS_LENGTH);

  return {
    nameJa: name(nameJa), nameVi: name(nameVi), nameEn: name(nameEn),
    brand: name(asText(row.brand)),
    basis,
    nutrients,
    estimated: row.estimated === true,
    ingredientsJa: ingredients(ingredientsJa),
    ingredientsVi: ingredients(ingredientsVi),
    ingredientsEn: ingredients(ingredientsEn),
    allergens,
    ingredientsComplete:
      !isCut && !isHidden && row.ingredientsComplete === true && reported.understood
      && isWholeList(ingredientsJa, asText(row.ingredientsHeading)),
  };
}
