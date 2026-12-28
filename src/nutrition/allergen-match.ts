import { foldText } from "../common/text/search-fold";
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";

export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  eggs: ["trứng", "egg", "eggs", "mayonnaise", "マヨネーズ", "カスタード", "カステラ"],
  milk_lactose: ["sữa", "phô mai", "bơ sữa", "kem sữa", "milk", "cheese", "yogurt", "butter", "cream", "ice cream", "whey", "lactose", "buttermilk", "ghee", "casein", "kem", "バター", "チーズ", "クリーム"],
  peanuts: ["đậu phộng", "lạc", "peanut", "peanuts"],
  tree_nuts: ["hạnh nhân", "óc chó", "hạt điều", "hạt dẻ", "hồ đào", "almond", "walnut", "cashew", "pecan", "hazelnut", "pistachio", "nut", "macadamia", "brazil", "hạt mắc ca", "hạt phỉ", "hạt dẻ cười", "macca"],
  fish: ["cá", "fish", "salmon", "tuna", "cod", "nước mắm", "fish sauce", "sardine", "mackerel", "anchovy", "tilapia", "catfish", "trout", "lươn", "dashi", "かつお", "だし"],
  shellfish: ["tôm", "cua", "ghẹ", "sò", "hàu", "nghêu", "mực", "shrimp", "prawn", "crab", "lobster", "oyster", "clam", "mussel", "squid", "scallop", "mollusk", "crustacean", "crayfish", "hến", "ốc", "mắm tép", "tép riu", "tép khô", "bào ngư", "bạch tuộc", "ngao", "vẹm", "えび", "かに"],
  soy: ["đậu nành", "đậu hũ", "đậu phụ", "tàu hũ", "nước tương", "xì dầu", "soy", "soybean", "tofu", "edamame", "soymilk", "miso", "tempeh", "natto", "đậu tương", "大豆", "豆腐", "納豆", "味噌", "みそ", "しょうゆ"],
  wheat_gluten: ["lúa mì", "bột mì", "mì", "bánh mì", "wheat", "flour", "bread", "pasta", "gluten", "barley", "rye", "spaghetti", "macaroni", "noodle", "couscous", "cracker", "udon", "ramen", "tempura", "chiên xù", "bánh quy", "bánh sừng bò", "há cảo", "naan", "pizza", "パン粉", "うどん", "ラーメン", "中華めん", "天ぷら", "ぎょうざ", "しゅうまい", "ケーキ", "クッキー", "ビスケット", "ドーナツ", "コロッケ", "とんかつ", "お好み焼き", "たこ焼き"],
  sesame: ["mè", "vừng", "sesame", "tahini"],
  buckwheat: ["soba", "buckwheat", "kiều mạch", "tam giác mạch", "蕎麦"],
};

const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

function tokenize(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function tokenMatches(foodToken: string, keywordToken: string, allowPlural: boolean): boolean {
  if (foodToken === keywordToken) return true;
  return allowPlural && (foodToken === keywordToken + "s" || foodToken === keywordToken + "es");
}

function containsSequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  // English plural tolerance only for single-token ASCII-letter keywords.
  const allowPlural = needle.length === 1 && /^[a-z]+$/.test(needle[0]);
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((token, j) => tokenMatches(haystack[i + j], token, allowPlural))) return true;
  }
  return false;
}

/**
 * Returns the user's allergy labels (as given) that match the food name by whole-token keyword sequence. Japanese is
 * written without spaces, so a Japanese keyword counts anywhere in the name, in either kana.
 */
export function findAllergens(foodName: string, allergies: string[]): string[] {
  const nameTokens = tokenize(foodName);
  const folded = foldText(foodName);
  return allergies.filter((label) => {
    const key = allergyLabelToKey(label);
    const keywords = key && ALLERGEN_KEYWORDS[key] ? ALLERGEN_KEYWORDS[key] : [label.trim()];
    return keywords.some((keyword) =>
      JAPANESE.test(keyword) ? folded.includes(foldText(keyword.trim())) : containsSequence(nameTokens, tokenize(keyword)));
  });
}
