// The foods behind each allergy. A false hit only costs one AI sentence and a miss can hurt someone, so
// prefer adding words over adding masks. Brand names are listed where people use them as the food's name.

/**
 * Entries may be regular expressions.
 * `latin`: Vietnamese and English, separated by commas and matched as whole words, English plurals included.
 * `ja`: separated by spaces and matched anywhere, hiragana and katakana alike.
 * `jaExact`: the same, but only in the script written here. For words that are ordinary speech in the other
 * script (タイ and 食べたい, パイ and いっぱい).
 * `latinMask`, `jaMask`: look-alikes blanked out before searching, in the script written here.
 */
export type Words = { latin: string; ja: string; jaExact?: string; latinMask?: string; jaMask?: string };

const BAKED: Words = {
  latin: `bánh, banh, su kem, bông lan, bim bim, đồ ngọt, tráng miệng, bread, loaf, roll, toast, sandwich, sando, bun, brioche, croissant, muffin, scone,
    waffle, wafer, crepe, crêpe, pancake, hotcake, cake, cupcake, cheesecake, shortcake, gateau, gâteau, sponge, cookie, biscuit, shortbread, pastry,
    pastries, danish, doughnut, donut, churro, brownie, blondie, pie, tart, strudel, [a-z]*bread, crumble, cobbler, mille feuille, mont blanc, eclair, éclair,
    profiterole, dessert, sweets, castella, baumkuchen, madeleine, financier, macaron, macaroon, tiramisu, panettone, stollen, bakery, baked goods,
    dorayaki, taiyaki, imagawayaki, melonpan, anpan, shokupan, karepan, sourdough, ciabatta, focaccia, panini, baguette, bagel, naan, pocky, oreo, kitkat, kit kat`,
  ja: `ぱん 菓子 スイーツ デザート トースト サンドイッチ サンドウィッチ ケーキ クッキー ビスケット ドーナツ ドーナッツ ポンデリング クロワッサン デニッシュ マフィン スコーン
    シュークリーム プチシュー エクレア ワッフル クレープ カステラ どら焼 どらやき たい焼 たいやき 鯛焼 今川焼 大判焼 回転焼 人形焼 マカロン フィナンシェ マドレーヌ カヌレ
    バウムクーヘン バームクーヘン ティラミス ブリオッシュ ガトー ショコラ ブラウニー サブレ ウエハース ウェハース ウエファース ポッキー プリッツ オレオ キットカット チュロス チュリトス
    月餅 パニーニ ピロシキ モンブラン ミルフィーユ シフォン シュトーレン パネットーネ マリトッツォ スフレ バゲット バタール フォカッチャ チャパタ ベーグル バンズ
    どっぐ ハットグ クロックムッシュ バインミー フロランタン クルトン`,
  jaExact: `サンド (?<!ス)パイ(?!ナ|ン|プ|オ|ロ) タルト ラスク (?:^|[^ァ-ヺー]|バター|チーズ|ガーリック|プレーン|ハニー|キーマ)ナン(?![ァ-ヺー])`,
  jaMask: "フライパン パンプキン ジャパン パンフ パンツ パンダ パンデ パントテン シャンパン いっぱん ぜんぱん",
};

const FRIED: Words = {
  latin: `chiên, rán, tẩm bột, chả giò, nem rán, fried, fritter, tempura, tenpura, kakiage, tenmusu, ebiten, toriten, [a-z]*katsu, katsudon, tendon, korokke,
    croquette, karaage, furai, menchi, nanban, nugget, breaded, battered, batter, breadcrumb, panko, schnitzel, onion ring, corn dog, fish and chips,
    okonomiyaki, takoyaki, monjayaki, spring roll, egg roll`,
  ja: `揚 からあげ たつたあげ あげもの あげだし 天ぷら てんぷら 天麩羅 天婦羅 天かす フライ とんかつ かつ(?=丼|煮|カレー|さんど|定食|とじ|重|めし|ぱん|ばーがー) メンチ 南蛮
    コロッケ 竜田 フリッター ナゲット ザンギ シュニッツェル オニオンリング お好み焼 おこのみやき たこ焼 たこやき 明石焼 もんじゃ 春巻 はるまき 衣(?!類|服|食住)`,
  // The last two: hiragana かつ after what is fried (ヒレかつ, 串かつ), and 天 after what is fried (とり天) but not in 天気 or 雨天.
  jaExact: `カツ(?!オ) (?:[ァ-ヺー]|ひれ|ろーす|串|くし|牛|海老|えび|ささみ|厚切り|鶏|豚|薄|一口|ひとくち|味噌|みそ|たれ)かつ(?![、お])
    (?<![雨晴楽仰先後寒炎曇満頂露昇])天(?![気然候才使国皇井地空体日板下文性敵職災満神王橋津])`,
  jaMask: "ところ天",
};

// Often thickened with a flour and milk roux, or made with cream or cheese.
const CREAMY: Words = {
  latin: `cà ri, súp kem, curry, curries, kare, stew, roux, sốt trắng, white sauce, cream sauce, bechamel, béchamel, gratin, doria, pizza, lasagna, lasagne,
    quiche, carbonara, alfredo, bolognese, mac, burger, hamburger, cheeseburger, chowder, bisque, potage, corn soup, stroganoff, hayashi rice,
    quesadilla, enchilada, moussaka`,
  ja: `カレー シチュー グラタン ドリア ホワイトソース ベシャメル ピザ ピッツァ ラザニア キッシュ カルボナーラ アルフレッド オムライス ミートボール ロールキャベツ ミートスパ ナポリタン ミートソース ボロネーゼ ボロネーズ ハンバーグ バーガー
    チャウダー ビスク ポタージュ コーンスープ ハヤシ デミグラス ドミグラス ストロガノフ ケサディーヤ エンチラーダ ムサカ`,
};

// すし inside the polite endings ですし and ますし, only where the clause ends: 外食ですしを食べる is sushi.
const POLITE_ENDING = "[でま]すし(?=[、。]|$)";
const SUSHI_JA = "すし (?<![はくま])ずし 寿司 鮨 鮓 刺身 刺し身 さしみ お造り";

// Usually made or eaten with soy sauce, which contains wheat, and most often with bonito dashi too.
const JAPANESE_DISHES: Words = {
  latin: `tsuyu, mentsuyu, ponzu, teriyaki, sukiyaki, shabu shabu, gyudon, oyakodon, katsudon, tendon, butadon, unadon, tekkadon, kaisendon, donburi, nikujaga, kinpira,
    kakuni, chashu, chasu, char siu, shogayaki, yakiniku, oden, nabe, hot pot, hotpot, [a-z]*udon, [a-z]*soba[a-z]*, tenzaru, somen, soumen, [a-z]*ramen, tsukemen,
    tantanmen, hiyashi chuka, chawanmushi, tamagoyaki, dashimaki, okonomiyaki, takoyaki, yakitori, karaage, nanban, takikomi, zosui, ochazuke, misoshiru, tonjiru,
    miso, sushi, sashimi, bento`,
  ja: `${SUSHI_JA} つゆ ポン酢 ぽんず 照り焼 照焼 てりやき 蒲焼 かば焼 かばやき すき焼 すきやき しゃぶしゃぶ 丼 どんぶり うな重 肉じゃが きんぴら 佃煮 つくだ煮 おでん 田楽
    煮(?!る|て|た(?!ま)|ま|沸|れ|え|ら|出) うどん そば そうめん 素麺 麺 らーめん らあめん 天ざる せいろ 茶碗蒸 茶わん蒸 茶碗むし 茶わんむし だし巻 だしまき お好み焼 たこ焼 明石焼
    おひたし お浸し 和え 吸い物 すまし汁 雑煮 雑炊 おじや 茶漬 お鍋 寄せ鍋 もつ鍋 ちり鍋 キムチ鍋 鍋料理 鍋焼 ちゃんこ 水炊き 焼き鳥 焼鳥 やきとり つくね 焼肉 焼き肉 やきにく
    生姜焼 しょうが焼 しょうがやき チャーシュー 叉焼 焼豚 焼き豚 唐揚 から揚 からあげ 竜田 ザンギ 揚げ出し あげだし 南蛮 炊き込み かやくご飯 赤いきつね 緑のたぬき 五目 釜めし 釜飯 みたらし 和風
    味噌 みそ`,
  jaMask: POLITE_ENDING,
};

// Chinese and Korean dishes and sauces built on soy sauce, bean paste and sesame oil.
const EAST_ASIAN_DISHES: Words = {
  latin: `bulgogi, bibimbap, japchae, namul, choregi, kimbap, gimbap, cơm cuộn, tokbokki, tteokbokki, topokki, sundubu, soondubu, jjigae, yangnyeom, ssamjang,
    gochujang, doenjang, pajeon, mapo, mabo, kung pao, sweet and sour pork, chop suey, stir fry, stir fried, chow mein, lo mein, hoisin, dan dan`,
  ja: `プルコギ ビビン ビビムパ チャプチェ ナムル チョレギ キンパ キムパ トッポギ トッポキ スンドゥブ ヤンニョム サムジャン コチュジャン テンジャン チヂミ ユッケ クッパ 回鍋肉 ホイコーロー
    酢豚 油淋鶏 ユーリンチー 青椒肉絲 チンジャオロース 麻婆 マーボー 八宝菜 エビチリ 棒棒鶏 バンバンジー よだれ鶏 ルーロー 魯肉飯 冷やし中華 中華ドレ 中華サラダ
    担々 担担 坦々 坦坦 タンタン 油そば まぜそば 春雨サラダ`,
  jaExact: "チゲ",
};

const SEAFOOD: Words = {
  latin: `hải sản, đồ biển, thủy sản, thuỷ sản, mắm, lẩu, gỏi, nộm, nem, chả, bún, hủ tiếu, mì quảng, cao lầu, bánh xèo, bánh cuốn, bánh bèo, bánh khọt, bánh bột lọc, bánh canh,
    bánh tráng trộn, bánh tráng cuốn, seafood, sushi, sashimi, chirashi, kaisen, kaisendon, surimi, poke, ceviche, bouillabaisse, kimchi, kim chi, tom yum, som tam,
    papaya salad, green curry, thai curry, pad thai, nasi goreng, laksa, sambal, tempura, tenpura, kakiage, takoyaki, okonomiyaki, cioppino, paella, gumbo, goi cuon,
    cha gio, banh xeo, bun cha, bun bo hue`,
  ja: `${SUSHI_JA} 海鮮 魚介 シーフード 海産 海の幸 おせち キムチ トムヤム パッタイ ソムタム ヤムウンセン グリーンカレー ナシゴレン ガパオ ラクサ 天ぷら てんぷら お好み焼 たこ焼 明石焼 もんじゃ
    ブイヤベース パエリア パエリヤ アクアパッツァ ペスカトーレ セビーチェ カルパッチョ ちゃんぽん 皿うどん 五目 中華丼 チヂミ 生春巻 バインセオ 塩辛(?![いくさけかみす]) しおから(?![いくさす])`,
  jaMask: POLITE_ENDING,
};

// Ham and sausages sold in Japan often contain egg white, milk protein and soy protein.
const PROCESSED_MEAT: Words = {
  latin: "ham, sausage, bacon, giăm bông, dăm bông, xúc xích, lạp xưởng, thịt xông khói, thịt nguội",
  ja: "ソーセージ ウインナー ウィンナー ベーコン",
  jaExact: "ハム",
};

const NUTS: Words = {
  latin: "hạt, nut, trail mix, granola, muesli, praline, nougat, protein bar, energy bar, snack bar",
  ja: "ナッツ 木の実 グラノーラ フルグラ ミューズリー プラリネ ヌガー トレイルミックス",
  latinMask: "hạt (?:tiêu|nêm|muối|gạo|cơm|sen|chia|lựu|giống|đường), (?:cốc|gạo|lứt|mì|mạch|cám) nguyên hạt",
  jaMask: "ココナッツ ドーナッツ",
};

/** Allergy key from `allergyLabelToKey` -> the words that name it. */
export const ALLERGY_WORDS: Record<string, Words[]> = {
  wheat_gluten: [
    BAKED,
    FRIED,
    CREAMY,
    JAPANESE_DISHES,
    EAST_ASIAN_DISHES,
    {
      latin: `mì, mỳ, nui, quẩy, hoành thánh, vằn thắn, mằn thắn, sủi cảo, há cảo, xíu mại, xá xíu, lúa mạch, đại mạch, yến mạch, mạch nha, ngũ cốc, bia, cao lầu, bò né,
        nước tương, xì dầu, tàu vị yểu, dầu hào, maggi, wheat, wholewheat, gluten, flour, noodle, mein, hiyamugi, pasta, spaghetti, macaroni, penne, linguine, fettuccine,
        tagliatelle, rigatoni, fusilli, tortellini, orzo, ravioli, gnocchi, arrabbiata, couscous, bulgur, semolina, durum, spelt, farro, kamut, barley, rye, malt, beer, lager,
        ale, stout, oat, oatmeal, granola, muesli, cereal, cornflake, corn flake, bran, graham, whole grain, wholegrain, calorie mate, pita, chapati, roti, phyllo, filo,
        tortilla, wrap, burrito, taco, calzone, kebab, gyro, shawarma, falafel, cracker, pretzel, crouton, hot dog, hotdog, gyoza, potsticker, pot sticker, pierogi, dumpling,
        wonton, shumai, siu mai, dim sum, manju, nikuman, senbei, gravy, seitan, soy, shoyu, tamari, oyster sauce, black bean sauce, champon, snickers`,
      ja: `麦 こむぎ グルテン デュラム セモリナ タンメン ソーメン カップメン つけメン メン類 チャーメン ヌードル どん兵衛 パスタ スパゲ マカロニ ペンネ ニョッキ ラビオリ クスクス ペペロンチーノ
        アラビアータ ボンゴレ ひやむぎ ほうとう すいとん ちゃんぽん 餃 ぎょうざ ぎょーざ シュウマイ シューマイ シウマイ 焼売 ワンタン 雲呑 小籠包 点心 飲茶 (?:肉|豚|あん|ピザ|カレー|中華|角煮|栗|酒)まん
        まんじゅう 饅頭 チャパティ トルティーヤ ブリトー ケバブ ファラフェル クラッカー プレッツェル せんべい 煎餅 おかき あられ 柿の種 柿ピー かりんとう おやき スナック カロリーメイト
        オートミール オーツ シリアル グラノーラ フルグラ ミューズリー コーンフレーク 全粒 穀物 雑穀 ビール 発泡酒 醤油 醬油 正油 しょうゆ しょう油 しょーゆ オイスターソース スニッカーズ`,
      jaExact: "めん(?!ど|たい|ぼう) タコス ピタ(?![ァ-ヺー]) 麩 麸 ルウ",
      latinMask: "mì chính",
    },
  ],
  shellfish: [
    SEAFOOD,
    {
      latin: `tôm, tép, cua, ghẹ, mực, bạch tuộc, nghêu, nghiêu, ngao, sò, hàu, dầu hào, con hào, cháo hào, hào (?:sữa|nướng|hấp|tươi|sống), ruốc, rạm, cà ra, ốc, hến, vẹm, chem chép, trai sông, cháo trai, bào ngư, điệp, tu hài, bề bề, hải sâm,
        cầu gai, nhum, há cảo, xíu mại, dương châu, shellfish, shrimp, prawn, crab, crabmeat, crabstick, lobster, crayfish, crawfish, langoustine, scampi, krill, crustacean,
        mollusk, mollusc, oyster, clam, mussel, moules, scallop, squid, octopus, calamari, cuttlefish, abalone, cockle, conch, whelk, periwinkle, snail, escargot, vongole,
        sea urchin, uni, sea cucumber, xo sauce, chowder, bisque, jambalaya, belacan, spring roll, summer roll, shumai, siu mai, har gow, dim sum, ebi[a-z]*, [a-z]*ebi, tenmusu,
        tendon, tenzaru, kani[a-z]*, ika[a-z]*, tako[a-z]*, hotate, asari, geso, shiokara, namagaki, kaki fry, kaki furai`,
      ja: `えび 海老 蝦 シュリンプ プラウン ブラックタイガー バナメイ かに 蟹 がに ズワイ タラバ クラブケーキ ロブスター オマール しゃこ オキアミ いか 烏賊 げそ するめ あたりめ カラマリ たこ 蛸
        あさり 浅蜊 しじみ 蜆 はまぐり 蛤 ほたて 帆立 あわび 鮑 とこぶし さざえ 栄螺 かき 牡蠣 蛎 オイスター ムール 貝 ほっき 雲丹 なまこ エスカルゴ ボンゴレ チャウダー ビスク アヒージョ かき揚
        天丼 天ざる 天重 天むす 天せいろ 天とじ 天盛 八宝菜 エビチリ 青椒肉絲 春巻 はるまき シュウマイ シューマイ シウマイ 焼売 点心 飲茶 カップヌードル カップ麺 ケジャン 土手鍋 酒蒸 ホンビノス あんかけ xo醤`,
      // Voiced in compounds (生がき, 酢だこ), and うに where it is not the end of ように or そうに.
      jaExact: `ガキ (?:生|なま|岩|いわ|真|焼き?|やき|蒸し?|むし|酢|殻付き)がき ダコ (?:ゆで|茹で|酢|す|真|水|みず|生|なま|蒸し|むし|いい|飯|煮|干し|手長)だこ
        ウニ (?<![よほそふこどろゆゅょ]|んと)うに ホヤ ほや(?=[をのはと]|刺|酢)`,
      latinMask: "(?:chừng|đúng|chuẩn|mẫu) mực, mực nước(?! dừa| mắm| chấm| tương| sốt)",
      jaMask: `いかが(?=で[すしご]|だろう|お[過考]|なさ|なもの|いたし|[?!.。、」)]|$) いかに(?=して(?!み)|[?!.。、」)]|$) いかなる いかもしれ いから(?!ー|揚|あげ)
        いかどうか いか確認 いかな[いくけ] [多高低良濃薄早遅近長短軽重強弱安辛甘悪深浅]いか 少ないか ていか(?=[なれせくけ]) すいか スイカ ジャマイカ
        ほかに 確かに たしかに わずかに 僅かに 静かに しずかに 豊かに ゆたかに 細かに かすかに 密かに ひそかに ほのかに さすがに おなかに のなかに
        (?:何|なに|どこ|誰|だれ|どちら|どれ|いずれ|いつ|いくつ)かに
        (?:健|穏|緩|爽|鮮|速|和|軽|細|華|賑|冷|すこ|おだ|ゆる|さわ|あざ|すみ|なご|かろ|こま|はな|にぎ|まろ|しな|ささ|ひや|冷や)やかに
        (?:明|柔|軟|滑|清|朗|安|平|高|あき|やわ|なめ|きよ|ほが)らかに
        たことが [べっ]たこと [いきけれえせめげしにびち見出来得]たこと(?=[はをがで]|も(?!や)) タコス タコライス
        かき(?=混|まぜ|氷|ごおり|消|込|回|立|玉|たま) オーガニック メカニ エビデンス エビアン 貝割`,
    },
  ],
  fish: [
    SEAFOOD,
    JAPANESE_DISHES,
    {
      latin: `cá, lươn, chạch, ba sa, basa, nước chấm, nước lèo, canh chua, kho, giò, cơm tấm, bò lá lốt, phở, pho, trứng cá, dashi, fish, fishcake, whitefish, salmon, tuna, cod, codfish, hake, mackerel,
        sardine, anchovy, anchovies, trout, herring, halibut, haddock, tilapia, catfish, swordfish, monkfish, bass, seabass, bream, snapper, eel, unagi, unaju, anago, sockeye, crab stick, crabstick, imitation crab, engawa, pollock, flounder,
        dover sole, turbot, carp, perch, saury, sanma, yellowtail, hamachi, buri, amberjack, bonito, katsuobushi, katsuo, skipjack, grouper, mahi, barramundi, pangasius, whitebait,
        shirasu, smelt, shishamo, kipper, lox, roe, caviar, tobiko, ikura, mentaiko, tarako, saba, iwashi, maguro, negitoro, toro, kamaboko, chikuwa, narutomaki, hanpen, worcestershire,
        caesar, nicoise, niçoise, puttanesca, bagna cauda, taramasalata, nam pla, nuoc mam, furikake`,
      ja: `魚 さかな ざかな さけ (?:紅|べに|塩|しお|焼き?|やき|生|銀|秋)ざけ 鮭 しゃけ サーモン トラウト ます寿司 ますずし 鱒 にじます さば 鯖 まぐろ 鮪 びんちょう(?!炭) びんなが シーチキン ねぎとろ [中大赤]とろ 炙りとろ
        とろサーモン 鉄火 ツナマヨ ツナ缶 かつお がつお 鰹 おかか 削り節 削りぶし けずりぶし かつぶし 節粉 いわし 鰯 あじ 鯵 さんま 秋刀魚 ぶり 鰤 はまち かんぱち さわら 鰆 鱈 たらこ
        たら(?!す|し) (?:銀|ぎん|真|塩|干し|ひ|すけとう|すけそう|生|子持ち|蒸し)だら 明太 めんたい いくら すじこ 筋子 とびこ 数の子 かずのこ 白子 からすみ キャビア 鯛 まだい (?:真|桜|金目|きんめ|甘)だい
        たい(?=の塩|の刺|の煮|の昆布|のあら|のムニ|のカル|のポワレ|のソテー|の西京|めし|飯|茶漬|しゃぶ|かま) ひらめ びらめ 鮃 かれい がれい 鰈 えんがわ のどぐろ わかさぎ きびなご うなぎ 鰻 うな(?=玉|たま|丼|重|肝)
        ひつまぶし あなご 穴子 鱧 にしん 鰊 ほっけ ししゃも しらす じゃこ ちりめん 煮干 にぼし いりこ いかなご あゆ 鮎 鯉 鱚 きす天 すずき 鱸 かじき めばる ふぐ 河豚 あんこう 鮟鱇 あん肝
        たちうお 太刀魚 とびうお [赤銀]むつ あごだし 小肌 ばってら しめさば フカヒレ めざし 目刺 どじょう ひもの 干物 一夜干 なめろう アンチョビ サーディン フィッシュ のり弁 海苔弁 幕の内 切り干し 切干 もずく はたはた 石狩鍋 ちゃんちゃん焼 冷奴 かまぼこ 蒲鉾 ちくわ 竹輪 はんぺん さつまあげ
        さつま揚 磯辺揚 つみれ すり身 鳴門巻 なると巻 かにかま ナンプラー ニョクマム ヌクマム しょっつる 西京 粕漬 ムニエル 南蛮 あら汁 だし 出汁 豚汁 とん汁 ウスター シーザー バーニャカウダ
        ニース風 ふりかけ チャンジャ フーティウ ブンチャー`,
      jaExact: `(?<![ァ-ヺー])タイ(?![ァ-ヺー]) (?<![ァ-ヺー])トロ(?![ァ-ヺーみり火け]) ツナ タラ ハモ サメ 鮫 キス(?=[のをやと]|天) ナルト イサキ イワナ ヤマメ カマス コハダ メバチ キハダ
        (?<![ァ-ヺー])フォー(?![ァ-ヺー])
        (?:^|[、。・「(はやとも])たい(?=[をや・、])`,
      latinMask: "cá (?:nhân|tính|thể|biệt|cược|độ)",
      // Conditional endings (食べたら, 減らしたら) unless what follows only fits the fish: 生たらを, 焼いたらの.
      jaMask: `(?:[っべしれけえいげぜてせねめびちじり見出寝来似得着経]|でき|起き|てき|飽き|いき|生き|おき|ゆで|なで)たら(?![をがやのは]|と(?!思|い|良|よ|考)|こ|ちり|鍋|フライ|ムニエル|汁)
        もたら[すさしせそ] あたらし はたら[かきくけ] はたらこう たらふく
        さけて(?!ん|り) さける さけ(?=ま[しす]|な[いけく]|た[いほ]|れば|よう|られ) (?<=^|[。、」)?!])ただし だして をめざし(?=ま|て|た|、)
        いくらか(?=[のはで、。]|減|少|抑|控|多|楽|増|下|上|良|高|低|軽|改|違|落)
        (?:久し|ひさし|日|週間|月|年)ぶり ブリトー ブリッ ブリオ ブリュレ アジア あじわ[いうえっ]`,
    },
  ],
  peanuts: [
    NUTS,
    {
      latin: `đậu phộng, đậu phụng, đậu phọng, đậu rang, muối đậu, lạc, muối vừng, muối mè, mè xửng, cu đơ, kẹo dồi, nộm, gỏi, nem nướng, satay, sate, sa tế, cung bảo, bò bía, bò lá lốt, cơm hến, xôi, chè,
        bún thịt nướng, bún trộn, bún bò nam bộ, miến trộn, phở trộn, mì quảng, bánh tráng, bánh bèo, bánh đúc, bánh hỏi, bánh ít, nem lụi, peanut, groundnut, pb&j, snickers, reese, m&m, pad thai, som tam, papaya salad,
        kung pao, gado gado, massaman, dan dan, tantanmen, goi cuon, summer roll`,
      ja: `落花生 ピーナ 南京豆 豆菓子 ジーマーミ 柿の種 柿ピー かきピー バターピー バタピー スニッカーズ パッタイ ソムタム ヤムウンセン 担々 担担 坦々 坦坦 タンタン 棒棒鶏 バンバンジー 宮保 ガドガド マッサマン 生春巻`,
      jaExact: "サテ",
      latinMask: "(?:liên|thất|mạch|an|hoan|khoái|cực|câu) lạc, lạc (?:quan|hậu|đề|lõng|đường|đà|loài|lối|hướng)",
    },
  ],
  tree_nuts: [
    NUTS,
    {
      latin: `điều rang, hạnh nhân, óc chó, dẻ, hồ đào, mắc ca, macca, quả hạch, thập cẩm, bánh trung thu, almond, walnut, cashew, pecan, hazelnut, filbert, pistachio, macadamia, chestnut, marron,
        mont blanc, brazil, marzipan, pesto, baklava, amaretto, frangipane, gianduja, macaron, financier, brownie, nutella, ferrero, rocher, dukkah, romesco, korma, waldorf, mooncake, annin`,
      ja: `アーモンド くるみ 胡桃 カシュー ピスタチオ マカダミア マカデミア ヘーゼル ペカン ピーカン 栗 甘ぐり 焼きぐり (?<!っ)くり(?=ごはん|ご飯|きんとん|おこわ|ようかん) マロン モンブラン 松の実 ぎんなん 銀杏
        マジパン ジェノベーゼ ジャンドゥ マカロン フィナンシェ フロランタン ブラウニー ヌテラ フェレロ ロシェ バクラヴァ バクラバ 月餅 杏仁 ゆべし`,
      latinMask: "da dẻ",
      jaMask: "ピーナッツ",
    },
  ],
  milk_lactose: [
    BAKED,
    CREAMY,
    PROCESSED_MEAT,
    {
      latin: `sữa, phô mai, pho mai, phô mát, pho mát, bơ, kem, da ua, ya ua, sô cô la, socola, sôcôla, ca cao, bạc xỉu, bạc sỉu, nâu đá, cà phê muối, cà phê trứng, trân châu, sinh tố, khoai tây nghiền,
        flan, caramen, bột đạm, milk, milkshake, cheese, cheesy, yogurt, yoghurt, yaourt, butter, buttercream, buttered, buttery, buttermilk, butterscotch, margarine, cream, creamy, creamer, crème, creme,
        dairy, whey, casein, caseinate, lactose, ghee, custard, latte, cappuccino, frappuccino, flat white, cortado, affogato, mocha, macchiato, au lait, bubble tea, boba, kefir, curd, paneer,
        lassi, raita, tikka masala, korma, tandoori, gelato, parfait, sundae, soft serve, panna cotta, brulee, brûlée, ganache, frosting, mozzarella, burrata, parmesan, cheddar, feta, ricotta,
        mascarpone, brie, camembert, gouda, gruyere, gruyère, emmental, halloumi, queso, tzatziki, caesar, ranch, pudding, smoothie, shake, whipped, protein powder, protein bar, chocolate, cocoa,
        fondue, risotto, toffee, caramel, mashed potato, annin, yakult, calpis, calpico, probi, vinamilk, milo, ovaltine, haagen dazs, häagen dazs, snickers`,
      ja: `乳 ぎゅうにゅう ミルク チーズ バター マーガリン ヨーグルト ホエイ ホエー カゼイン ラクトース プロテイン クリーム ホイップ あいす(?!こーひー|てぃー|らんど|み|る|べ) ジェラート パナコッタ パンナコッタ ブリュレ
        カプチーノ フラペチーノ マキアート フラットホワイト チョコレート カスタード ババロア ムース パフェ シェイク シェーク シャーベット スムージー ラッシー リゾット フォンデュ マッシュポテト マッシュドポテト 杏仁 タピオカ
        モッツァレラ パルメザン カマンベール リコッタ マスカルポーネ チェダー ゴーダ ゴルゴンゾーラ カッテージ ブッラータ ケフィア キャラメル シーザー タンドリー
        ヤクルト カルピス ピルクル ハーゲンダッツ スニッカーズ ヌテラ`,
      jaExact: `ラテ(?!ン|ア) モカ ココア チョコ ミロ フェタ (?:いちご|苺|イチゴ|バナナ|カフェ|コーヒー|珈琲|フルーツ|抹茶|ほうじ茶|紅茶|メロン|黒糖|キャラメル)・?オ・?ー?レ
        (?<!ス)プリン(?!体|ト|グ) ぷりん`,
      latinMask: `sữa (?:đậu nành|đậu|gạo|hạt|yến mạch|hạnh nhân|dừa|tắm), (?:quả|trái) bơ, bơ (?:đậu phộng|đậu phụng|lạc|hạt|ca cao),
        (?:soy|soya|oat|almond|coconut|rice|nut|cashew|plant) milk, coconut cream, (?:peanut|almond|nut|cashew|cocoa|shea) butter, cream of tartar, bean curd`,
      jaMask: `豆乳 乳化 乳酸(?!菌) 授乳 母乳 乳がん 乳幼児 乳児 離乳 ココナッツミルク アーモンドミルク オーツミルク ライスミルク
        ピーナッツバター ピーナツバター アーモンドバター ココアバター カカオバター`,
    },
  ],
  eggs: [
    BAKED,
    FRIED,
    PROCESSED_MEAT,
    {
      latin: `trứng, hột vịt, hột gà, vịt lộn, ốp la, ốp lết, lòng đỏ, lòng trắng, flan, caramen, mì tươi, mì quảng, cơm rang, cơm tấm, thịt kho, bò né, bún riêu, bún thang, kem, hoành thánh, xà lách trộn, salad nga,
        egg, eggnog, omelet, omelette, omurice, frittata, shakshuka, benedict, mayonnaise, mayo, aioli, tartar, tartare, caesar, cobb salad, nicoise, niçoise, potato salad, macaroni salad, coleslaw, slaw,
        hollandaise, meringue, marshmallow, custard, pudding, quiche, souffle, soufflé, brulee, brûlée, carbonara, ice cream, gelato, sundae, albumin, tkg, tamago, tamagoyaki, dashimaki, oyakodon,
        chawanmushi, sukiyaki, oden, zosui, hiyashi chuka, ramen, bibimbap, loco moco, gapao, hamburger, burger, meatloaf, meatball, scotch egg`,
      ja: `卵 玉子 たまご エッグ マヨネーズ タルタル アイオリ オランデーズ 親子丼 他人丼 三色丼 そぼろ丼 オムレツ オムライス オムそば 目玉焼 茶碗蒸 茶わん蒸 茶碗むし 茶わんむし だし巻 だしまき 伊達巻 錦糸 天津
        [かカ]に玉 かき玉 かきたま [ニに]ラ玉 にらたま 玉とじ たまとじ うな玉 うなたま ふわたま 温玉 煮玉 味玉 半熟 月見 うずら ピータン すき焼 すきやき おでん 雑炊 おじや チャーハン 炒飯 カスタード メレンゲ マシュマロ
        ブリュレ あいす(?!こーひー|てぃー|らんど|み|る|べ) ソフトクリーム ジェラート カルボナーラ シーザー ニース風 キッシュ ハンバーグ バーガー ミートボール 肉団子 つくね はんぺん かまぼこ ちくわ 白身(?!魚) 黄身
        らーめん つけ麺 冷麺 冷やし中華 ビビン ロコモコ ガパオ ナシゴレン チヂミ 太巻 恵方巻 ちらし寿司 ちらしずし おせち ポテトサラダ ポテサラ マカロニサラダ マカサラ コールスロー コブサラダ`,
      jaExact: "マヨ オム(?!ツ|ロ|ニ) (?<!ス)プリン(?!体|ト|グ) ぷりん",
    },
  ],
  soy: [
    JAPANESE_DISHES,
    EAST_ASIAN_DISHES,
    PROCESSED_MEAT,
    {
      latin: `đậu, đỗ tương, đỗ nành, tương, tàu hũ, tàu hủ, tào phớ, phù trúc, phù chúc, xì dầu, tàu vị yểu, maggi, dầu hào, xá xíu, thịt kho, chao, chay, giá đỗ, bột đạm, soy, soya, soybean, soymilk, tofu, bean, legume,
        edamame, zunda, natto, tempeh, tamari, shoyu, okara, yuba, kinako, inari, inarizushi, aburaage, atsuage, agedashi, hiyayakko, dengaku, oyster sauce, kecap, lecithin, plant based, vegan,
        veggie burger, meat substitute, protein powder, protein bar`,
      ja: `大豆 だいず 豆 (?:えだ|くろ|黒|枝|煮|いり)まめ [とど]うふ 醤油 醬油 正油 しょうゆ しょう油 しょーゆ なっとう ひきわり きなこ きな粉 黄粉 おから(?!だ) ずんだ 油揚 油あげ あぶらあげ お揚げ おあげ 厚揚 厚あげ
        生揚 がんもどき がんも 湯葉 ゆば 冷奴 冷やっこ ひややっこ いなり ソイラテ ソイジョイ テンペ 甜麺醤 レシチン プロテイン せんべい 煎餅 おかき 柿の種 オイスターソース 焼きおにぎり チャーハン 炒飯 中華炒め 野菜炒め ステーキソース`,
      jaExact: "ソイ (?<![かあ])たまり(?!ま)",
      latinMask: `đậu (?:bắp|phộng|phụng|phọng|xanh|đỏ|đen|trắng|que|ve|cô ve|cove|hà lan|lăng|gà|đũa|ván|ngự|rồng|khấu),
        (?<!nước |đậu |đỗ )tương (?:đương|đối|lai|tự|ứng|tác|quan|phản|trợ|xứng|hợp|thích|đồng),
        (?:coffee|green|kidney|black|red|white|pinto|adzuki|azuki|mung|string|broad|fava|cocoa|vanilla) bean(?!s? sauce|s? paste)`,
      jaMask: "小豆 コーヒー豆 豆苗 豆知識",
    },
  ],
  sesame: [
    EAST_ASIAN_DISHES,
    {
      latin: `mè, vừng, loại hạt, bánh rán, bánh cam, bánh đa, bánh tráng, bánh tiêu, sesame, tahini, hummus, halva, halvah, falafel, dukkah, goma[a-z]*, furikake, shichimi, shabu shabu,
        hiyashi chuka, tantanmen, bagel, hamburger, burger`,
      ja: `ごま 胡麻 芝麻 セサミ タヒニ タヒーニ フムス ハルヴァ ファラフェル 大学芋 大学いも 韓国のり 韓国海苔 しゃぶしゃぶ 七味 いなり ラー油 赤飯 ふりかけ 冷麺 バーガー バンズ ベーグル`,
      // The ご of たまご and the ま of また after it read as ごま.
      jaMask: "(?:たま|りん|いち|だん)ご ごまか[さしすせそ]",
    },
  ],
  buckwheat: [
    {
      latin: "kiều mạch, tam giác mạch, mạch ba góc, mì lạnh, [a-z]*soba[a-z]*, tenzaru, kamonanban, kamo nanban, buckwheat, kasha, blini, galette, naengmyeon",
      ja: "そば 蕎 韃靼 ガレット 冷麺 天ざる 天せいろ せいろ 鴨南蛮 更科 緑のたぬき",
      latinMask: "yaki soba",
      jaMask: "焼きそば 焼そば やきそば 焼きソバ 焼ソバ やきソバ ヤキソバ 中華そば",
    },
  ],
};
