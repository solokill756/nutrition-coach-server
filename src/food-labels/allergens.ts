// Keyword detector for Japanese ingredient text. It runs independently of the AI reading, and a missed
// allergen is far worse than a false alarm, so prefer adding keywords over adding masks.
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";
import type { AllergenHit, AllergenKey, AllergyCheck, AllergyStatus, SavedLabel } from "./types";

// Space-separated keywords; `mask` lists look-alike words blanked out before searching for that allergen.
const RULES: Record<AllergenKey, { words: string; mask?: string }> = {
  shrimp: { words: "えび エビ 海老 蝦" },
  crab: { words: "かに カニ 蟹" },
  walnut: { words: "くるみ クルミ 胡桃" },
  wheat: { words: "小麦 グルテン パン粉 デュラムセモリナ 中華麺 焼きそば 焼そば 中華そば" },
  buckwheat: { words: "そば ソバ 蕎麦", mask: "焼きそば 焼そば 中華そば" },
  egg: { words: "卵 玉子 たまご タマゴ マヨネーズ" },
  milk: {
    words: "乳 ミルク チーズ バター ヨーグルト ホエイ ホエー カゼイン 生クリーム",
    mask: "乳化 乳酸 豆乳 ココナッツミルク アーモンドミルク ココアバター カカオバター ピーナッツバター",
  },
  peanut: { words: "落花生 ピーナッツ ピーナツ" },
  cashew: { words: "カシュー" },
  soy: { words: "大豆 豆乳 豆腐 醤油 しょうゆ しょう油 味噌 みそ 納豆 きなこ" },
  sesame: { words: "ごま ゴマ 胡麻" },
  fish: { words: "魚 さけ サケ 鮭 さば サバ 鯖 まぐろ マグロ 鮪 ツナ かつお カツオ 鰹 いわし イワシ たらこ 鱈 明太子 しらす 煮干 鯛 鯵 サーモン アンチョビ うなぎ ウナギ 鰻 かまぼこ ちくわ いくら イクラ 魚介 シーフード" },
  mollusc: {
    words: "いか イカ 烏賊 たこ タコ 蛸 あわび アワビ ほたて ホタテ 帆立 牡蠣 カキエキス あさり アサリ しじみ シジミ はまぐり 貝 魚介 シーフード",
    mask: "すいか スイカ タコス タコライス",
  },
  barley_rye: { words: "大麦 ライ麦 麦芽 もち麦 押麦" },
  other_nut: {
    words: "アーモンド ピスタチオ マカダミア ヘーゼルナッツ ペカン ピーカン ナッツ 栗 松の実",
    mask: "ピーナッツ カシューナッツ ココナッツ",
  },
};

// A segment with one of these describes possible cross-contamination, not an ingredient.
const CROSS_CONTACT = /工場|製造ライン|同一ライン|設備|混入|共有/;
// New segment at a line break, after "。", and before a phrase that usually opens a factory notice.
const SEGMENT_BREAK = /\n|(?<=。)|(?=本品製造|本製品|当製品|この製品|同じ工場|同一工場|同一ライン|同一製造ライン|※)/;
const EVIDENCE_LENGTH = 40;

function evidenceAround(text: string, index: number, length: number): string {
  const lead = Math.floor((EVIDENCE_LENGTH - length) / 2);
  const start = Math.max(0, Math.min(index - lead, text.length - EVIDENCE_LENGTH));
  return text.slice(start, start + EVIDENCE_LENGTH).trim();
}

function scan(text: string, level: AllergenHit["level"]): AllergenHit[] {
  return (Object.keys(RULES) as AllergenKey[]).flatMap((key) => {
    const { words, mask } = RULES[key];
    // Blanks keep the masked text the same length, so match positions still point into `text`.
    const masked = (mask?.split(" ") ?? []).reduce((t, word) => t.split(word).join(" ".repeat(word.length)), text);
    const match = new RegExp(words.split(" ").join("|")).exec(masked);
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

export function detectAllergens(ingredientsJa: string): AllergenHit[] {
  const segments = ingredientsJa.normalize("NFKC").split(SEGMENT_BREAK);
  const scanJoined = (parts: string[]) => scan(parts.join("").replace(/\s+/g, ""), "contains");
  const bySegment = segments.map((segment) => scan(segment, CROSS_CONTACT.test(segment) ? "may_contain" : "contains"));
  // Ingredient text alone, without whitespace: a word broken across lines there outranks a factory notice.
  const ingredients = scanJoined(segments.filter((segment) => !CROSS_CONTACT.test(segment)));
  const found = mergeHits(...bySegment, ingredients);
  // Last resort over the whole text. It only adds allergens not found above.
  const seen = new Set(found.map((hit) => hit.key));
  return [...found, ...scanJoined(segments).filter((hit) => !seen.has(hit.key))];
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

export function assessAllergies(
  labels: string[],
  label: Pick<SavedLabel, "allergens" | "ingredientsComplete" | "ingredientsConfirmed">,
): AllergyCheck[] {
  return labels.map((allergy) => {
    const group = ALLERGY_GROUPS[allergyLabelToKey(allergy) ?? ""] ?? [];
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
