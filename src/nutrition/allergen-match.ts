import { foldText } from "../common/text/search-fold";
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";

/**
 * Foods whose name says nothing of what is in them. A product counts with what its usual makers in Japan put in, also in
 * small amounts: a food taken out for nothing costs one ingredient, a food let through can cause a reaction.
 */
const MADE_WITH: [allergens: string[], words: string[]][] = [
  // Soy sauce is brewed from soybeans and wheat. These have it, are cooked in it or are glazed with it.
  [["soy", "wheat_gluten"], [
    "nước tương", "xì dầu", "shoyu", "しょうゆ", "dầu hào", "オイスター", "つくだ煮", "tsukudani", "かば焼", "kabayaki", "照り焼き", "teriyaki", "角煮",
    "みりん干し", "味付け缶詰", "味付け開き", "đóng hộp tẩm vị", "kanroni", "あめ煮", "なめたけ",
    "塩昆布", "福神漬", "焼き鳥", "yakitori", "焼き肉", "yakiniku", "ジャーキー", "jerky", "めんつゆ", "mentsuyu", "おでん", "すまし汁",
    "甜麺醤", "テンメンジャン", "冷やし中華", "中華風合わせ酢", "三杯酢", "二杯酢",
    "みたらし", "甘辛せんべい", "焼きおにぎり", "松前漬", "卯の花", "親子丼", "牛丼", "南蛮漬",
    "イクラ", "ikura", "すじこ", "sujiko", "明太子", "mentaiko", "塩辛", "shiokara", "酒盗", "shuto", "調味干し", "いかのくん製", "ホタルイカ くん製", "はちの子",
    "べったら漬", "油揚げ 甘煮", "いなり", "寺納豆", "豆板醤", "doubanjiang", "コチュジャン", "gochujang", "おのろけ豆", "ゆべし", "五平もち", "gohei", "せんべい", "senbei",
    "ごまだれ", "ナムル", "namul", "かりんとう", "karinto", "松風",
  ]],
  // The same, with bonito stock.
  [["soy", "wheat_gluten", "fish"], [
    "煮物", "いため煮", "筑前煮", "肉じゃが", "nikujaga", "きんぴら", "kinpira", "厚焼きたまご", "tamagoyaki", "atsuyaki", "だし巻き", "dashimaki", "たまご豆腐", "tamago dofu",
    "ごま和え", "goma ae", "白和え", "shira ae", "酢みそ", "ごま酢", "なます", "namasu", "みそ汁", "súp miso", "豚汁", "tonjiru", "ポン酢", "ponzu", "鍋つゆ", "お茶漬け", "ochazuke",
    "和風ドレッシング", "調味漬", "たくあん", "takuan", "ザーサイ", "zha cai", "高菜漬", "しば漬", "shibazuke", "からし漬", "めんま", "メンマ", "menma",
    "ウスターソース", "worcester", "worcestershire", "中濃ソース", "とんかつソース", "お好み焼き", "okonomiyaki", "たこ焼き", "takoyaki", "焼きそば", "yakisoba", "キムチ", "kim chi", "kimchi", "味付けのり",
  ]],
  [["sesame"], [
    "きんぴら", "kinpira", "白和え", "shira ae", "がんもどき", "ganmodoki", "キムチ", "kim chi", "kimchi", "和風ドレッシング", "かりんとう", "karinto", "松風", "ちゃつう", "五平もち", "gohei", "おこし", "okoshi",
    "赤飯", "sekihan",
  ]],
  [["shellfish"], ["焼きそば", "yakisoba", "味付けのり"]],
  [["shellfish", "soy", "wheat_gluten", "sesame"], ["あられ", "arare"]],
  [["eggs", "milk_lactose", "fish", "soy", "wheat_gluten", "sesame"], ["ふりかけ", "furikake"]],
  [["eggs", "milk_lactose", "fish", "shellfish", "soy", "wheat_gluten", "sesame"], [
    "即席中華めん", "カップめん", "カップ麺", "カップうどん", "カップ焼きそば", "ラーメン", "ramen", "mì gói", "mì ly", "mì ăn liền", "instant noodle", "instant noodles", "cup noodle", "cup noodles",
  ]],
  [["eggs", "soy", "wheat_gluten"], ["中華めん"]],
  [["eggs"], ["グラタン", "gratin"]],
  [["eggs", "milk_lactose", "shellfish", "soy", "wheat_gluten", "sesame"], [
    "ぎょうざ", "gyoza", "há cảo", "しゅうまい", "xíu mại", "春巻き", "chả giò", "肉まん", "あんまん", "bánh bao", "チャーハン", "cơm chiên", "fried rice", "中華ちまき", "酢豚", "八宝菜", "エビチリ", "ebi chili", "麻婆", "mapo",
  ]],
  // Stock cubes, roux and the stews and sauces made of them.
  [["milk_lactose", "soy", "wheat_gluten"], [
    "だしの素", "おでんの素", "コンソメ", "ブイヨン", "bouillon", "ハヤシルウ", "roux", "シチュー", "デミグラス", "demi glace", "ミートソース", "ホワイトソース", "béchamel", "グラタン", "gratin", "クリームスープ",
    "ピラフ", "pilaf",
  ]],
  [["milk_lactose", "soy", "wheat_gluten", "sesame"], ["鶏がらだし", "鶏ガラスープ", "中華だし"]],
  [["milk_lactose", "soy", "wheat_gluten", "sesame", "peanuts", "tree_nuts"], [
    "カレールウ", "カレーライス", "ビーフカレー", "チキンカレー", "ポークカレー", "カレーパン", "viên cà ri", "cà ri gà", "cà ri bò", "cà ri lợn", "cà ri heo",
  ]],
  // Egg white, milk protein and soy protein bind these and keep them juicy.
  [["eggs", "milk_lactose", "soy"], [
    "ハム", "ham", "giăm bông", "dăm bông", "prosciutto", "ソーセージ", "sausage", "xúc xích", "lạp xưởng", "サラミ", "salami", "ベーコン", "bacon", "thịt xông khói", "thịt nguội",
    "ランチョンミート", "luncheon meat", "thịt hộp", "コンビーフ", "corned beef", "スモークタン", "スモークレバー", "レバーペースト", "pa tê", "pate", "ローストビーフ", "roast beef",
    "焼き豚", "チャーシュー", "xá xíu", "つくね", "tsukune", "ミートボール", "肉団子", "meatball", "thịt viên",
  ]],
  [["wheat_gluten"], ["焼き豚", "チャーシュー", "xá xíu", "つくね", "tsukune", "ミートボール", "肉団子", "meatball"]],
  [["eggs", "milk_lactose", "fish", "soy", "wheat_gluten"], [
    "かまぼこ", "kamaboko", "ちくわ", "竹輪", "chikuwa", "さつま揚げ", "satsuma age", "なると", "naruto", "カニカマ", "kanikama", "thanh cua", "はんぺん", "hanpen", "つみれ", "tsumire", "伊達巻", "datemaki",
    "魚肉ハム", "魚肉ソーセージ", "chả cá", "cá viên", "fish cake", "surimi",
  ]],
  [["shellfish"], ["カニカマ", "kanikama", "thanh cua"]],
  // Dipped in flour and egg, or in a batter of both.
  [["eggs", "wheat_gluten"], ["tempura", "天ぷら"]],
  [["eggs", "milk_lactose", "soy", "wheat_gluten"], [
    "パン粉", "chiên xù", "tẩm bột", "とんかつ", "tonkatsu", "コロッケ", "korokke", "メンチカツ", "ハムカツ", "エビフライ", "イカフライ", "カキフライ", "魚フライ", "アジフライ",
    "のから揚げ", "から揚げ粉", "唐揚", "karaage", "gà rán", "ナゲット", "nugget", "ハンバーグ", "ハンバーガー", "hamburger", "お好み焼き", "okonomiyaki", "たこ焼き", "takoyaki",
  ]],
  // Baked from flour, egg and butter or milk, or sold with a cream of plant fat.
  [["eggs", "milk_lactose", "soy", "wheat_gluten"], [
    "su kem", "シュークリーム", "ケーキ", "bánh tart", "タルト", "waffle", "ワッフル", "donut", "ドーナツ", "danish", "デニッシュ", "クッキー", "cookie", "サブレ", "pancake", "bông lan", "カステラ",
    "ビスケット", "bánh quy", "ウエハース", "wafer", "どら焼き", "dorayaki", "今川焼き", "たい焼き", "ボーロ", "かわらせんべい", "巻きせんべい", "栗まんじゅう", "とうまんじゅう", "月餅", "bánh trung thu",
    // パイ alone is also in パイナップル and パパイア.
    "pie", "アップルパイ", "ミートパイ", "パイ皮", "リーフパイ",
    "bánh mì ngọt", "菓子パン", "anpan", "あんパン", "ジャムパン", "クリームパン", "カレーパン", "チョコパン", "メロンパン", "揚げパン", "コロネ", "ロールパン",
  ]],
  [["milk_lactose", "soy"], ["bánh mì", "bread", "パン", "bánh sừng bò", "クロワッサン", "naan", "pizza", "ピザ", "クラッカー", "cracker", "プレッツェル", "pretzel", "bắp rang bơ", "ポップコーン", "popcorn"]],
  [["milk_lactose", "soy", "wheat_gluten"], ["ポテトチップス", "コーンスナック", "コーンフレーク", "corn flakes", "snack khoai tây", "snack ngô", "小麦粉スナック"]],
  [["shellfish"], ["小麦粉スナック"]],
  [["eggs", "milk_lactose", "soy", "wheat_gluten", "sesame"], ["フレンチドレッシング", "サウザンアイランドドレッシング", "シーザードレッシング", "ごまドレッシング", "和風ドレッシング", "sốt salad"]],
  [["eggs", "soy"], ["マヨネーズ", "mayonnaise", "マシュマロ", "marshmallow"]],
  [["eggs", "milk_lactose", "soy"], ["アイスクリーム", "ice cream", "kem lạnh", "kem tươi", "ice milk", "アイスミルク", "ラクトアイス", "ソフトクリーム", "シャーベット", "sherbet"]],
  // Soybean oil or lecithin.
  [["soy"], [
    "マーガリン", "bơ thực vật", "ファットスプレッド", "ショートニング", "shortening", "サラダ油", "調合油", "dầu ăn", "油漬", "チョコ", "sô-cô-la", "socola", "chocolate", "キャラメル", "caramel",
    "バタースコッチ", "ミルクココア", "ホイップ", "植物性脂肪", "béo thực vật", "コーヒーフレッシュ", "クリーミングパウダー", "ピーナッツバター", "bơ lạc", "peanut butter",
  ]],
  // Dusted with roasted soy flour.
  [["soy"], ["八つ橋", "yatsuhashi", "草もち", "kusa mochi", "くずもち", "kuzumochi", "わらびもち"]],
  // One allergen each.
  [["eggs"], ["かるかん", "karukan", "がんもどき", "ganmodoki", "生パスタ"]],
  [["milk_lactose"], ["コーヒーゼリー", "グラッセ", "ラムネ", "ramune"]],
  [["wheat_gluten"], ["黒酢", "ういろう", "uiro", "chikuwabu"]],
  [["peanuts"], ["ごまだれ", "おこし", "okoshi"]],
  [["tree_nuts"], ["五平もち", "gohei", "中華風クッキー"]],
  [["buckwheat"], ["冷めん", "reimen"]],
];

/** The words for the allergen itself and for foods that are always made of it. */
const NAMED: Record<string, string[]> = {
  eggs: [
    "trứng", "egg", "eggs", "カスタード", "サウザン", "thousand island", "ババロア", "親子丼",
  ],
  milk_lactose: [
    "sữa", "phô mai", "bơ sữa", "kem sữa", "milk", "cheese", "yogurt", "butter", "cream", "whey", "lactose", "buttermilk", "ghee", "casein", "kem",
    "バター", "チーズ", "クリーム", "チョコ", "sô-cô-la", "socola", "chocolate", "カスタード", "flan", "ババロア", "キャラメル", "caramel", "マーガリン", "bơ thực vật", "ファットスプレッド",
  ],
  peanuts: [
    "đậu phộng", "lạc", "peanut", "peanuts",
  ],
  tree_nuts: [
    "hạnh nhân", "óc chó", "hạt điều", "hạt dẻ", "hồ đào", "almond", "walnut", "cashew", "pecan", "hazelnut", "pistachio", "nut", "macadamia",
    "brazil", "hạt mắc ca", "hạt phỉ", "hạt dẻ cười", "macca", "hạt thông", "松の実", "bạch quả", "ぎんなん", "かやの実", "hạt kaya",
  ],
  fish: [
    "cá", "fish", "salmon", "tuna", "cod", "nước mắm", "fish sauce", "sardine", "mackerel", "anchovy", "tilapia", "catfish", "trout", "lươn", "dashi",
    "かつお", "だし", "めんつゆ", "mentsuyu", "おでん", "すまし汁", "三杯酢", "松前漬", "親子丼", "牛丼", "卯の花", "切り干し大根の煮物",
  ],
  shellfish: [
    "tôm", "cua", "ghẹ", "sò", "hàu", "nghêu", "mực", "shrimp", "prawn", "crab", "lobster", "oyster", "clam", "mussel", "squid", "scallop", "mollusk",
    "crustacean", "crayfish", "hến", "ốc", "mắm tép", "tép riu", "tép khô", "bào ngư", "bạch tuộc", "ngao", "vẹm", "えび", "かに", "dầu hào", "オイスター",
    "krill", "おきあみ", "hải sản", "いしり", "キムチ", "kim chi", "お好み焼き", "okonomiyaki", "たこ焼き",
  ],
  soy: [
    "đậu nành", "đậu hũ", "đậu phụ", "tàu hũ", "soy", "soybean", "tofu", "edamame", "soymilk", "miso", "tempeh", "natto", "đậu tương", "大豆", "豆腐",
    "納豆", "味噌", "みそ", "ずんだ", "うぐいすもち", "ひなあられ",
  ],
  wheat_gluten: [
    "lúa mì", "bột mì", "mì", "bánh mì", "wheat", "flour", "bread", "pasta", "gluten", "barley", "rye", "spaghetti", "macaroni", "noodle", "couscous",
    "cracker", "udon", "bánh sừng bò", "naan", "pizza", "うどん", "lúa mạch", "押麦", "ライ麦", "麦ごはん", "麦こがし", "yến mạch", "オートミール", "bia", "ビール", "発泡酒",
    "穀物酢", "giấm ngũ cốc", "金山寺みそ", "ひしおみそ", "かりんとう", "karinto", "きんつば", "松風", "ちゃつう", "南部せんべい", "蒸しまんじゅう", "蒸しようかん", "カスタードクリーム", "麦芽コーヒー",
    "anh đào kiểu kanto", "カバーリングチョコレート", "demi-glace",
  ],
  sesame: [
    "mè", "vừng", "sesame", "tahini", "ラー油", "rayu", "ナムル", "namul", "中華風合わせ酢", "冷やし中華", "焼き肉", "yakiniku", "昆布のつくだ煮",
  ],
  buckwheat: [
    "soba", "buckwheat", "kiều mạch", "tam giác mạch", "蕎麦",
  ],
};

export const foodsMadeWith = (key: string) => MADE_WITH.flatMap(([allergens, foods]) => (allergens.includes(key) ? foods : []));

export const ALLERGEN_KEYWORDS: Record<string, string[]> = Object.fromEntries(
  Object.entries(NAMED).map(([key, words]) => [key, [...words, ...foodsMadeWith(key)]]),
);

/** Read in other words, because a food listed above is inside the name: a wheat dumpling, flour and yeast for bread, rice paper. */
const LOOK_ALIKES: [RegExp, string][] = [
  [/[ちチ][くク][わワ][ぶブ]/g, "うどん"],
  [/(làm|men) bánh mì/gi, "$1 mì"],
  [/生春巻きの皮/g, ""],
];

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

function containsSequence(haystack: string[], needle: string[], allowPlural: boolean): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((token, j) => tokenMatches(haystack[i + j], token, allowPlural))) return true;
  }
  return false;
}

type Keyword = { folded: string } | { tokens: string[]; allowPlural: boolean };

function toKeyword(word: string): Keyword {
  if (JAPANESE.test(word)) return { folded: foldText(word.trim()) };
  const tokens = tokenize(word);
  // English plural tolerance only for single-token ASCII-letter keywords.
  return { tokens, allowPlural: tokens.length === 1 && /^[a-z]+$/.test(tokens[0]) };
}

/** Prepared once: doing it for each name took most of the time of a search. */
const KEYWORDS = new Map(Object.entries(ALLERGEN_KEYWORDS).map(([key, words]) => [key, words.map(toKeyword)]));

/**
 * Returns the user's allergy labels (as given) that match the food name by whole-token keyword sequence. Japanese is
 * written without spaces, so a Japanese keyword counts anywhere in the name, in either kana.
 */
export function findAllergens(foodName: string, allergies: string[]): string[] {
  const name = LOOK_ALIKES.reduce((text, [look, read]) => text.replace(look, read), foodName.normalize("NFC"));
  const nameTokens = tokenize(name);
  const folded = foldText(name);
  return allergies.filter((label) => {
    const keywords = KEYWORDS.get(allergyLabelToKey(label) ?? "") ?? [toKeyword(label.trim())];
    return keywords.some((keyword) =>
      "folded" in keyword ? folded.includes(keyword.folded) : containsSequence(nameTokens, keyword.tokens, keyword.allowPlural));
  });
}
