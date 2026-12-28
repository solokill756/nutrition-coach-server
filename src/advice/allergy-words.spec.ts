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
      // Japanese grain vinegar is made with wheat.
      "酢", "お酢", "穀物酢", "黒酢", "酢の物", "ビネガー", "レモンやお酢を使う", "vinegar", "rice vinegar", "giấm", "dấm", "nước giấm",
    ],
    ["酢橘", "すだち", "giảm muối", "giảm bớt", "cơm trắng", "phở", "ご飯", "rice", "フライパンで焼く", "かぼちゃ (パンプキン)", "パイナップル", "スパイス", "rau luộc", "サプリメント", "mì chính", "天気", "寒天", "いっぱい", "メンタル"],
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
      "オーガニック", "エビデンス", "メカニズム", "かき混ぜる", "của bạn", "ăn chừng mực", "mực nước",
      "歩いたことは", "続けたことで", "多いか少ないか", "続けていかれると", "塩辛い味", "おいしそうに", "本当に", "歯みがき",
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
      "おすすめですし、", "いくらか減らす", "効果をもたらす", "できたら", "減らしたら", "はたらき", "食べたいの", "3日ぶり", "になると", "減塩をめざしましょう", "アジア",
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
      "trứng", "卵", "親子丼", "親子煮", "egg", "hột vịt lộn", "ốp la", "bánh flan", "たまご", "タマゴ", "玉子焼き", "マヨネーズ", "オムライス", "茶碗蒸し",
      "目玉焼き", "カツ丼", "ハム", "プリン", "卵白", "mayonnaise", "omelette", "eggs",
    ],
    ["eggplant", "cà tím", "白身魚", "白身の魚", "玉ねぎ", "プリン体"],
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

// Everyday foods by family, separated by commas: shop, izakaya, family restaurant, bakery and street food menus.
const MENUS: Record<string, string> = {
  Shellfish: `生ガキ, 生がき, 岩ガキ, 岩がき, 真ガキ, 焼きガキ, 蒸しガキ, 牡蛎, ゆでだこ, 茹でだこ, 酢だこ, 真だこ, 真ダコ, 水だこ, 生だこ, イイダコ,
    ゲソ, げそ揚げ, ゲソ天, あたりめ, 塩辛, いかの塩辛, うに, うに軍艦, 塩うに, うにパスタ, うにを食べる, 今日はうにを, 天ざる, 天むす, えび天, いか天, 毛ガニ, ずわいがに,
    カップヌードル, グリーンカレー, ナシゴレン, ソムタム, 生春巻き, おせち, chem chép, nghiêu, bánh bèo, bánh bột lọc, bánh khọt, hủ tiếu Nam Vang, mì Quảng,
    bánh tráng trộn, lẩu, bún mắm, laksa, vongole, kaki fry, mực nước dừa, 土手鍋, あさりの酒蒸し, ホンビノス, ほやの刺身, 海鮮あんかけ, cháo hào, ruốc, rạm, ebimayo, ikayaki, takowasa`,
  Fish: `さかな, おさかな, 焼きざかな, シーチキン, トロ, 中とろ, 大とろ, びんちょう, 今日はたらを控えましょう, 生たら, 焼きたら, たらの芽とたらの塩焼き, 銀だら, たいの塩焼き, たいめし, タイ,
    削り節, けずりぶし, かつぶし, ひつまぶし, かばやき, うな玉, えんがわ, のどぐろ, ワカサギ, きびなご, トラウト, 紅ざけ, 戻りがつお, いなりずし, ちらしずし, お茶漬け, 干物,
    ガパオライス, 西京焼き, ムニエル, 南蛮漬け, あら汁, いくらかけご飯, いくらかまぐろ, ba sa, hake, whitefish, thịt kho, cơm tấm, bánh cuốn, bánh xèo, chả giò, gỏi cuốn,
    nem nướng, bún bò Huế, phở, tonjiru, negitoro, tekkadon, 今日はたらこを, 鍋にたらと野菜を入れる, オイルサーディン, のり弁, 幕の内弁当, 切り干し大根, もずく酢, はたはた,
    ちゃんちゃん焼き, unaju, crab stick`,
  "Milk or lactose": `ヤクルト, ﾔｸﾙﾄ, Yakult, カルピス, Calpis, ピルクル, Probi, Vinamilk, Milo, ミロ, フラペチーノ, frappuccino, flat white, フラットホワイト, いちごオレ, バナナオレ,
    カフェ・オ・レ, ホイップ, コーンスープ, corn soup, マッシュポテト, mashed potatoes, 杏仁豆腐, ハーゲンダッツ, bubble tea, タピオカ, cà phê muối, bạc sỉu,
    trân châu đường đen, yaourt, quesadilla, tzatziki, ちーず, ばたー, ぎゅうにゅう, バターナン, ガトーショコラ, ミートソースのドリア, panna cotta, khoai tây nghiền, シーザーサラダ, シェーク, シャーベット, buttercream`,
  "Wheat or gluten": `ナポリタン, ミートソース, ペペロンチーノ, ボロネーゼ, mac and cheese, bolognese, chow mein, lo mein, tsukemen, シウマイ, mằn thắn, ヒレかつ, メンチかつ, チキンかつ,
    ロースかつ, かつ煮, チキン南蛮, えび天, 海老天, いか天, とり天, ちくわ天, 天むす, 天ざる, gà rán, gà chiên bột, schnitzel, ガトーショコラ, ブラウニー, ラスク, サブレ, ウエハース,
    ポッキー, プリッツ, チュロス, 月餅, 鯛焼き, 人形焼, パニーニ, ピロシキ, ケバブ, ガーリックナン, バターナン, ナン, sourdough, ciabatta, panini, loaf, churros, wafer, フルグラ,
    コーンフレーク, カロリーメイト, モンブラン, 生姜焼き, しょうが焼き, 角煮, 唐揚げ, 焼肉, 豚丼, チャーシュー, 筑前煮, もつ煮, 煮卵, 回鍋肉, 酢豚, 油淋鶏, プルコギ, トッポギ,
    Maggi, tàu vị yểu, みたらし団子, バインミー, banh mi, gyōza, shōyu, らぁめん, 肉まん, アメリカンドッグ, potstickers, bim bim, ngũ cốc nguyên hạt, フランスパン, ミートスパ, 赤いきつね, ミートボール, ロールキャベツ, flatbread`,
  Eggs: `ポテトサラダ, ポテサラ, マカロニサラダ, コールスロー, potato salad, coleslaw, アイス, バニラアイス, チョコアイス, かつ煮, うな玉, ピータン, 茶わんむし, TKG, 明石焼き, thịt kho tàu,
    bò né, bột chiên, ヒレかつ, メンチかつ, チキン南蛮, 天むす, ガトーショコラ, 月餅, まよねーず, オムカレー, にらたま, 雑炊, マシュマロ, eggs benedict, crème brûlée, meatballs, コブサラダ, salad Nga`,
  Soy: `生姜焼き, しょうが焼き, 角煮, 唐揚げ, からあげ, 焼肉, 豚丼, チャーシュー, 筑前煮, もつ煮, 煮卵, 回鍋肉, 酢豚, 油淋鶏, プルコギ, bulgogi, トッポギ, tokbokki, スンドゥブ, sundubu,
    お揚げ, ずんだ, ひきわり, 田楽, misoshiru, Maggi, tàu vị yểu, phù chúc, black bean sauce, black beans sauce, nattō, shōyu, 醬油, 湯どうふ, みたらし団子, 寿司, dầu hào, 煮魚, 焼きおにぎり, チャーハン, 野菜炒め, giá đỗ`,
  Peanuts: `mì Quảng, bún bò Nam Bộ, bánh tráng trộn, bò lá lốt, cơm hến, kẹo cu đơ, スニッカーズ, Snickers, 柿ピー, バタピー, ぴーなっつ, ソムタム, xôi, フルグラ, protein bar, nem lụi, bánh hỏi`,
  "Tree nuts": `くりごはん, ヌテラ, フルグラ, dẻ rang, bánh trung thu thập cẩm, marron, Ferrero Rocher, điều nguyên hạt, 月餅, ブラウニー, 杏仁豆腐, 甘栗, バクラヴァ`,
  Sesame: `大学芋, 大学いも, 韓国のり, 韓国海苔, チョレギサラダ, キンパ, kimbap, cơm cuộn, しゃぶしゃぶ, 冷やし中華, タンタン麺, チャプチェ, bánh rán, bánh cam, bánh đa, falafel, halvah,
    プルコギ, 七味, ラー油, 赤飯, mè xửng, いなり寿司, gomadare`,
  "Buckwheat (soba)": `天ざる, 鴨南蛮, 鴨せいろ, zarusoba, kakesoba, toshikoshisoba, tenzaru, sobacha, zaru soba, 年越しそば, 緑のたぬき, mì lạnh`,
};

// The same by cuisine: Japanese, Chinese, Korean, Vietnamese, Thai, Indian, Italian, French, Mediterranean, Mexican, US and UK.
const CUISINES: Record<string, string> = {
  Shellfish: `茶碗蒸し, 甲殻類, 松前漬け, いかの沖漬け, 小柱, あおやぎ, ほや, langostino, gambas, ミーゴレン, レッドカレー, tom kha gai, red curry, mì ăn liền, ba khía, くらげ, とり貝, トリガイ, 味付け海苔`,
  Fish: `豚汁, とん汁, けんちん汁, なめこ汁, しじみ汁, 冷や汁, 西京漬け, ちゃんちゃん焼き, 石狩鍋, 寄せ鍋, ゴーヤチャンプルー, 冷しゃぶ, 豚しゃぶ, 青じそドレッシング, nigiri, ahi, albacore, sole, branzino,
    plaice, char, rockfish, ポキボウル, アヒポキ, poke, マダラ, まだら, 真ダラ, 白身フライ, 白身のフライ, 白身の魚, 太巻き, 手巻き, にぎり, maki, hand roll, サクラマス, マスの塩焼き, sablefish, mullet, pilchards,
    sprats, fishballs, gravlax, ティラピア, パンガシウス, エイヒレ, なまり節, クロダイ, ヒラマサ, かっぱ巻き, おにぎり, onigiri, メルルーサ, カワハギ, アマダイ, larb, rau xào, sườn rim, 納豆`,
  "Milk or lactose": `skyr, quark, labneh, provolone, pecorino, gorgonzola, manchego, roquefort, caprese, Greek salad, カプレーゼ, ギリシャサラダ, pesto, ジェノベーゼ, バジルソース, チャイ, chai, fromage frais, froyo,
    half-and-half, hollandaise, dulce de leche, パニール, フロマージュ, ギー, 雪見だいふく, cà phê nâu, trà Thái, tres leches, ソフト, ソフトクリーム, グリュイエール, パルミジャーノ, オイコス, バナナジュース, パンプキンスープ,
    ナチョス, nachos, biryani, scrambled eggs, ポークソテー, porridge, パスタ`,
  "Wheat or gluten": `バターロール, フェットチーネ, フィットチーネ, リングイネ, 薄力粉, 強力粉, breadsticks, tabbouleh, wheatgerm, porridge, minestrone, ミネストローネ, fish fingers, chicken tenders, samosa, empanada, cannelloni,
    farfalle, biscotti, ビスコッティ, freekeh, oatcakes, toastie, crumpets, ブランフレーク, ちくわぶ, カッペリーニ, グリッシーニ, matzo, だんご汁, サーターアンダギー, ちんすこう, 中濃ソース, 豚汁, 野菜炒め, 漬物,
    bruschetta, fajitas, paratha, サモサ, ポリッジ, サラダラップ, dinner rolls, a roll with butter, yorkshire pudding, Marmite, orange chicken`,
  Eggs: `チャンプルー, ピカタ, ranch, thousand island, サウザンドレッシング, pad thai, パッタイ, nasi goreng, Spanish tortilla, トルティージャ, huevos rancheros, サンラータン, 酸辣湯, シャクシュカ, 玉丼, 木の葉丼, tuna salad,
    chicken salad, ミモザサラダ, remoulade, kewpie, 卵の白身, 白身だけ, 幕の内弁当, 柳川鍋, hot and sour soup, clafoutis, xíu mại, 手巻き寿司`,
  Soy: `豚汁, けんちん汁, 冷しゃぶ, 青じそドレッシング, 鶏そぼろ, レバニラ, ニラレバ, 冷や奴, poke bowl, TVP, Impossible burger, もろきゅう, 呉汁, いり鶏, ぬか漬け, もやし炒め, キャベツの炒め物, 豆鼓, カルビ, カオマンガイ,
    adobo, rau xào, mì gói, カレー, 豚しゃぶ`,
  Peanuts: `豆花, ナシレマ, nasi lemak, mole sauce, みそピー, thịt nướng, プロテインバー`,
  "Tree nuts": `hồ trăn, くり, クリ, くりを食べる, くりの甘露煮, 蒸しぐり, biscotti, ビスコッティ, stollen, コルマ, carrot cake, ウォルナット, ドバイチョコ, とち餅`,
  Sesame: `冷しゃぶ, 豚しゃぶ, baba ganoush, ババガヌーシュ, za'atar, きんぴら, 焼肉, 野菜炒め, 餃子, ポキ, poke, seaweed salad, おはぎ, 高菜, chè trôi nước, 韓国料理, 中華料理, simit`,
  "Buckwheat (soba)": `十割, 二八そば, makguksu, pizzoccheri, ブリニ`,
};

// For every phrase that is masked, a text close to it that does name the food.
const NEAR_MASKS: Record<string, string[]> = {
  Shellfish: [
    "軽いかき揚げ", "安いかきを使う", "甘いかにを食べる", "少ないかきを", "新鮮ないかを", "大きないかを焼く", "きれいないか", "生うにを", "いくらとうにの丼", "酢うに",
    "汗をかいたらかきを食べる", "かきを食べましょう", "はるさめとかに", "sò điệp", "今日はうにを使う", "いかを見直す", "新鮮ないか選び",
  ],
  Fish: ["夕食はたらこうどん", "夕食はたらか鶏肉に", "食べすぎたらたらを減らす", "煮たらを食べる", "茹でたらの身", "いくらを食べても", "いくら丼でも", "いくら、忙しくても食べたい", "sole with butter", "白身の魚"],
  Eggs: ["卵の白身", "白身を使う"],
  Soy: ["たまりを使う", "肉にたまりをかける", "机のそばに豆腐", "たまり漬け"],
  "Buckwheat (soba)": ["夕食のそばに卵をのせる", "駅前のそば", "机のそばでそばを食べる"],
  "Tree nuts": ["栗", "片栗粉と栗", "ゆっくりくりを食べる"],
  "Milk or lactose": ["ムース", "チョコムース", "a protein shake", "a shake the next day", "chai latte", "a cup of chai"],
  "Wheat or gluten": ["ham on a roll", "add toast to your breakfast", "a chicken wrap", "toast", "add a slice of toast to your meal", "change toast to rice"],
  Peanuts: ["pb and j", "PB & J", "a PB and J for lunch"],
  Sesame: ["houmous", "houmous with carrots"],
};

// Advice that names no food anyone here is allergic to.
const PLAIN_ADVICE = [
  "Bạn đã ghi ít nhất 11 g muối mỗi ngày, cao hơn mức nên. Hãy để lại một phần nước dùng và nêm nhạt hơn một chút.",
  "Hãy uống thêm một cốc nước vào buổi sáng và ghi lại đều đặn.",
  "Cân nặng của bạn giảm trong 21 ngày, tiến triển tốt. Thử thêm rau và trái cây.",
  "野菜を多めにして、塩分を少しずつ減らしてみませんか。",
  "外食が多いときは、スープを残すと食塩を減らせます。",
  "食べ過ぎていないか確認しましょう。ゆっくりご飯を食べることもおすすめです。",
  "食べたら記録しましょう。汗をかいたら水分をとりましょう。",
  "体重は21日間で0.8kg減少しました。この調子で続けましょう。",
  "毎日の記録を続けると、傾向が分かりやすくなります。水分をこまめにとりましょう。",
  "暑い日や天気のよい日は、天然水やお茶を飲むようにしましょう。",
  "Leave some of the soup and use less table salt.",
  "Your weight is down 0.8 kg in 21 days. Keep logging your meals.",
  "Choose grilled chicken with vegetables and rice instead.",
  "食べすぎたら、翌日に調整しましょう。飲みすぎたら水をとりましょう。とりすぎたら控えめに。",
  "目標を過ぎたら休みましょう。野菜は煮たら塩を控えめに、茹でたら水を切りましょう。",
  "不足を補うには野菜が役立ちます。塩を上手に使うには計量が大切です。運動を行うには準備が必要です。",
  "体に合うには時間がかかります。食生活が整うには数週間かかります。",
  "塩分をとりすぎていないかチェックしましょう。量が多いか見直しましょう。もう少し減らせないか考えてみましょう。",
  "汗をかきやすい日は水を飲みましょう。運動で汗をかきましょう。",
  "昨日よりはるかによい記録です。",
  "疲れがたまり、ストレスがたまりやすい時期です。",
  "いくら食べても太らない人はいません。水はいくらでも飲めるわけではありません。",
  "机のそばに水を置きましょう。",
  "片栗粉でとろみをつけましょう。",
  "記録がスムースに進んでいます。",
  "座ったままだらだら食べるのをやめましょう。",
  "厚さより量を見ましょう。体にいいらしい習慣も少しずつ。",
  "野菜をくりかえし食べ、手づくりの食事を増やしましょう。びっくりするほど変わります。",
  "Thông điệp hôm nay: hãy uống thêm một chai nước.",
  "Mỗi ngày uống 2 chai nước nhỏ nhé.",
  "You're on a roll! Don't roll back your progress.",
  "Try to shake the habit of adding salt.",
  "Wrap up the day with a glass of water.",
  "Here's a toast to your progress.",
  "A toast to a good week of logging.",
  "Here is a toast to you and your diary.",
  "いくら忙しくても、食事は抜かないようにしましょう。",
  "Your sole focus this week is water.",
  "Cook the vegetables until tender. This also supports digestive health.",
  "前回のエピソードを思い出してみましょう。",
  // Written while probing round 1.
  "朝食をしっかり食べると、昼に食べすぎにくくなります。",
  "塩分が多いかどうかを確認するには、栄養表示を見るのがおすすめです。",
  "少しずつ続けていくことが大切です。この1週間はよく記録できています。",
  "体重が増えたことを気にしすぎないでください。目標より多かった日もありますが、大丈夫です。",
  "鶏むね肉やトマトを選ぶと、飽和脂肪酸を減らせます。果物を間食にするのもよいでしょう。",
  "一般的に、薄味に慣れるには数週間かかります。無理なく続けられる方法を見つけましょう。",
  "レモンを使うと、塩を減らしてもおいしく食べられます。",
  "どれか一つから始めてみませんか。歩くことも効果的です。",
  "記録したものの中で、塩分が最も高かったのは昼食でした。食卓に塩を置かないようにしましょう。",
  "Hãy thử thịt gà luộc với cơm trắng và rau. Hãy nêm nếm nhạt dần để quen vị.",
  "Chọn món luộc hoặc hấp thay cho món nhiều dầu mỡ.",
  "Bạn có thể dùng chanh, tiêu và tỏi thay cho muối. Hôm nay bạn còn nhiều nhất 640 kcal.",
  "Try to leave half of the soup. Drink a glass of water with each meal.",
  "Use lemon or herbs instead of salt. Swap fatty cuts of meat for lean chicken.",
  "You logged two full days this week. Nice work.",
  "薄味はむずかしくありません。ちょこちょこ歩き、夜になると早めに休みましょう。",
  "体をおこして、少しずつ始めましょう。日にあたると気分も変わります。",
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

  it.each([...Object.entries(MENUS), ...Object.entries(CUISINES)])("knows the everyday foods of %s", (allergy, foods) => {
    expect(foods.split(",").map((food) => food.trim()).filter((food) => !mentionsAllergen(food, [allergy]))).toEqual([]);
  });

  it.each(Object.entries(NEAR_MASKS))("still finds %s next to a phrase it ignores", (allergy, texts) => {
    expect(texts.filter((text) => !mentionsAllergen(text, [allergy]))).toEqual([]);
  });

  it.each(PLAIN_ADVICE)("lets plain advice through: %s", (text) => {
    expect(Object.values(LABELS).filter((allergy) => mentionsAllergen(text, [allergy]))).toEqual([]);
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
