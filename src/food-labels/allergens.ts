// Keyword detector for Japanese ingredient text. It runs independently of the AI reading, and a missed
// allergen is far worse than a false alarm, so prefer adding keywords over adding masks.
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";
import type { AllergenHit, AllergenKey, AllergyCheck, AllergyStatus, SavedLabel } from "./types";

// Space-separated keywords; `mask` lists look-alike patterns blanked out before searching for that allergen.
// Accepted names follow 消費者庁「アレルゲンを含む食品に関する表示」別表3, plus some additions of our own.
const RULES: Record<AllergenKey, { words: string; mask?: string }> = {
  shrimp: { words: "えび エビ 海老 蝦 シュリンプ" },
  crab: { words: "かに カニ 蟹 がに ガニ", mask: "オーガニック" },
  walnut: { words: "くるみ クルミ 胡桃" },
  wheat: { words: "小麦 こむぎ コムギ グルテン パン粉 デュラムセモリナ 中華麺 焼きそば 焼そば 中華そば" },
  buckwheat: { words: "そば ソバ 蕎麦", mask: "焼きそば 焼そば 中華そば" },
  egg: { words: "卵 玉子 たまご タマゴ マヨネーズ エッグ" },
  milk: {
    words: "乳 ミルク チーズ バター ヨーグルト ホエイ ホエー カゼイン 生クリーム アイスクリーム",
    mask: "乳化 乳酸(?!菌飲料) 豆乳 ココナッツミルク アーモンドミルク ココアバター カカオバター ピーナッツバター ピーナツバター",
  },
  peanut: { words: "落花生 ピーナッツ ピーナツ" },
  cashew: { words: "カシュー" },
  soy: { words: "大豆 だいず ダイズ 豆乳 豆腐 醤油 しょうゆ しょう油 味噌 みそ 納豆 きなこ" },
  sesame: { words: "ごま ゴマ 胡麻 セサミ" },
  fish: { words: "魚 さけ サケ 鮭 さば サバ 鯖 まぐろ マグロ 鮪 ツナ かつお カツオ 鰹 いわし イワシ たらこ 鱈 明太子 しらす 煮干 鯛 鯵 サーモン アンチョビ うなぎ ウナギ 鰻 かまぼこ ちくわ いくら イクラ 魚介 シーフード しゃけ シャケ すじこ スジコ ナンプラー ヌクマム ニョクマム ししゃも シシャモ" },
  mollusc: {
    words: "いか イカ 烏賊 たこ タコ 蛸 あわび アワビ ほたて ホタテ 帆立 牡蠣 カキエキス あさり アサリ しじみ シジミ はまぐり 貝 魚介 シーフード するめ スルメ オイスター",
    mask: "すいか スイカ タコス タコライス",
  },
  barley_rye: { words: "大麦 ライ麦 麦芽 もち麦 押麦" },
  other_nut: {
    words: "アーモンド ピスタチオ マカダミア マカデミア ヘーゼルナッツ ペカン ピーカン ナッツ 栗 松の実",
    mask: "ピーナッツ カシューナッツ ココナッツ",
  },
};

// A piece of text with one of these may be a cross-contamination notice rather than ingredients.
const CROSS_CONTACT = /工場|製造ライン|同一ライン|設備|混入|共有|コンタミ/;
// Phrases that usually open such a notice, or the manufacturer's details.
const OPENERS = [
  "本品", "本製品", "当製品", "この製品", "本商品", "当工場", "本工場", "製造工場", "製造ライン",
  "同じ工場", "同じ設備", "同じ製造", "同一工場", "同一ライン", "同一製造ライン",
  "同一の工場", "同一の設備", "同一の製造", "共通の設備", "共通の製造", "製造者", "製造所", "販売者", "※",
].join("|");
const STARTS_WITH_OPENER = new RegExp(`^(?:${OPENERS})`);
// Verb forms that end a declaration written as prose ("小麦を含み、…").
const DECLARATION_VERBS = ["含み", "含んでおり", "含みますが", "含む", "使用し", "使用しており"].join("|");
const SEGMENT_BREAK = new RegExp([
  "\\n",
  "(?<=。|ています|ております)",
  `(?<=を(?:${DECLARATION_VERBS})、)`,
  // An allergen declaration (アレルギー, アレルゲン) starts its own segment, so it is never part of a notice.
  "(?=原材料|一部に|アレルギー|アレルゲン)",
  // An opener right after と, 同じ etc. belongs to the sentence before it ("えびを含む製品と同じ設備で").
  `(?<!と|同じ|同一の|共通の)(?=${OPENERS})`,
].join("|"));
// The unfinished clause at the end of a string.
const LAST_CLAUSE = /[^\s、,。()[\]【】「」:;]*$/;
// Dash look-alikes typed or read in place of the long vowel mark after katakana.
const KATAKANA_DASH = /(?<=[ァ-ヺー])[-‐‑–—−―─]/g;
const EVIDENCE_LENGTH = 40;

function evidenceAround(text: string, index: number, length: number): string {
  const lead = Math.floor((EVIDENCE_LENGTH - length) / 2);
  const start = Math.max(0, Math.min(index - lead, text.length - EVIDENCE_LENGTH));
  // The cut may fall inside a surrogate pair; Postgres cannot store the half that is left.
  return text.slice(start, start + EVIDENCE_LENGTH).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "").trim();
}

/** Made once: a label is scanned several times, and every scan uses all of them. */
const PATTERNS = (Object.keys(RULES) as AllergenKey[]).map((key) => {
  const { words, mask } = RULES[key];
  return {
    key,
    words: new RegExp(words.split(" ").join("|")),
    // Only for replace(), which always starts at the beginning. test() and exec() would go on from the last match.
    masks: (mask?.split(" ") ?? []).map((pattern) => new RegExp(pattern, "g")),
  };
});

function scan(text: string, level: AllergenHit["level"]): AllergenHit[] {
  return PATTERNS.flatMap(({ key, words, masks }) => {
    // Blanks keep the masked text the same length, so match positions still point into `text`.
    const masked = masks.reduce((t, mask) => t.replace(mask, (found) => " ".repeat(found.length)), text);
    const match = words.exec(masked);
    return match ? [{ key, level, evidence: evidenceAround(text, match.index, match[0].length) }] : [];
  });
}

/** One hit per allergen; "contains" wins over "may_contain". */
export function mergeHits(...groups: AllergenHit[][]): AllergenHit[] {
  const byKey = new Map<AllergenKey, AllergenHit>();
  for (const hit of groups.flat()) {
    const current = byKey.get(hit.key);
    if (!current || (current.level === "may_contain" && hit.level === "contains")) byKey.set(hit.key, hit);
  }
  return [...byKey.values()];
}

/** Splits a segment so that a cross-contact marker only affects the clause it is in and what follows. */
function splitNotice(segment: string): { text: string; notice: boolean }[] {
  const marker = segment.search(CROSS_CONTACT);
  if (marker < 0) return [{ text: segment, notice: false }];
  const cut = STARTS_WITH_OPENER.test(segment) ? 0 : marker - LAST_CLAUSE.exec(segment.slice(0, marker))![0].length;
  return [{ text: segment.slice(0, cut), notice: false }, { text: segment.slice(cut), notice: true }];
}

/** Japanese label text with one spelling for full and half width, and for a dash read in place of ー. */
export const evenJapanese = (text: string): string => text.normalize("NFKC").replace(KATAKANA_DASH, "ー");

export function detectAllergens(ingredientsJa: string): AllergenHit[] {
  const text = evenJapanese(ingredientsJa);
  const pieces = text.split(SEGMENT_BREAK).flatMap(splitNotice);
  const scanJoined = (parts: typeof pieces) =>
    scan(parts.map((part) => part.text).join("").replace(/\s+/g, ""), "contains");
  const byPiece = pieces.map((piece) => scan(piece.text, piece.notice ? "may_contain" : "contains"));
  // Ingredient text alone, without whitespace: a word broken across lines there outranks a factory notice.
  const ingredients = scanJoined(pieces.filter((piece) => !piece.notice));
  const found = mergeHits(...byPiece, ingredients);
  // Last resort over the whole text. It only adds allergens not found above.
  const seen = new Set(found.map((hit) => hit.key));
  return [...found, ...scanJoined(pieces).filter((hit) => !seen.has(hit.key))];
}

// Allergy key (from the profile label) -> allergens that count for it.
const ALLERGY_GROUPS: Record<string, AllergenKey[]> = {
  peanuts: ["peanut"],
  tree_nuts: ["walnut", "cashew", "other_nut"],
  milk_lactose: ["milk"],
  eggs: ["egg"],
  fish: ["fish"],
  shellfish: ["shrimp", "crab", "mollusc"],
  soy: ["soy"],
  wheat_gluten: ["wheat", "barley_rye"],
  sesame: ["sesame"],
  buckwheat: ["buckwheat"],
};

// Allergens Japanese labels must declare.
const MANDATORY = new Set<AllergenKey>([
  "shrimp", "crab", "walnut", "wheat", "buckwheat", "egg", "milk", "peanut", "cashew",
]);

export function allergyGroup(label: string): AllergenKey[] {
  return ALLERGY_GROUPS[allergyLabelToKey(label) ?? ""] ?? [];
}

/** Whether the app knows which allergens belong to this profile label. */
export function isKnownAllergy(label: string): boolean {
  return allergyGroup(label).length > 0;
}

export function assessAllergies(
  labels: string[],
  label: Pick<SavedLabel, "allergens" | "ingredientsComplete" | "ingredientsConfirmed">,
): AllergyCheck[] {
  return labels.map((allergy) => {
    const group = allergyGroup(allergy);
    const hits = label.allergens.filter((hit) => group.includes(hit.key));
    // Absence is only reported for a known allergy when the whole ingredient list was read and confirmed.
    let status: AllergyStatus = "unchecked";
    if (hits.some((hit) => hit.level === "contains")) status = "contains";
    else if (hits.length > 0) status = "may_contain";
    else if (group.length > 0 && label.ingredientsComplete && label.ingredientsConfirmed) status = "not_seen";
    return {
      label: allergy,
      status,
      hits,
      optionalOnLabels: group.some((key) => !MANDATORY.has(key)),
      cashewNote: group.includes("cashew"),
    };
  });
}
