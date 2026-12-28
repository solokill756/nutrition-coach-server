import { foldText } from "../common/text/search-fold";
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";

/** Soy sauce is brewed from soybeans and wheat. These have it, are cooked in it or are glazed with it. */
const SOY_SAUCE = [
  "nước tương", "xì dầu", "shoyu", "しょうゆ", "dầu hào", "オイスター", "つくだ煮", "tsukudani", "かば焼", "kabayaki", "照り焼き", "teriyaki", "角煮",
  "みりん干し", "味付け缶詰", "味付け開き", "đóng hộp tẩm vị", "kanroni", "あめ煮", "味付けのり", "なめたけ",
  "塩昆布", "福神漬", "焼き鳥", "yakitori", "焼き肉", "yakiniku", "焼き豚", "チャーシュー", "ジャーキー", "jerky", "めんつゆ", "mentsuyu", "おでん", "すまし汁",
  "ふりかけ", "furikake", "麻婆", "mapo", "甜麺醤", "テンメンジャン", "冷やし中華", "中華風合わせ酢", "三杯酢", "二杯酢", "ポン酢", "ponzu", "ごまだれ", "ごまドレッシング",
  "和風ドレッシング", "みたらし", "甘辛せんべい", "あられ", "焼きおにぎり", "松前漬", "卯の花", "親子丼", "牛丼",
  "切り干し大根の煮物", "きんぴら", "いため煮", "筑前煮", "肉じゃが", "南蛮漬", "酢豚", "八宝菜", "チャーハン",
  "中華ちまき", "つくね", "tsukune", "ぎょうざ", "gyoza", "しゅうまい", "xíu mại", "肉まん",
];
/** Dipped in flour and egg, or in a batter of both. */
const COATED = [
  "tempura", "天ぷら", "chiên xù", "tẩm bột", "とんかつ", "tonkatsu", "コロッケ", "korokke", "メンチカツ", "ハムカツ", "エビフライ", "イカフライ", "カキフライ", "魚フライ", "アジフライ",
];
/** Baked from flour, egg and butter or milk. */
const PASTRIES = [
  "su kem", "シュークリーム", "ケーキ", "bánh tart", "タルト", "waffle", "ワッフル", "donut", "ドーナツ", "danish", "デニッシュ", "クッキー", "cookie", "サブレ", "pancake", "メロンパン",
];
/** パイ alone is also in パイナップル and パパイア. */
const PIES = ["pie", "アップルパイ", "ミートパイ", "パイ皮", "リーフパイ"];

export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  eggs: [
    "trứng", "egg", "eggs", "mayonnaise", "マヨネーズ", "カスタード", "カステラ",
    "サウザン", "thousand island", "はんぺん", "どら焼き", "dorayaki", "今川焼き", "たい焼き", "ボーロ", "かわらせんべい", "巻きせんべい", "栗まんじゅう", "とうまんじゅう",
    "ババロア", "親子丼", "お好み焼き", "okonomiyaki", "たこ焼き", "ハンバーグ", ...COATED, ...PASTRIES,
  ],
  milk_lactose: [
    "sữa", "phô mai", "bơ sữa", "kem sữa", "milk", "cheese", "yogurt", "butter", "cream", "ice cream", "whey", "lactose", "buttermilk", "ghee", "casein", "kem", "バター", "チーズ", "クリーム",
    "チョコ", "sô-cô-la", "socola", "chocolate", "ホワイトソース", "béchamel", "グラタン", "gratin", "シチュー", "カスタード", "flan", "ババロア", "クロワッサン", "bánh sừng bò",
    "ロールパン", "ウエハース", "wafer", "ビスケット", "キャラメル", "caramel", "コンソメ", "マーガリン", "bơ thực vật", "ファットスプレッド", "ハンバーグ", ...PASTRIES, ...PIES,
  ],
  peanuts: ["đậu phộng", "lạc", "peanut", "peanuts"],
  tree_nuts: [
    "hạnh nhân", "óc chó", "hạt điều", "hạt dẻ", "hồ đào", "almond", "walnut", "cashew", "pecan", "hazelnut", "pistachio", "nut", "macadamia", "brazil", "hạt mắc ca", "hạt phỉ", "hạt dẻ cười", "macca",
    "hạt thông", "松の実", "bạch quả", "ぎんなん", "かやの実", "hạt kaya",
  ],
  fish: [
    "cá", "fish", "salmon", "tuna", "cod", "nước mắm", "fish sauce", "sardine", "mackerel", "anchovy", "tilapia", "catfish", "trout", "lươn", "dashi", "かつお", "だし",
    "めんつゆ", "mentsuyu", "おでん", "すまし汁", "みそ汁", "súp miso", "豚汁", "ふりかけ", "furikake", "キムチ", "kim chi", "三杯酢", "松前漬", "お好み焼き", "okonomiyaki", "たこ焼き",
    "親子丼", "牛丼", "卯の花", "切り干し大根の煮物", "たまご豆腐",
  ],
  shellfish: [
    "tôm", "cua", "ghẹ", "sò", "hàu", "nghêu", "mực", "shrimp", "prawn", "crab", "lobster", "oyster", "clam", "mussel", "squid", "scallop", "mollusk", "crustacean", "crayfish", "hến", "ốc", "mắm tép", "tép riu", "tép khô", "bào ngư", "bạch tuộc", "ngao", "vẹm", "えび", "かに",
    "dầu hào", "オイスター", "krill", "おきあみ", "hải sản", "八宝菜", "いしり", "キムチ", "kim chi", "お好み焼き", "okonomiyaki", "たこ焼き",
  ],
  soy: [
    "đậu nành", "đậu hũ", "đậu phụ", "tàu hũ", "soy", "soybean", "tofu", "edamame", "soymilk", "miso", "tempeh", "natto", "đậu tương", "大豆", "豆腐", "納豆", "味噌", "みそ",
    "ずんだ", "うぐいすもち", "ひなあられ", "豆板醤", "doubanjiang", "コンソメ", ...SOY_SAUCE,
  ],
  wheat_gluten: [
    "lúa mì", "bột mì", "mì", "bánh mì", "wheat", "flour", "bread", "pasta", "gluten", "barley", "rye", "spaghetti", "macaroni", "noodle", "couscous", "cracker", "udon", "ramen", "bánh quy", "bánh sừng bò", "há cảo", "naan", "pizza", "パン粉", "うどん", "ラーメン", "中華めん", "ビスケット", "お好み焼き", "たこ焼き",
    "lúa mạch", "押麦", "ライ麦", "麦ごはん", "麦こがし", "yến mạch", "オートミール", "コーンフレーク", "corn flakes", "bia", "ビール", "発泡酒", "穀物酢", "giấm ngũ cốc", "金山寺みそ", "ひしおみそ",
    "bông lan", "カステラ", "ウエハース", "wafer", "かりんとう", "karinto", "どら焼き", "dorayaki", "今川焼き", "たい焼き", "きんつば", "月餅", "bánh trung thu", "松風", "ちゃつう", "ボーロ",
    "南部せんべい", "栗まんじゅう", "とうまんじゅう", "蒸しまんじゅう", "蒸しようかん", "カスタードクリーム", "麦芽コーヒー", "anh đào kiểu kanto", "bánh bao", "カバーリングチョコレート", "カレールウ", "ハヤシルウ", "roux", "カレーライス", "ビーフカレー",
    "チキンカレー", "ポークカレー", "シチュー", "デミグラス", "demi-glace", "ミートソース", "ホワイトソース", "béchamel", "グラタン", "gratin", "クリームスープ", "コンソメ", "のから揚げ", "から揚げ粉", "karaage",
    "ナゲット", "nugget", "ハンバーグ", "ミートボール", "春巻き", "chả giò", "焼きそば", "yakisoba", ...SOY_SAUCE, ...COATED, ...PASTRIES, ...PIES,
  ],
  sesame: [
    "mè", "vừng", "sesame", "tahini",
    "ラー油", "rayu", "ナムル", "namul", "中華風合わせ酢", "冷やし中華", "焼き肉", "yakiniku", "ふりかけ", "furikake", "昆布のつくだ煮",
  ],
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
