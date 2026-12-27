// Finds foods a person is allergic to in advice text. A false hit only costs one AI sentence and a miss
// can hurt someone, so prefer adding words over adding masks.
import { allergyLabelToKey } from "../rag-ingest/rag-taxonomy";

/**
 * `latin`: Vietnamese and English, separated by commas and matched as whole words, English plurals included.
 * `ja`: separated by spaces and matched anywhere; a word in hiragana alone also matches in katakana.
 * `latinMask`, `jaMask`: look-alikes blanked out before searching. Entries may be regular expressions.
 */
type Words = { latin: string; ja: string; latinMask?: string; jaMask?: string };

const BAKED: Words = {
  latin: `bánh, bread, toast, sandwich, bun, brioche, croissant, muffin, scone, waffle, crepe, crêpe, pancake, hotcake, cake,
    cupcake, cheesecake, shortcake, cookie, biscuit, pastry, pastries, danish, doughnut, donut, brownie, pie, tart, eclair, éclair,
    profiterole, dessert, sweets, đồ ngọt, tráng miệng, castella, macaron, macaroon, tiramisu, bakery, baked goods, dorayaki, taiyaki`,
  ja: `ぱん 菓子 スイーツ デザート トースト サンド ケーキ クッキー ビスケット ドーナツ ドーナッツ (?<!ス)パイ(?!ナ|ン|プ|オ|ロ) タルト クロワッサン マフィン
    スコーン シュークリーム エクレア ワッフル クレープ カステラ どら焼 どらやき たい焼 たいやき 今川焼 大判焼 マカロン フィナンシェ マドレーヌ
    バウムクーヘン ティラミス ブリオッシュ`,
  jaMask: "フライパン パンプキン ジャパン パンフ パンツ パンダ パンデ パントテン いっぱん",
};

const FRIED: Words = {
  latin: `tempura, tẩm bột, chiên xù, chiên giòn, tonkatsu, katsu, katsudon, tendon, korokke, croquette, karaage, nugget, breaded, battered,
    batter, breadcrumb, panko, fried chicken, fried fish, fried food, fritter, okonomiyaki, takoyaki, monjayaki, chả giò, nem rán, spring roll, egg roll`,
  ja: `揚げ物 揚げもの 天ぷら てんぷら 天麩羅 天丼 天かす 揚げ玉 かき揚 フライ カツ(?!オ) とんかつ 串かつ かつ丼 かつカレー かつサンド コロッケ
    唐揚 から揚 からあげ 竜田 フリッター ナゲット お好み焼 おこのみやき たこ焼 たこやき もんじゃ 春巻 はるまき 衣(?!類|服|食住)`,
};

// Often thickened with a flour and milk roux, or baked with cheese.
const CREAMY: Words = {
  latin: `cà ri, curry, curries, stew, roux, sốt trắng, white sauce, cream sauce, bechamel, béchamel, gratin, doria, pizza, lasagna, lasagne, quiche,
    carbonara, alfredo, burger, hamburger, cheeseburger, chowder, bisque`,
  ja: `カレー シチュー グラタン ドリア ホワイトソース ベシャメル ピザ ピッツァ ラザニア キッシュ カルボナーラ アルフレッド ハンバーグ バーガー
    チャウダー ビスク ポタージュ ハヤシライス`,
};

// Usually made with bonito dashi and with soy sauce, which contains wheat.
const JAPANESE_DISHES: Words = {
  latin: `tsuyu, mentsuyu, ponzu, teriyaki, sukiyaki, gyudon, oyakodon, katsudon, tendon, nikujaga, kinpira, oden, udon, soba, somen, soumen,
    ramen, yakisoba, chawanmushi, okonomiyaki, takoyaki, yakitori`,
  ja: `つゆ ポン酢 ぽんず 照り焼 照焼 てりやき 蒲焼 かば焼 すき焼 すきやき 牛丼 親子丼 かつ丼 カツ丼 天丼 他人丼 肉じゃが きんぴら 煮物 煮付 煮つけ 佃煮
    つくだ煮 おでん うどん そば そうめん 素麺 らーめん 茶碗蒸 茶わん蒸 お好み焼 たこ焼 おひたし お浸し 吸い物 すまし汁 雑煮 寄せ鍋 ちゃんこ
    焼き鳥 焼鳥 やきとり 炊き込み`,
};

const SEAFOOD: Words = {
  latin: `hải sản, đồ biển, thủy sản, thuỷ sản, mắm, seafood, sushi, sashimi, chirashi, surimi, poke, ceviche, bouillabaisse, kimchi, kim chi,
    tom yum, lẩu thái, pad thai, tempura, takoyaki, okonomiyaki, cioppino, paella, gumbo`,
  ja: `海鮮 魚介 シーフード 海産 海の幸 すし 寿司 鮨 刺身 刺し身 さしみ お造り キムチ トムヤム パッタイ 天ぷら てんぷら 天丼
    お好み焼 たこ焼 もんじゃ ブイヤベース パエリア パエリヤ アクアパッツァ ペスカトーレ セビーチェ カルパッチョ ちゃんぽん チヂミ`,
  // The polite endings ですし and ますし, only where the clause ends: 外食ですしを食べる is sushi.
  jaMask: "[でま]すし(?=[、。]|$)",
};

// Ham and sausages sold in Japan often contain egg white, milk protein and soy protein.
const PROCESSED_MEAT: Words = {
  latin: "ham, sausage, bacon, giăm bông, dăm bông, xúc xích, lạp xưởng, thịt xông khói, thịt nguội",
  ja: "ハム ソーセージ ウインナー ウィンナー ベーコン",
};

const NUTS: Words = {
  latin: `hạt, nut, trail mix, granola, muesli, praline, nougat`,
  ja: "ナッツ 木の実 グラノーラ ミューズリー プラリネ ヌガー トレイルミックス",
  latinMask: "hạt (?:tiêu|nêm|muối|gạo|cơm|sen|chia|lựu|giống|đường), nguyên hạt",
  jaMask: "ココナッツ ドーナッツ",
};

const WORDS: Record<string, Words[]> = {
  wheat_gluten: [
    BAKED,
    FRIED,
    CREAMY,
    JAPANESE_DISHES,
    {
      latin: `mì, mỳ, nui, quẩy, bột chiên, hoành thánh, vằn thắn, sủi cảo, há cảo, xíu mại, lúa mạch, đại mạch, yến mạch, mạch nha, ngũ cốc, bia, cao lầu,
        nước tương, xì dầu, wheat, wholewheat, gluten, flour, noodle, hiyamugi, pasta, spaghetti, macaroni, penne, linguine, fettuccine,
        ravioli, gnocchi, couscous, bulgur, semolina, durum, spelt, farro, kamut, barley, rye, malt, beer, oat, oatmeal, granola, muesli, cereal,
        whole grain, wholegrain, bagel, baguette, focaccia, pita, naan, chapati, roti, tortilla, wrap, burrito, taco, calzone, cracker, pretzel,
        crouton, hot dog, hotdog, gyoza, dumpling, wonton, shumai, siu mai, manju, nikuman, senbei, gravy, seitan, soy sauce, shoyu, miso, champon`,
      ja: `麦 こむぎ グルテン デュラム セモリナ 麺 めん(?!ど|たい|ぼう) らーめん タンメン タンタンメン ソーメン カップメン つけメン メン類 チャーメン ヌードル
        パスタ スパゲ マカロニ ペンネ ニョッキ ラビオリ クスクス ひやむぎ ほうとう すいとん ちゃんぽん 皿うどん 焼きそば 焼そば やきそば 中華そば 冷やし中華 チヂミ
        餃子 ぎょうざ ぎょーざ しゅうまい シューマイ 焼売 ワンタン 雲呑 小籠包 まんじゅう 饅頭 肉まん 豚まん あんまん 中華まん
        ベーグル バゲット フォカッチャ (?<![ァ-ヺー])ナン(?![ァ-ヺー]) チーズナン チャパティ トルティーヤ ブリトー タコス ピタ ホットドッグ クラッカー プレッツェル
        せんべい 煎餅 かりんとう オートミール オーツ シリアル グラノーラ ミューズリー 全粒 穀物 雑穀 ビール 発泡酒 麩 麸 ルウ 醤油 正油 しょうゆ しょう油 ショーユ
        味噌 みそ`,
    },
  ],
  shellfish: [
    SEAFOOD,
    {
      latin: `tôm, tép, cua, ghẹ, mực, bạch tuộc, nghêu, ngao, sò, hàu, dầu hào, con hào, ốc, hến, vẹm, trai sông, cháo trai, bào ngư, điệp, tu hài,
        bề bề, hải sâm, cầu gai, nhum, gỏi cuốn, chả giò, nem rán, bánh xèo, bún riêu, bún bò huế, há cảo, xíu mại,
        shellfish, shrimp, prawn, crab, crabmeat, crabstick, lobster, crayfish, crawfish, langoustine, scampi, krill, crustacean, mollusk, mollusc,
        oyster, clam, mussel, scallop, squid, octopus, calamari, cuttlefish, abalone, cockle, conch, whelk, snail, escargot, sea urchin, uni,
        sea cucumber, xo sauce, chowder, bisque, jambalaya, spring roll, summer roll, shumai, siu mai, har gow, ebi, kani, ika, tako, hotate, asari`,
      ja: `えび 海老 蝦 シュリンプ プラウン かに 蟹 がに クラブケーキ ロブスター オマール しゃこ オキアミ いか 烏賊 するめ カラマリ たこ 蛸
        あさり 浅蜊 しじみ 蜆 はまぐり 蛤 ほたて 帆立 あわび 鮑 さざえ 栄螺 かき 牡蠣 オイスター ムール 貝 ほっき ホヤ ウニ うに丼 生うに 雲丹 なまこ エスカルゴ
        ボンゴレ チャウダー ビスク アヒージョ かき揚 八宝菜 生春巻 しゅうまい シューマイ 焼売 xo醤`,
      latinMask: "(?:chừng|đúng|chuẩn|mẫu) mực, mực nước",
      jaMask: `いかが(?=で[すしご]|だろう|お[過考]|なさ|なもの|いたし|[?!.。、」)]|$) いかに(?=して(?!み)|[?!.。、」)]|$) いかなる いかもしれ いから(?!ー|揚|あげ)
        いかどうか いか確認 いかな[いくけ] すいか スイカ ジャマイカ
        ほかに 確かに たしかに わずかに 僅かに 静かに しずかに 豊かに ゆたかに 細かに かすかに 密かに ひそかに ほのかに さすがに おなかに のなかに
        (?:何|なに|どこ|誰|だれ|どちら|どれ|いずれ|いつ|いくつ)かに
        (?:健|穏|緩|爽|鮮|速|和|軽|細|華|賑|冷|すこ|おだ|ゆる|さわ|あざ|すみ|なご|かろ|こま|はな|にぎ|まろ|しな|ささ|ひや|冷や)やかに
        (?:明|柔|軟|滑|清|朗|安|平|高|あき|やわ|なめ|きよ|ほが)らかに
        たことが [べっ]たこと したこと(?=[をはで]) タコス タコライス
        かき(?=混|まぜ|氷|ごおり|消|込|回|立|玉|たま) オーガニック メカニ エビデンス エビアン 貝割`,
    },
  ],
  fish: [
    SEAFOOD,
    JAPANESE_DISHES,
    {
      latin: `cá, lươn, chạch, nước chấm, canh chua, kho quẹt, trứng cá, canh miso, súp miso, dashi, bún chả, bún mắm,
        fish, fishcake, salmon, tuna, cod, codfish, mackerel, sardine, anchovy, anchovies, trout, herring, halibut, haddock, tilapia, catfish,
        swordfish, monkfish, bass, seabass, bream, snapper, eel, unagi, unadon, anago, pollock, flounder, dover sole, turbot, carp, perch, saury, sanma,
        yellowtail, hamachi, buri, amberjack, bonito, katsuobushi, katsuo, skipjack, grouper, mahi, barramundi, pangasius, basa, whitebait, shirasu,
        smelt, shishamo, kipper, lox, roe, caviar, tobiko, ikura, mentaiko, tarako, saba, maguro, kamaboko, chikuwa, narutomaki, hanpen,
        worcestershire, caesar, nam pla, nuoc mam, miso soup, furikake`,
      ja: `魚 さけ 鮭 しゃけ サーモン ます寿司 鱒 にじます さば 鯖 まぐろ 鮪 ツナ ねぎとろ 大トロ 中トロ かつお 鰹 おかか いわし 鰯
        あじ 鯵 さんま 秋刀魚 ぶり 鰤 はまち かんぱち さわら 鰆 タラ 鱈 (?:^|[、・「(])たら たら(?=[のをがや]|と(?!思)|鍋|ちり|フライ|ムニエル) 真だら 銀だら
        たらこ 明太 めんたい いくら すじこ 筋子 とびこ 数の子 かずのこ 白子 からすみ キャビア 鯛 真タイ まだい 金目だい キンメダイ
        (?<![ァ-ヺー])タイ(?=の(?:刺|塩|煮|ムニ|カル|あら)|めし|飯|茶漬) ひらめ 鮃 かれい 鰈 うなぎ 鰻 うな重 うな丼 あなご 穴子 ハモ 鱧 にしん 鰊 ほっけ ししゃも しらす じゃこ
        ちりめん 煮干 にぼし いりこ いかなご あゆ 鮎 鯉 鱚 キス(?=[のをやと]|天) きす天 すずき 鱸 かじき ふぐ 河豚 あんこう 鮟鱇 サメ 鮫 フカヒレ めざし 目刺 どじょう
        アンチョビ フィッシュ かまぼこ 蒲鉾 ちくわ 竹輪 はんぺん さつま揚 さつまあげ つみれ すり身 ナルト 鳴門巻 かにかま ナンプラー ニョクマム ヌクマム しょっつる
        だし 出汁 味噌汁 みそ汁 みそしる 豚汁 とん汁 ウスター シーザー ふりかけ`,
      latinMask: "cá (?:nhân|tính|thể|biệt|cược|độ)",
      jaMask: `さけて(?!ん|り) さける さけ(?=ま[しす]|な[いけく]|た[いほ]|れば|よう|られ) (?<=^|[。、」)?!])ただし だして をめざし(?=ま|て|た|、)
        (?:久し|ひさし|日|週間|月|年)ぶり ブリトー ブリッ アジア あじわ[いうえっ]`,
    },
  ],
  peanuts: [
    NUTS,
    {
      latin: `đậu phộng, đậu phụng, đậu phọng, lạc, muối vừng, muối mè, nộm, gỏi, satay, sate, sa tế, cung bảo, bò bía, bún thịt nướng, bún trộn,
        peanut, groundnut, pad thai, kung pao, gado gado, massaman, dan dan, tantanmen`,
      ja: `落花生 ピーナッツ ピーナツ ピーナット 南京豆 ジーマーミ 柿の種 バターピー サテ パッタイ 担々麺 担担麺 坦々麺 タンタンメン 棒棒鶏 バンバンジー 宮保 ガドガド
        マッサマン 生春巻`,
      latinMask: "(?:liên|thất|mạch|an|hoan|khoái|cực|câu) lạc, lạc (?:quan|hậu|đề|lõng|đường|đà|loài|lối|hướng)",
    },
  ],
  tree_nuts: [
    NUTS,
    {
      latin: `điều rang, hạnh nhân, óc chó, dẻ cười, hồ đào, mắc ca, macca, quả hạch, sốt pesto, almond, walnut, cashew, pecan, hazelnut, filbert,
        pistachio, macadamia, chestnut, brazil, marzipan, pesto, baklava, amaretto, frangipane, macaron, nutella`,
      ja: `アーモンド くるみ 胡桃 カシュー ピスタチオ マカダミア マカデミア ヘーゼル ペカン ピーカン 栗 甘ぐり くりきんとん くりご飯 マロン モンブラン 松の実
        ぎんなん 銀杏 マジパン ジェノベーゼ ジャンドゥ マカロン フィナンシェ フロランタン`,
      jaMask: "ピーナッツ",
    },
  ],
  milk_lactose: [
    BAKED,
    CREAMY,
    PROCESSED_MEAT,
    {
      latin: `sữa, phô mai, phomai, pho mai, phô mát, pho mát, bơ, kem, váng sữa, da ua, ya ua, sô cô la, socola, sôcôla, bạc xỉu, nâu đá, sinh tố, flan, caramen,
        milk, milkshake, cheese, cheesy, yogurt, yoghurt, butter, buttered, buttery, buttermilk, butterscotch, margarine, cream, creamy, creamer,
        crème, dairy, whey, casein, caseinate, lactose, ghee, custard, latte, cappuccino, mocha, macchiato, cafe au lait, kefir, curd, paneer,
        lassi, gelato, parfait, mozzarella, parmesan, cheddar, feta, ricotta, mascarpone, brie, camembert, gouda, halloumi, pudding, smoothie,
        shake, protein powder, protein bar, bột đạm, chocolate, cocoa, fondue, risotto, toffee, caramel`,
      ja: `乳 ミルク チーズ バター マーガリン ヨーグルト ホエイ ホエー カゼイン ラクトース プロテイン クリーム アイス(?!コーヒー|ティー|ランド) ソフトクリーム ジェラート ラテ(?!ン|ア)
        カフェオレ カプチーノ マキアート モカ ココア チョコ (?<!ス)プリン(?!体|ト|グ) カスタード ババロア ムース パフェ シェイク スムージー ラッシー リゾット フォンデュ
        モッツァレラ パルメザン カマンベール リコッタ マスカルポーネ チェダー ゴーダ ケフィア キャラメル`,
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
      latin: `trứng, hột vịt, hột gà, ốp la, ốp lết, lòng đỏ, lòng trắng, xốt mayonnaise, flan, caramen, mì tươi, cơm chiên, cơm rang, kem, hoành thánh,
        egg, eggnog, omelet, omelette, omurice, frittata, mayonnaise, mayo, aioli, tartar, tartare, caesar, hollandaise, meringue, custard, pudding, quiche,
        carbonara, ice cream, albumin, tamago, tamagoyaki, dashimaki, oyakodon, chawanmushi, sukiyaki, fried rice, ramen, bibimbap, loco moco,
        gapao, hamburger, burger, meatloaf`,
      ja: `卵 玉子 たまご エッグ マヨ タルタル アイオリ 親子丼 他人丼 カツ丼 オムレツ オムライス オムそば 目玉焼 茶碗蒸 茶わん蒸 だし巻 だしまき 伊達巻 錦糸 天津
        かに玉 カニ玉 かき玉 かきたま ニラ玉 にら玉 温玉 煮玉 味玉 半熟 月見 うずら すき焼 すきやき チャーハン 炒飯 (?<!ス)プリン(?!体|ト|グ) カスタード メレンゲ アイスクリーム
        ソフトクリーム カルボナーラ シーザー キッシュ ハンバーグ バーガー つくね はんぺん かまぼこ ちくわ 白身(?!魚) 黄身 らーめん 冷やし中華 ビビンバ ロコモコ ガパオ
        ナシゴレン チヂミ 太巻 ちらし寿司`,
    },
  ],
  soy: [
    JAPANESE_DISHES,
    PROCESSED_MEAT,
    {
      latin: `đậu, đỗ tương, đỗ nành, tương, tàu hũ, tàu hủ, tào phớ, phù trúc, xì dầu, chao, chay, sốt teriyaki, soy, soya, soybean, soymilk, tofu, bean, legume,
        edamame, miso, natto, tempeh, tamari, shoyu, hoisin, okara, yuba, kinako, aburaage, doenjang, gochujang, lecithin, plant based, veggie burger,
        meat substitute`,
      ja: `大豆 だいず 豆 とうふ 醤油 正油 しょうゆ しょう油 ショーユ (?<![かあ])たまり(?!ま) 味噌 みそ なっとう きなこ きな粉 黄粉 おから(?!だ) えだまめ 油揚 油あげ あぶらあげ
        厚揚 生揚 がんもどき がんも 湯葉 ゆば 冷奴 冷やっこ ひややっこ いなり ソイ 麻婆 マーボー テンペ コチュジャン テンジャン 甜麺醤 レシチン 白和え 白あえ`,
      latinMask: `đậu (?:bắp|phộng|phụng|phọng|xanh|đỏ|đen|trắng|que|ve|cô ve|cove|hà lan|lăng|gà|đũa|ván|ngự|rồng|khấu),
        (?<!nước |đậu |đỗ )tương (?:đương|đối|lai|tự|ứng|tác|quan|phản|trợ|xứng|hợp|thích|đồng),
        (?:coffee|green|kidney|black|red|white|pinto|adzuki|azuki|mung|string|broad|fava|cocoa|vanilla) bean`,
      jaMask: "小豆 コーヒー豆 豆苗 豆知識",
    },
  ],
  sesame: [
    {
      latin: `mè, vừng, các loại hạt, sesame, tahini, hummus, halva, goma, gomashio, gomaae, furikake, bibimbap, namul, tantanmen, dan dan, bagel, hamburger, burger`,
      ja: `ごま 胡麻 セサミ タヒニ フムス 担々麺 担担麺 坦々麺 タンタンメン ナムル ビビンバ 棒棒鶏 バンバンジー ふりかけ バーガー`,
      // The ご of たまご and まor また after it read as ごま.
      jaMask: "(?:たま|りん|いち|だん)ご ごまか[さしすせそ]",
    },
  ],
  buckwheat: [
    {
      latin: "kiều mạch, tam giác mạch, soba, buckwheat, kasha, blini, galette, naengmyeon",
      ja: "そば 蕎 韃靼 ガレット 冷麺",
      jaMask: "焼きそば 焼そば やきそば 焼きソバ 焼ソバ ヤキソバ 中華そば",
    },
  ],
};

// Zero-width characters and soft hyphens can sit unseen inside a word.
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;
// Dash look-alikes typed in place of the long vowel mark after katakana.
const KATAKANA_DASH = /(?<=[ァ-ヺー])[-‐‑–—−―─]/g;
// Stands in for a masked phrase. No word contains it, so the text around it cannot join up.
const BLANK = "|";

const split = (lists: (string | undefined)[], separator: RegExp) =>
  lists.flatMap((list) => (list ?? "").split(separator)).map((word) => word.trim()).filter(Boolean);

const withKatakana = (word: string) =>
  /^[ぁ-ゖー]+$/.test(word)
    ? [word, word.replace(/[ぁ-ゖ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) + 0x60))]
    : [word];

// Only Latin letters end a word: in "eggを" the Japanese letter does not.
const latinPattern = (words: string[], flags: string) =>
  new RegExp(
    `(?<![\\p{Script=Latin}\\p{M}])(?:${words.join("|").replace(/\s+/g, "[\\s\\-‐–]*")})(?:e?s)?(?![\\p{Script=Latin}\\p{M}])`,
    flags,
  );

// An empty list must match nothing.
const orNothing = (words: string[]) => (words.length > 0 ? words : ["(?!)"]);

const MATCHERS = new Map(
  Object.entries(WORDS).map(([key, sets]) => [
    key,
    {
      latin: latinPattern(split(sets.map((set) => set.latin), /,/), "u"),
      latinMask: latinPattern(orNothing(split(sets.map((set) => set.latinMask), /,/)), "gu"),
      ja: new RegExp(split(sets.map((set) => set.ja), /\s+/).flatMap(withKatakana).join("|")),
      jaMask: new RegExp(orNothing(split(sets.map((set) => set.jaMask), /\s+/)).join("|"), "g"),
    },
  ]),
);

/**
 * Whether the text names a food one of the allergies reacts to. All three languages are always searched,
 * because a food name may be in another language than the text. An allergy without words here counts as named.
 */
export function mentionsAllergen(text: string, allergies: string[]): boolean {
  const latinText = text.normalize("NFKC").replace(INVISIBLE, "").toLowerCase();
  const jaText = latinText.replace(/\s+/g, "").replace(KATAKANA_DASH, "ー");
  return allergies.filter((label) => label.trim()).some((label) => {
    const matcher = MATCHERS.get(allergyLabelToKey(label) ?? "");
    if (!matcher) return true;
    return (
      matcher.latin.test(latinText.replace(matcher.latinMask, BLANK)) ||
      matcher.ja.test(jaText.replace(matcher.jaMask, BLANK))
    );
  });
}
