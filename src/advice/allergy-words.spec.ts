import { ALLERGEN_KEYWORDS } from "../nutrition/allergen-match";
import { mentionsAllergen } from "./allergy-words";

const LABELS: Record<string, string> = {
  eggs: "Eggs",
  milk_lactose: "Milk or lactose",
  peanuts: "Peanuts",
  tree_nuts: "Tree nuts",
  fish: "Fish",
  shellfish: "Shellfish",
  soy: "Soy",
  wheat_gluten: "Wheat or gluten",
  sesame: "Sesame",
  buckwheat: "Buckwheat (soba)",
};

// [allergy, texts that name it, texts that do not]
const CASES: [string, string[], string[]][] = [
  [
    "Wheat or gluten",
    [
      "うどん", "パン", "ラーメン", "餃子", "bánh mì", "mì ly", "noodles", "bread", "焼きそば",
      "食パン", "そうめん", "つけ麺", "カレーライス", "天ぷら", "とんかつ", "からあげ", "お好み焼き", "ピザ", "ケーキ", "ビール", "麦茶",
      "しょうゆ", "nước tương", "mỳ gói", "quẩy", "nui xào", "há cảo", "hoành thánh", "bia", "pasta", "gyoza", "sandwiches",
      "フライパンで焼いたパン", "パンプキンパイ",
    ],
    ["cơm trắng", "phở", "ご飯", "rice", "フライパンで焼く", "かぼちゃ (パンプキン)", "パイナップル", "スパイス", "rau luộc", "サプリメント"],
  ],
  [
    "Shellfish",
    [
      "hải sản", "tôm", "mực", "nghêu", "えび", "ｴﾋﾞ", "エビ", "いか焼き", "今日はえびを", "seafood", "shrimp",
      "カニ", "ｶﾆ", "毛がに", "タコ", "たこ焼き", "牡蠣", "かきフライ", "あさりの味噌汁", "ほたて", "海鮮丼", "お寿司", "シーフード",
      "cua", "bạch tuộc", "sò điệp", "ốc", "hàu", "dầu hào", "mắm tôm", "bún riêu", "prawns", "crab", "oyster sauce", "squid",
      // Look-alikes of the masked phrases that do name the food.
      "今日はいかがおすすめです", "いかにレモンをかける", "いかにしてみましょう", "魚やかにを控える", "昼からかにを食べる", "新鮮ないかも", "いからーめん", "XO醤", "チヂミ",
    ],
    [
      "いかがですか", "いかに", "ほかに", "食べたことがある", "mức muối", "サラダはいかがでしょう。", "いかなる", "確かに", "わずかに",
      "穏やかに", "明らかに", "滑らかに", "さすがに", "塩分が多いから", "多いかもしれません", "食べたことは", "すいか", "スイカ", "タコス",
      "オーガニック", "エビデンス", "メカニズム", "かき混ぜる", "của bạn", "ăn chừng mực",
    ],
  ],
  [
    "Fish",
    [
      "cá hồi", "nước mắm", "さけおにぎり", "だし", "tuna", "cá", "cá thu", "canh chua", "lươn", "chả cá",
      "鮭", "サケ", "ｻｹ", "さば缶", "アジフライ", "まぐろ", "ツナ", "ちくわ", "かつお節", "めんつゆ", "味噌汁", "刺身", "寿司", "しらす", "たらこ",
      "たら鍋", "さけてんぷら", "とっただしを使う", "これはだしを使う", "外食ですしを食べる", "さけてりやき", "いくら丼", "salmon", "anchovies", "fish sauce", "dashi", "sushi", "sea bass", "miso soup",
    ],
    [
      "cá nhân", "避けましょう", "さけて", "cá tính", "cà chua", "ca cao", "さける", "塩分をさけましょう", "食べたら", "ただし、水は飲む",
      "おすすめですし、", "3日ぶり", "になると", "減塩をめざしましょう", "アジア",
    ],
  ],
  [
    "Peanuts",
    ["đậu phộng", "lạc rang", "đậu phụng", "bơ lạc", "muối vừng", "gỏi gà", "落花生", "ピーナッツ", "ﾋﾟｰﾅｯﾂ", "柿の種", "ナッツ", "peanut butter", "nuts"],
    ["liên lạc", "lạc quan", "câu lạc bộ", "ココナッツ", "ドーナッツ", "đậu bắp"],
  ],
  [
    "Milk or lactose",
    [
      "sữa chua", "phô mai", "チーズ", "cheese", "sữa", "bơ", "kem", "trà sữa", "sô cô la",
      "牛乳", "ヨーグルト", "ﾖｰｸﾞﾙﾄ", "バター", "アイス", "カフェラテ", "グラタン", "シチュー", "プリン", "乳酸菌飲料", "milk tea", "yoghurt", "ice cream", "latte",
      "sữa đậu nành hoặc sữa tươi", "豆乳か牛乳",
    ],
    ["豆乳", "sữa đậu nành", "soy milk", "ココナッツミルク", "peanut butter", "プリン体", "乳化剤", "quả bơ", "đi kèm"],
  ],
  [
    "Eggs",
    [
      "trứng", "卵", "親子丼", "egg", "hột vịt lộn", "ốp la", "bánh flan", "たまご", "タマゴ", "玉子焼き", "マヨネーズ", "オムライス", "茶碗蒸し",
      "目玉焼き", "カツ丼", "ハム", "プリン", "卵白", "mayonnaise", "omelette", "eggs",
    ],
    ["eggplant", "cà tím", "白身魚", "玉ねぎ", "プリン体"],
  ],
  [
    "Soy",
    [
      "nước tương", "miso", "納豆", "しょうゆ", "豆乳", "đậu phụ", "đậu hũ", "xì dầu", "tào phớ", "bún đậu", "chấm tương", "nước tương tự làm",
      "豆腐", "醤油", "みそ汁", "ミソ", "枝豆", "油揚げ", "きなこ", "照り焼き", "ポン酢", "tofu", "soy sauce", "soybeans", "edamame", "sữa đậu nành",
    ],
    ["tương đương", "tương đối", "đậu bắp", "コーヒー豆", "cà phê", "green beans"],
  ],
  [
    "Sesame",
    ["vừng", "mè", "ごま", "ゴマ", "ｺﾞﾏ", "胡麻", "ごま油", "担々麺", "ナムル", "dầu mè", "sesame oil", "tahini"],
    ["たまごまたは納豆", "ごまかす", "りんごまたはみかん", "mẹ", "me"],
  ],
  [
    "Buckwheat (soba)",
    ["soba", "ざるそば", "そば", "ソバ", "蕎麦", "kiều mạch", "buckwheat", "焼きそばとざるそば", "ガレット"],
    ["焼きそば", "焼そば", "中華そば", "yakisoba", "うどん"],
  ],
  [
    "Tree nuts",
    [
      "hạt điều", "アーモンド", "nuts", "hạnh nhân", "óc chó", "một nắm hạt", "mắc ca",
      "くるみ", "クルミ", "カシューナッツ", "ミックスナッツ", "栗ご飯", "モンブラン", "walnuts", "almond milk", "pesto",
    ],
    ["hạt tiêu", "hạt nêm", "ngũ cốc nguyên hạt", "ココナッツ", "ピーナッツ", "ゆっくり", "coconut", "nutmeg", "doughnut"],
  ],
];

describe("mentionsAllergen", () => {
  describe.each(CASES)("%s", (allergy, named, other) => {
    it.each(named)("finds it in %s", (text) => {
      expect(mentionsAllergen(text, [allergy])).toBe(true);
    });

    it.each(other)("does not find it in %s", (text) => {
      expect(mentionsAllergen(text, [allergy])).toBe(false);
    });
  });

  it.each(Object.entries(ALLERGEN_KEYWORDS))("knows every word the food search uses for %s", (key, words) => {
    expect(words.filter((word) => !mentionsAllergen(word, [LABELS[key]]))).toEqual([]);
  });

  it("finds words inside whole sentences, whichever language they are in", () => {
    expect(mentionsAllergen("Bạn có thể đổi ramen sang món khác.", ["Wheat or gluten"])).toBe(true);
    expect(mentionsAllergen("夕食はShrimpサラダにしましょう。", ["Shellfish"])).toBe(true);
    expect(mentionsAllergen("Thử món さば nướng nhé.", ["Fish"])).toBe(true);
    expect(mentionsAllergen("Hôm nay bạn ăn ít muối hơn. Rất tốt!", Object.values(LABELS))).toBe(false);
    expect(mentionsAllergen("今日は水をもう少し飲みましょう。", Object.values(LABELS))).toBe(false);
    expect(mentionsAllergen("Try drinking a little more water today.", Object.values(LABELS))).toBe(false);
  });

  it("is not fooled by the way the text is written", () => {
    expect(mentionsAllergen("Trứng".normalize("NFD"), ["Eggs"])).toBe(true);
    expect(mentionsAllergen("TÔM", ["Shellfish"])).toBe(true);
    expect(mentionsAllergen("え\nび", ["Shellfish"])).toBe(true);
    expect(mentionsAllergen("ラ−メン", ["Wheat or gluten"])).toBe(true);
    expect(mentionsAllergen("đậu\u00a0phộng", ["Peanuts"])).toBe(true);
    expect(mentionsAllergen("shr\u200bimp", ["Shellfish"])).toBe(true);
    expect(mentionsAllergen("ice-cream", ["Milk or lactose"])).toBe(true);
  });

  it("checks every allergy of the person", () => {
    expect(mentionsAllergen("豆乳", ["Milk or lactose", "Soy"])).toBe(true);
    expect(mentionsAllergen("豆乳", [" milk OR lactose "])).toBe(false);
  });

  it("is always false without an allergy", () => {
    expect(mentionsAllergen("tôm, trứng, パン", [])).toBe(false);
    expect(mentionsAllergen("tôm, trứng, パン", ["", "  "])).toBe(false);
  });

  it("is always true for an allergy it has no words for", () => {
    expect(mentionsAllergen("uống thêm nước", ["dâu tây"])).toBe(true);
    expect(mentionsAllergen("", ["Eggs", "dâu tây"])).toBe(true);
  });
});
