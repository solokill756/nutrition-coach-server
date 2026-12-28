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
    dorayaki, taiyaki, imagawayaki, melonpan, anpan, shokupan, karepan, sourdough, ciabatta, focaccia, panini, baguette, bagel, naan, pocky, oreo, kitkat, kit kat,
    breadstick, grissini, toastie, crumpet, biscotti, bruschetta, crostini, pumpernickel, multigrain, challah, popover, french toast, pudding, trifle,
    clafoutis, cannoli, dacquoise, florentine, linzer, bakewell, tres leches, rusk, knafeh, kunafa, baklava, gulab jamun, simit, lavash, paratha, puri,
    poori, club sandwich, blt, croque, melba,
    cornbread, babka, bao bun, bear claw, beignet, cruller, streusel, tarte, galette des rois, petit four, ladyfinger, sachertorte, torte, black forest,
    red velvet, angel food, lamington, pavlova, eton mess, banoffee, sticky toffee, bread and butter, garlic knot, cinnamon bun, hoa cúc,
    bánh mì hoa cúc, pop tart, digestives, custard cream, bourbon biscuit, snickerdoodle, whoopie pie, rice krispie`,
  ja: `ぱん 菓子 スイーツ デザート トースト サンドイッチ サンドウィッチ ケーキ クッキー ビスケット ドーナツ ドーナッツ ポンデリング クロワッサン デニッシュ マフィン スコーン
    シュークリーム プチシュー エクレア ワッフル クレープ カステラ どら焼 どらやき たい焼 たいやき 鯛焼 今川焼 大判焼 回転焼 人形焼 マカロン フィナンシェ マドレーヌ カヌレ
    バウムクーヘン バームクーヘン ティラミス ブリオッシュ ガトー ショコラ ブラウニー サブレ ウエハース ウェハース ウエファース ポッキー プリッツ オレオ キットカット チュロス チュリトス
    月餅 パニーニ ピロシキ モンブラン ミルフィーユ シフォン シュトーレン パネットーネ マリトッツォ スフレ バゲット バタール フォカッチャ チャパタ ベーグル バンズ
    どっぐ ハットグ クロックムッシュ バインミー フロランタン クルトン
    ビスコッティ ブルスケッタ クロスティーニ グリッシーニ サーターアンダギー ちんすこう スコッチブレッド ダックワーズ フロマージュ ラングドシャ バターロール ロールパン クグロフ ガレットデロワ ボーロ 甘食 もみじ饅頭 スポンジケーキ カッサータ カンノーリ サバラン パウンド
    マックグリドル サブウェイ
    コロネ シベリア ズコット ブッシュドノエル スイートポテト ビスコ ルマンド カントリーマアム アルフォート きのこの山 たけのこの里 パイの実 コアラのマーチ トッポ ハッピーターン ベニエ クイニーアマン カンパーニュ エピ(?!そ|ソ) レーズンウィッチ パウンドケーキ アップルクランブル ザッハトルテ
    トルテ シュー生地 ミルキーウェイ ブールドネージュ フィンガーサンド ガレットブルトンヌ パンペルデュ ういろう
    ブレッド`,
  jaExact: `サンド (?<!ス)パイ(?!ナ|ン|プ|オ|ロ) タルト ラスク (?:^|[^ァ-ヺー]|バター|チーズ|ガーリック|プレーン|ハニー|キーマ)ナン(?![ァ-ヺー])`,
  jaMask: "フライパン パンプキン(?!スープ|ポタ|パイ) ジャパン パンフ パンツ(?!ァ) パンダ パンデ パントテン シャンパン いっぱん ぜんぱん",
  latinMask: `(?:re|m|are|am|been|were) on a roll, roll (?:back|over|out|with it|up your), (?:raise|here['’]?s|here is|propose|make|drink) a toast to, toast to you,
    toast to (?:your|the|a|another) (?:(?:good|great|new) )?(?:progress|success|health|week|effort)`,
};

const FRIED: Words = {
  latin: `chiên, rán, tẩm bột, chả giò, nem rán, fried, fritter, tempura, tenpura, kakiage, tenmusu, ebiten, toriten, [a-z]*katsu, katsudon, tendon, korokke,
    croquette, karaage, furai, menchi, nanban, nugget, breaded, battered, batter, breadcrumb, panko, schnitzel, onion ring, corn dog, fish and chips,
    okonomiyaki, takoyaki, monjayaki, spring roll, egg roll,
    chicken tender, tenders, chicken strip, popcorn chicken, chicken sandwich, wiener schnitzel, milanese, piccata, samosa, pakora, empanada, chimichanga, falafel,
    tonkatsu, kushikatsu, kushiage, zangi, general tso, orange chicken, lemon chicken, sweet and sour, calamari, fish finger, fish stick, cutlet,
    hash brown, tater tot,
    tornado potato, chicken kiev, scotch egg, crab rangoon, rissole, tonkotsu katsu, mozzarella stick, prawn toast`,
  ja: `揚 からあげ たつたあげ あげもの あげだし 天ぷら てんぷら 天麩羅 天婦羅 天かす フライ とんかつ かつ(?=丼|煮|カレー|さんど|定食|とじ|重|めし|ぱん|ばーがー) メンチ 南蛮
    コロッケ 竜田 フリッター ナゲット ザンギ シュニッツェル オニオンリング お好み焼 おこのみやき たこ焼 たこやき 明石焼 もんじゃ 春巻 はるまき 衣(?!類|服|食住)
    ピカタ ミラネーゼ カツレツ フリット フリッタータ サモサ パコラ エンパナーダ テンダー チキンフィレ フィッシュフィンガー ハッシュドポテト ヤンニョムチキン チキンストリップ とんてき ベニエ
    イカリング
    手羽先 アメリカンドッグ アランチーニ スコッチエッグ トルネードポテト えびせん`,
  // The last two: hiragana かつ after what is fried (ヒレかつ, 串かつ), and 天 after what is fried (とり天) but not in 天気 or 雨天.
  jaExact: `カツ(?!オ) (?:[ァ-ヺー]|ひれ|ろーす|串|くし|牛|海老|えび|ささみ|厚切り|鶏|豚|薄|一口|ひとくち|味噌|みそ|たれ)かつ(?![、お])
    (?<![雨晴楽仰先後寒炎曇満頂露昇])天(?![気然候才使国皇井地空体日板下文性敵職災満神王橋津])`,
  jaMask: "ところ天",
};

// Often thickened with a flour and milk roux, or made with cream or cheese.
const CREAMY: Words = {
  latin: `cà ri, súp kem, curry, curries, kare, stew, roux, sốt trắng, white sauce, cream sauce, bechamel, béchamel, gratin, doria, pizza, lasagna, lasagne,
    quiche, carbonara, alfredo, bolognese, mac, burger, hamburger, cheeseburger, chowder, bisque, potage, corn soup, stroganoff, hayashi rice,
    quesadilla, enchilada, moussaka,
    pasta bake, cacio e pepe, amatriciana, beurre blanc, meuniere, meunière, vichyssoise, casserole, pot pie, shepherds pie, welsh rarebit,
    grilled cheese, đút lò, mì ý, croque, vol au vent, cream of mushroom, biscuits and gravy, borscht, taco, nacho, burrito, fajita,
    ziti, dauphinoise, creamed, parmigiana, chicken parm, chicken parmesan, eggplant parm,
    poutine, cheesesteak, tuna melt, patty melt, cordon bleu, kiev, sloppy joe, tartiflette, aligot, pissaladiere, pissaladière, panzanella, calzone,
    stromboli, reuben, breakfast burrito, breakfast sandwich, jalapeno popper, loaded fries, spinach dip, artichoke dip, ploughmans, ploughman[’']s,
    cullen skink, bun kebab, manicotti, stuffed shells, alfredo sauce, gougere, gougère, taquito, tostada, chilaquiles, sopapilla`,
  ja: `カレー シチュー グラタン ドリア ホワイトソース ベシャメル ピザ ピッツァ ラザニア キッシュ カルボナーラ アルフレッド オムライス ミートボール ロールキャベツ ミートスパ ナポリタン ミートソース ボロネーゼ ボロネーズ ハンバーグ バーガー
    チャウダー ビスク ポタージュ コーンスープ ハヤシ デミグラス ドミグラス ストロガノフ ケサディーヤ エンチラーダ ムサカ
    パスタ スパゲ ムニエル ビシソワーズ ヴィシソワーズ カチョエペペ アマトリチャーナ クリームソース ポットパイ コキール テリーヌ ナチョス ファヒータ ブリトー タコライス ブッフブルギニョン フリカッセ ソテー
    マルゲリータ クアトロ ハッシュド
    カルボ カルツォーネ クリーム煮 タルティフレット プーティン チーズステーキ リエット コルドンブルー`,
  jaExact: `(?<![ァ-ヶー])パテ(?![ァ-ヶー]) スパ(?!イ|ー|ン|ム|ッ|ル|ー)`,
};

// すし inside the polite endings ですし and ますし, only where the clause ends: 外食ですしを食べる is sushi.
const POLITE_ENDING = "[でま]すし(?=[、。]|$)";
// そば meaning "beside", not soba. 夕食のそばに卵をのせる stays soba.
const BESIDE = "(?:机|テーブル|枕|手元|ベッド|食卓|デスク|キッチン|台所|冷蔵庫|体|身)の?そば(?=に|で|へ) すぐそば をそば(?=に置)";
const SUSHI_JA = "すし (?<![はくま])ずし 寿司 鮨 鮓 刺身 刺し身 さしみ お造り";

// Usually made or eaten with soy sauce, which contains wheat, and most often with bonito dashi too.
const JAPANESE_DISHES: Words = {
  latin: `tsuyu, mentsuyu, ponzu, teriyaki, sukiyaki, shabu shabu, gyudon, oyakodon, katsudon, tendon, butadon, unadon, tekkadon, kaisendon, donburi, nikujaga, kinpira,
    kakuni, chashu, chasu, char siu, shogayaki, yakiniku, oden, nabe, hot pot, hotpot, [a-z]*udon, [a-z]*soba[a-z]*, tenzaru, somen, soumen, [a-z]*ramen, tsukemen,
    tantanmen, hiyashi chuka, chawanmushi, tamagoyaki, dashimaki, okonomiyaki, takoyaki, yakitori, karaage, nanban, takikomi, zosui, ochazuke, misoshiru, tonjiru,
    miso, sushi, sashimi, bento,
    nimono, [a-z]*jiru, [a-z]*nabe, ohitashi, tataki, kabayaki, saikyo, kushiyaki, kushikatsu, tsukudani, champuru, tsukune, kitsune, tanuki, hiyayakko,
    natto, japanese curry, ginger pork, tsukemono, inari, worcestershire`,
  ja: `${SUSHI_JA} つゆ ポン酢 ぽんず 照り焼 照焼 てりやき 蒲焼 かば焼 かばやき すき焼 すきやき しゃぶしゃぶ 丼 どんぶり うな重 肉じゃが きんぴら 佃煮 つくだ煮 おでん 田楽
    煮(?!る|て|た(?!ま)|ま|沸|れ|え|ら|出) うどん そば そうめん 素麺 麺 らーめん らあめん 天ざる せいろ 茶碗蒸 茶わん蒸 茶碗むし 茶わんむし だし巻 だしまき お好み焼 たこ焼 明石焼
    おひたし お浸し 和え 吸い物 すまし汁 雑煮 雑炊 おじや 茶漬 お鍋 寄せ鍋 もつ鍋 ちり鍋 キムチ鍋 鍋料理 鍋焼 ちゃんこ 水炊き 焼き鳥 焼鳥 やきとり つくね 焼肉 焼き肉 やきにく
    生姜焼 しょうが焼 しょうがやき チャーシュー 叉焼 焼豚 焼き豚 唐揚 から揚 からあげ 竜田 ザンギ 揚げ出し あげだし 南蛮 炊き込み かやくご飯 赤いきつね 緑のたぬき 五目 釜めし 釜飯 みたらし 和風
    味噌 みそ
    汁物 けんちん 西京 ちゃんちゃん焼 チャンプルー しゃぶ 青じそドレ 青じそのドレ 弁当 定食 漬物 漬け物 つけもの 福神漬 浅漬 ぬか漬 たくあん 酢の物 酢味噌 ぬた そぼろ 串焼 串揚 串カツ バター醤油 炊き合わせ とろろ 山かけ だんご 団子 ひじき 納豆 なっとう 冷奴 冷や奴
    冷やっこ ひややっこ 味付け海苔 味付けのり 塩昆布 昆布巻 のたれ つけだれ いり鶏 炒り鶏 もろきゅう もろみ 白和え ナポリタン ちくわぶ とんてき ソースカツ 中濃 濃厚ソース とんかつソース お好みソース ウスター ホイル焼 磯辺 たまごとじ 卵とじ 柳川 ホルモン
    すき鍋 ネギ焼 イカリング ぶり大根 にゅうめん ふろふき 深川
    切り干し 切干 なます ジンギスカン スタミナ とじ丼 牛とじ とじうどん 玉うどん 肉豆腐 朴葉 炙り 漬け丼 づけ丼 ねぎま てっちり 潮汁 冷やし汁 治部煮 南蛮そば すいとん たまり漬`,
  jaMask: `${POLITE_ENDING} ${BESIDE} 果汁 肉汁 煮汁`,
  jaExact: `[ぁ-もゃ-れわんァ-レワ一-龠](?<![果肉のをがはもで絞搾])汁(?!気) [ァ-ヶーぁ-ん一-龠](?<![土手小大平力華気厚深のをがはもにでと同])鍋 鍋(?=料理|物|もの|焼)`,
};

// Chinese and Korean dishes and sauces built on soy sauce, bean paste and sesame oil.
const EAST_ASIAN_DISHES: Words = {
  latin: `bulgogi, bibimbap, japchae, namul, choregi, kimbap, gimbap, cơm cuộn, tokbokki, tteokbokki, topokki, sundubu, soondubu, jjigae, yangnyeom, ssamjang,
    gochujang, doenjang, pajeon, mapo, mabo, kung pao, sweet and sour pork, chop suey, stir fry, stir fried, chow mein, lo mein, hoisin, dan dan,
    gyoza, potsticker, pot sticker, wonton, dumpling, shumai, siu mai, dim sum, general tso, orange chicken, hot and sour soup, egg foo young,
    peking duck, chow fun, char kway teow, moo shu, szechuan, sichuan, teppanyaki, galbi, kalbi, korean, ssam, samgyeopsal, dakgalbi, jajangmyeon,
    ramyeon, ramyun, hotteok, banchan, fried rice, congee, chinese, beef and broccoli, char siu, xá xíu, vịt quay, heo quay, thịt quay,
    lúc lắc, tứ xuyên, vằn thắn, hoành thánh, sủi cảo, há cảo,
    mongolian beef, sesame chicken, cashew chicken, lettuce wrap, spring onion pancake, scallion pancake, zha jiang, zhajiang, biang biang, mapo tofu,
    hainanese, laap, ma po, teriyaki, lo bak go, turnip cake`,
  ja: `プルコギ ビビン ビビムパ チャプチェ ナムル チョレギ キンパ キムパ トッポギ トッポキ スンドゥブ ヤンニョム サムジャン コチュジャン テンジャン チヂミ ユッケ クッパ 回鍋肉 ホイコーロー
    酢豚 油淋鶏 ユーリンチー 青椒肉絲 チンジャオロース 麻婆 マーボー 八宝菜 エビチリ 棒棒鶏 バンバンジー よだれ鶏 ルーロー 魯肉飯 冷やし中華 中華ドレ 中華サラダ
    担々 担担 坦々 坦坦 タンタン 油そば まぜそば 春雨サラダ
    餃 ぎょうざ ぎょーざ ワンタン 雲呑 シュウマイ シューマイ シウマイ 焼売 小籠包 春巻 点心 飲茶 中華(?!鍋) 韓国 サンラータン 酸辣 火鍋 レバニラ ニラレバ ビーフン 豆板醤 豆鼓 豆豉 トウチ 口水鶏 雲白肉 東坡肉 トンポーロー 北京ダック ペキンダック 四川 広東 天津飯
    あんかけ 油条 大根餅 豆花 台湾 サムギョプサル カルビ タッカルビ ダッカルビ ユッケジャン ポッサム チョッパル ジャージャー ジャジャン ホットク 石焼 オイスターソース チャーハン 炒飯 やみつき 無限ピーマン 高菜
    葱油餅 ネギ餅 ナッコプセ ジンギスカン 手羽先 スタミナ 黒酢あん 甘酢あん 甘酢 ピリ辛 広東麺 刀削麺 チャンポン 中国 台南 担仔 タンメン 水煮魚 魚香 腐竹 香味ソース 花椒`,
  jaExact: `チゲ
    炒め(?!る|て|た|ま|ず|な|よ|ら|過|す|方|時|油)`,
};

const SEAFOOD: Words = {
  latin: `hải sản, đồ biển, thủy sản, thuỷ sản, mắm, lẩu, gỏi, nộm, nem, chả, bún, hủ tiếu, mì quảng, cao lầu, bánh xèo, bánh cuốn, bánh bèo, bánh khọt, bánh bột lọc, bánh canh,
    bánh tráng trộn, bánh tráng cuốn, seafood, sushi, sashimi, chirashi, kaisen, kaisendon, surimi, poke, ceviche, bouillabaisse, kimchi, kim chi, tom yum, som tam,
    papaya salad, green curry, thai curry, pad thai, nasi goreng, laksa, sambal, tempura, tenpura, kakiage, takoyaki, okonomiyaki, cioppino, paella, gumbo, goi cuon,
    cha gio, banh xeo, bun cha, bun bo hue,
    xào, rim, trộn, miến, bánh hỏi, bánh ướt, bánh đúc, bánh phồng, món thái, đồ thái, thai food, thai basil, red curry, tom kha, larb, laab, pad see ew,
    pad kra pao, basil chicken, massaman, panang, nam prik, yum woon sen, mie goreng, nasi lemak, rendang, curry laksa, bagoong, kare kare, pancit,
    california roll, hand roll, sushi roll, maki, nigiri, omakase, fritto misto, tapas, fish sauce, oyster sauce, aqua pazza, acqua pazza,
    moqueca, etouffee, étouffée, po boy, po[’']boy, sushi burrito, spicy tuna, dynamite roll, dragon roll, rainbow roll, philadelphia roll, spider roll,
    thịt nướng, sườn nướng, ram mặn, sườn ram, sườn xào, cơm cháy, bò kho, gà kho, ba rọi kho, cháo lòng, hủ tíu, mì xào`,
  ja: `${SUSHI_JA} 海鮮 魚介 シーフード 海産 海の幸 おせち キムチ トムヤム パッタイ ソムタム ヤムウンセン グリーンカレー ナシゴレン ガパオ ラクサ 天ぷら てんぷら お好み焼 たこ焼 明石焼 もんじゃ
    ブイヤベース パエリア パエリヤ アクアパッツァ ペスカトーレ セビーチェ カルパッチョ ちゃんぽん 皿うどん 五目 中華丼 チヂミ 生春巻 バインセオ 塩辛(?![いくさけかみす]) しおから(?![いくさす])
    レッドカレー タイカレー トムカーガイ ラープ パッシーイウ パッキーマオ ミーゴレン ナシレマ レンダン マッサマン タイ料理 ベトナム料理 ゴイクン 松前漬 沖漬 味付け海苔 味付けのり タパス アヒージョ アヒポ (?:太|手|細|かっぱ|鉄火|納豆|かんぴょう|恵方|海苔|のり|裏)巻
    (?<!お)にぎり(?!しめ|こぶし) 握り(?!しめ|こぶし|こぶ) 茶碗蒸 茶わん蒸 茶碗むし 茶わんむし フリットミスト
    カリフォルニアロール サラダロール てまり寿司 プッタネスカ スープドポワソン エスニック バインミー チャオトム カオパット カオソーイ プーパッポン ナムプリック ナッコプセ`,
  jaMask: POLITE_ENDING,
};

// Ham and sausages sold in Japan often contain egg white, milk protein and soy protein.
const PROCESSED_MEAT: Words = {
  latin: "ham, sausage, bacon, giăm bông, dăm bông, xúc xích, lạp xưởng, thịt xông khói, thịt nguội",
  ja: "ソーセージ ウインナー ウィンナー ベーコン",
  jaExact: "ハム",
};

const NUTS: Words = {
  latin: `hạt, nut, trail mix, granola, muesli, praline, nougat, protein bar, energy bar, snack bar,
    energy ball, bliss ball, mole sauce, mole poblano, nut milk, butterfinger`,
  ja: `ナッツ 木の実 グラノーラ フルグラ ミューズリー プラリネ ヌガー トレイルミックス
    プロテインバー エナジーバー シリアルバー チョコバー ミックスシード ヌガティーヌ`,
  latinMask: "hạt (?:tiêu|nêm|muối|gạo|cơm|sen|chia|lựu|giống|đường), (?:cốc|gạo|lứt|mì|mạch|cám) nguyên hạt",
  jaMask: "ココナッツ ドーナッツ",
};

/** Allergy key from `allergyLabelToKey` -> the words that name it. */
/** Foods made with soy sauce, as the food table names them. */
const SOY_SAUCE_FOODS: Words = {
  latin: "đóng hộp tẩm vị, kanroni, furikake, xíu mại",
  ja: `オイスター みりん干し 味付け缶詰 味付け開き なめたけ ふりかけ テンメンジャン 三杯酢 二杯酢 ごまだれ ごまドレッシング あられ 松前漬 卯の花 肉まん 焼きおにぎり コンソメ`,
};

export const ALLERGY_WORDS: Record<string, Words[]> = {
  wheat_gluten: [
    BAKED,
    FRIED,
    CREAMY,
    JAPANESE_DISHES,
    EAST_ASIAN_DISHES,
    {
      // Vinegar: Japanese grain vinegar is made with wheat. 酢橘 is a citrus fruit, 酢酸 acetic acid.
      latin: `vinegar, giấm, dấm, mì, mỳ, nui, quẩy, hoành thánh, vằn thắn, mằn thắn, sủi cảo, há cảo, xíu mại, xá xíu, lúa mạch, đại mạch, yến mạch, mạch nha, ngũ cốc, bia, cao lầu, bò né,
        nước tương, xì dầu, tàu vị yểu, dầu hào, maggi, wheat, wholewheat, gluten, flour, noodle, mein, hiyamugi, pasta, spaghetti, macaroni, penne, linguine, fettuccine,
        tagliatelle, rigatoni, fusilli, tortellini, orzo, ravioli, gnocchi, arrabbiata, couscous, bulgur, semolina, durum, spelt, farro, kamut, barley, rye, malt, beer, lager,
        ale, stout, oat, oatmeal, granola, muesli, cereal, cornflake, corn flake, bran, graham, whole grain, wholegrain, calorie mate, pita, chapati, roti, phyllo, filo,
        tortilla, wrap, burrito, taco, calzone, kebab, gyro, shawarma, falafel, cracker, pretzel, crouton, hot dog, hotdog, gyoza, potsticker, pot sticker, pierogi, dumpling,
        wonton, shumai, siu mai, dim sum, manju, nikuman, senbei, gravy, seitan, soy, shoyu, tamari, oyster sauce, black bean sauce, champon, snickers,
        mì ăn liền, wheatgerm, breadstick, tabbouleh, tabouli, tabbouli, fattoush, freekeh, kibbeh, borek, börek, pide, lahmacun, spanakopita, gazpacho,
        porridge, minestrone, cannelloni, farfalle, conchiglie, bucatini, capellini, angel hair, pappardelle, vermicelli, ditalini, macaroni cheese,
        spaetzle, oatcake, scotch pancake, weetabix, shredded wheat, corn dog, sub, submarine, subway, fajita, matzo, matzah, gulab, bhatura, kulcha, haggis,
        black pudding, white pudding, stuffing, marmite, vegemite, horlicks, ovaltine, piccata, meatball, meatloaf, imitation crab, crab stick, surimi,
        wheat bran, triticale, einkorn, emmer, all bran, granary, chả cá, phá lấu, bò kho, mì chay,
        cous cous, farina, cream of wheat, malted, malto meal, milo, jerky, soup dumpling, ramyeon, bánh đa cua, bún mắm, vermicelli noodle,
        rice krispies, licorice, liquorice, crepes, croûton, kvass, mock duck, knodel, knödel, bread dumpling`,
      ja: `酢(?![橘酸]) ビネガー 麦 こむぎ グルテン デュラム セモリナ タンメン ソーメン カップメン つけメン メン類 チャーメン ヌードル どん兵衛 パスタ スパゲ マカロニ ペンネ ニョッキ ラビオリ クスクス ペペロンチーノ
        アラビアータ ボンゴレ ひやむぎ ほうとう すいとん ちゃんぽん 餃 ぎょうざ ぎょーざ シュウマイ シューマイ シウマイ 焼売 ワンタン 雲呑 小籠包 点心 飲茶 (?:肉|豚|あん|ピザ|カレー|中華|角煮|栗|酒)まん
        まんじゅう 饅頭 チャパティ トルティーヤ ブリトー ケバブ ファラフェル クラッカー プレッツェル せんべい 煎餅 おかき あられ 柿の種 柿ピー かりんとう おやき スナック カロリーメイト
        オートミール オーツ シリアル グラノーラ フルグラ ミューズリー コーンフレーク 全粒 穀物 雑穀 ビール 発泡酒 醤油 醬油 正油 しょうゆ しょう油 しょーゆ オイスターソース スニッカーズ
        フェットチーネ フィットチーネ リングイネ リングイーネ タリアテッレ カッペリーニ パッパルデッレ カネロニ ファルファッレ フジッリ リガトーニ オルゾ 生パスタ 薄力粉 強力粉 中力粉 打ち粉 天ぷら粉 お好み焼き粉 ホットケーキミックス ミネストローネ ガスパチョ タブレ タッブーレ
        フリーケ ポリッジ ブラン オートブラン オールブラン ウィートビックス ちくわぶ だんご汁 団子汁 ひっつみ ロティ パラタ サモサ サラダラップ チキンラップ ラップサンド トルティーヤラップ マントウ 花巻き ジャージャー 中濃 カレールー シチュールー パン粉 フリッター モルト カニカマ
        かにかま かまぼこ ちくわ はんぺん さつま揚 練り物 ミートローフ ベビースター うまい棒 ビアー クラフトビール
        ジェノベーゼ バジルソース プッタネスカ アマトリチャーナ ういろう えびせん ポテロング ハトムギ パンツァネッラ ブルグル ビーフジャーキー ジャーキー ルウ 甘酢 ピリ辛
        バーリー プロテインバー`,
      jaExact: `めん(?!ど|たい|ぼう) タコス ピタ(?![ァ-ヺー]) 麩 麸 ルウ
        ムギむぎ
        ミロ`,
      latinMask: "mì chính, wrap up (?:the|your)",
    },
    SOY_SAUCE_FOODS,
    {
      latin: "karinto, anh đào kiểu kanto, demi-glace",
      ja: "きんつば 松風 ちゃつう 蒸しようかん カスタードクリーム カバーリングチョコレート クリームスープ",
    },
  ],
  shellfish: [
    SEAFOOD,
    {
      latin: `tôm, tép, cua, ghẹ, mực, bạch tuộc, nghêu, nghiêu, ngao, sò, hàu, dầu hào, con hào, cháo hào, hào (?:sữa|nướng|hấp|tươi|sống), ruốc, rạm, cà ra, ốc, hến, vẹm, chem chép, trai sông, cháo trai, bào ngư, điệp, tu hài, bề bề, hải sâm,
        cầu gai, nhum, há cảo, xíu mại, dương châu, shellfish, shrimp, prawn, crab, crabmeat, crabstick, lobster, crayfish, crawfish, langoustine, scampi, krill, crustacean,
        mollusk, mollusc, oyster, clam, mussel, moules, scallop, squid, octopus, calamari, cuttlefish, abalone, cockle, conch, whelk, periwinkle, snail, escargot, vongole,
        sea urchin, uni, sea cucumber, xo sauce, chowder, bisque, jambalaya, belacan, spring roll, summer roll, shumai, siu mai, har gow, dim sum, ebi[a-z]*, [a-z]*ebi, tenmusu,
        tendon, tenzaru, kani[a-z]*, ika[a-z]*, tako[a-z]*, hotate, asari, geso, shiokara, namagaki, kaki fry, kaki furai,
        giáp xác, nhuyễn thể, ba khía, sá sùng, móng tay, sứa, còng, mì ăn liền, mì gói, mì ly, mì tôm, xiên que, langostino, gambas, winkle, limpet,
        geoduck, octopi, squid ink, fra diavolo, awabi, sazae, hamaguri, shijimi, chawanmushi, jellyfish, moules frites, clamato,
        instant noodle, cup noodle,
        surf and turf, surf n turf,
        étouffée, etouffee, rockefeller, rangoon, fideua, cocktail sauce, cajun, creole`,
      ja: `えび 海老 蝦 シュリンプ プラウン ブラックタイガー バナメイ かに 蟹 がに ズワイ タラバ クラブケーキ ロブスター オマール しゃこ オキアミ いか 烏賊 げそ するめ あたりめ カラマリ たこ 蛸
        あさり 浅蜊 しじみ 蜆 はまぐり 蛤 ほたて 帆立 あわび 鮑 とこぶし さざえ 栄螺 かき 牡蠣 蛎 オイスター ムール 貝 ほっき 雲丹 なまこ エスカルゴ ボンゴレ チャウダー ビスク アヒージョ かき揚
        天丼 天ざる 天重 天むす 天せいろ 天とじ 天盛 八宝菜 エビチリ 青椒肉絲 春巻 はるまき シュウマイ シューマイ シウマイ 焼売 点心 飲茶 カップヌードル カップ麺 ケジャン 土手鍋 酒蒸 ホンビノス あんかけ xo醤
        甲殻 小柱 あおやぎ 青柳 平貝 くらげ ランゴスティーヌ スカンピ ガンバス カラマーリ タイラギ バカガイ カメノテ 桜えび 干しえび えびせん インスタント麺 即席めん 即席麺 海鮮鍋 寄せ鍋 ちゃんこ 明石焼 フリットミスト ガーリックシュリンプ オイスターソース 中華(?!鍋)
        クラブ(?=ケーキ|ミート|サラダ|サンド|のサンド|ロール) ソフトシェル 上海蟹 かきめし カキめし クレイフィッシュ ナッコプセ エトゥフェ ガンボ ジャンバラヤ フィデウア 海老せん`,
      // Voiced in compounds (生がき, 酢だこ), and うに where it is not the end of ように or そうに.
      jaExact: `ガキ (?:生|なま|岩|いわ|真|焼き?|やき|蒸し?|むし|酢|殻付き)がき ダコ (?:ゆで|茹で|酢|す|真|水|みず|生|なま|蒸し|むし|いい|飯|煮|干し|手長)だこ
        ウニ (?<![よほそふこどろゆゅょ補使行合整言思買洗違習伴払扱追失争向養]|んと|つか|おぎな|おこな|ととの)うに ホヤ (?<!ほや)ほや(?!ほや) [ァ-ヶ]ガイ(?![ァ-ヶー]) (?<![ァ-ヶー])アミ(?![ァ-ヶー])`,
      latinMask: "(?:chừng|đúng|chuẩn|mẫu) mực, mực nước(?! dừa| mắm| chấm| tương| sốt), (?:thông|trùng) điệp, điệp khúc",
      jaMask: `いかが(?=で[すしご]|だろう|お[過考]|なさ|なもの|いたし|[?!.。、」)]|$) いかに(?=して(?!み)|[?!.。、」)]|$) いかなる いかもしれ いから(?!ー|揚|あげ)
        いか(?=どう|確認|確かめ|考え|見直し|見て|チェック|調べ|振り返|迷|わか|分か|判断)
        (?:てい|でき|[たあ足]り|[せべれしめらえけぎはがも])ないか(?![きに]) いかな[いくけ] [多高低良濃薄早遅近長短軽重強弱安辛甘悪深浅]いか(?![きに]) 少ないか(?![きに]) ていか(?=[なれせくけ]) すいか スイカ ジャマイカ
        ほかに 確かに たしかに わずかに 僅かに 静かに しずかに 豊かに ゆたかに 細かに かすかに 密かに ひそかに ほのかに さすがに おなかに のなかに
        (?:何|なに|どこ|誰|だれ|どちら|どれ|いずれ|いつ|いくつ)かに
        (?:健|穏|緩|爽|鮮|速|和|軽|細|華|賑|冷|すこ|おだ|ゆる|さわ|あざ|すみ|なご|かろ|こま|はな|にぎ|まろ|しな|ささ|ひや|冷や)やかに
        (?:明|柔|軟|滑|清|朗|安|平|高|あき|やわ|なめ|きよ|ほが)らかに
        たことが [べっ]たこと [いきけれえせめげしにびち見出来得]たこと(?=[はをがで]|も(?!や)) タコス タコライス
        はるかに 遥かに 汗を?かき 汗をたくさんかき かき(?=やす|まし[たょ]|ながら) かき(?=混|まぜ|氷|ごおり|消|込|回|立|玉|たま) オーガニック メカニ エビデンス エビアン 貝割`,
    },
    { latin: "", ja: "いしり" },
  ],
  fish: [
    SEAFOOD,
    JAPANESE_DISHES,
    {
      latin: `cá, lươn, chạch, ba sa, basa, nước chấm, nước lèo, canh chua, kho, giò, cơm tấm, bò lá lốt, phở, pho, trứng cá, dashi, fish, fishcake, whitefish, salmon, tuna, cod, codfish, hake, mackerel,
        sardine, anchovy, anchovies, trout, herring, halibut, haddock, tilapia, catfish, swordfish, monkfish, bass, seabass, bream, snapper, eel, unagi, unaju, anago, sockeye, crab stick, crabstick, imitation crab, engawa, pollock, flounder,
        sole, turbot, carp, perch, saury, sanma, yellowtail, hamachi, buri, amberjack, bonito, katsuobushi, katsuo, skipjack, grouper, mahi, barramundi, pangasius, whitebait,
        shirasu, smelt, shishamo, kipper, lox, roe, caviar, tobiko, ikura, mentaiko, tarako, saba, iwashi, maguro, negitoro, toro, kamaboko, chikuwa, narutomaki, hanpen, worcestershire,
        caesar, nicoise, niçoise, puttanesca, bagna cauda, taramasalata, nam pla, nuoc mam, furikake,
        (?!shellfish|crayfish|crawfish|cuttlefish|selfish|jellyfish|starfish)[a-z]*fish, fish[a-z]*, ahi, albacore, branzino, plaice, char, mullet, pilchard,
        sprat, gravlax, gravadlax, wahoo, marlin, brill, dory, coley, pollack, sturgeon, shad, whiting, hoki, orange roughy, escolar, cobia, croaker,
        sardinella, trevally, bluefin, yellowfin, scad, gurnard, rohu, hilsa, snakehead, bottarga, garum, colatura, tarama, lutefisk, elver, unakyu, aji,
        ayu, hirame, karei, madai, kinmedai, kanpachi, tara, hokke, nodoguro, fugu, shirako, kazunoko, onigiri, omusubi, rice ball, california roll,
        tapenade, escabeche, kedgeree, ankimo, chirimen, niboshi, vitello tonnato, tuna melt, cơm cháy, chà bông cá, đồ kho, sườn rim, bánh giò, surimi,
        bánh đa cua, brandade, rollmop, skate, taramosalata, escovitch, surf and turf,
         pissaladiere, pissaladière, cullen skink, fumet, kaeng, xúc xích cá, bánh tráng trộn, smorrebrod, smørrebrød, gefilte,
        unagidon, sukiyaki`,
      ja: `魚 さかな ざかな さけ (?:紅|べに|塩|しお|焼き?|やき|生|銀|秋)ざけ 鮭 しゃけ サーモン トラウト ます寿司 ますずし 鱒 にじます さば 鯖 まぐろ 鮪 びんちょう(?!炭) びんなが シーチキン ねぎとろ [中大赤]とろ 炙りとろ
        とろサーモン 鉄火 ツナマヨ ツナ缶 かつお がつお 鰹 おかか 削り節 削りぶし けずりぶし かつぶし 節粉 いわし 鰯 あじ 鯵 さんま 秋刀魚 ぶり 鰤 はまち かんぱち さわら 鰆 鱈 たらこ
        たら(?!す|し) (?:銀|ぎん|真|塩|干し|ひ|すけとう|すけそう|生|子持ち|蒸し)だら 明太 めんたい いくら すじこ 筋子 とびこ 数の子 かずのこ 白子 からすみ キャビア 鯛 まだい (?:真|桜|金目|きんめ|甘)だい
        たい(?=の塩|の刺|の煮|の昆布|のあら|のムニ|のカル|のポワレ|のソテー|の西京|めし|飯|茶漬|しゃぶ|かま) ひらめ びらめ 鮃 かれい がれい 鰈 えんがわ のどぐろ わかさぎ きびなご うなぎ 鰻 うな(?=玉|たま|丼|重|肝)
        ひつまぶし あなご 穴子 鱧 にしん 鰊 ほっけ ししゃも しらす じゃこ ちりめん 煮干 にぼし いりこ いかなご あゆ 鮎 鯉 鱚 きす天 すずき 鱸 かじき めばる ふぐ 河豚 あんこう 鮟鱇 あん肝
        たちうお 太刀魚 とびうお [赤銀]むつ あごだし 小肌 ばってら しめさば フカヒレ めざし 目刺 どじょう ひもの 干物 一夜干 なめろう アンチョビ サーディン フィッシュ のり弁 海苔弁 幕の内 切り干し 切干 もずく はたはた 石狩鍋 ちゃんちゃん焼 冷奴 かまぼこ 蒲鉾 ちくわ 竹輪 はんぺん さつまあげ
        さつま揚 磯辺揚 つみれ すり身 鳴門巻 なると巻 かにかま ナンプラー ニョクマム ヌクマム しょっつる 西京 粕漬 ムニエル 南蛮 あら汁 だし 出汁 豚汁 とん汁 ウスター シーザー バーニャカウダ
        ニース風 ふりかけ チャンジャ フーティウ ブンチャー
        白身フライ 白身のフライ (?<!お)にぎり(?!しめ|こぶし) おにぎり おむすび 練り物 ねりもの なまり節 鮭とば 酒盗 へしこ 鮒 鯰 田作り ごまめ 白焼 みりん干 丸干 塩焼 煮付 じゃこ天 笹かま 赤魚 舌平目 平目 細魚 いなだ わらさ さくらます ポキ ロミロミ グラブラックス
        エスカベッシュ エスカベーシュ タプナード 骨せんべい とびっこ しらこ 昆布締 昆布じめ こぶじめ 薄造り 活け造り たたき(?=を|の|丼|ポン|風) 魚醤 いしる 魚介だし 納豆 なっとう サラダ巻
        う巻 にゅうめん ふろふき 深川 バカラオ ブランダード カオパット ぶり大根
        かます(?=の|を|塩) このわた てっさ あら煮 あら炊 骨酒 タラモ タラモサラダ ブイヤベース 魚ロッケ 煮こごり とも和え かぶら蒸し うざく う雑炊 すっぽん むつの ほぐし身 切り身 中落ち カマ焼 かま焼 あぶり焼`,
      jaExact: `(?<![ァ-ヺー])タイ(?![ァ-ヺー]) (?<![ァ-ヺー])トロ(?![ァ-ヺーみり火け]) ツナ タラ ハモ サメ 鮫 キス(?=[のをやと]|天) ナルト イサキ イワナ ヤマメ カマス コハダ メバチ キハダ
        (?<![ァ-ヺー])フォー(?![ァ-ヺー])
        (?:^|[、。・「(はやとも])たい(?=[をや・、])
        (?<!ダラ)ダラ(?!ダラ|ー) まだら(?!に|な|だ|模様|の模様) [ァ-ヶ]ダイ(?!エ|ニ|ナ|ヤ|レ|ア|ス|コ|ビ) (?:サクラ|ヒメ|カラフト|姫|桜)マス (?<![ァ-ヶー])マス(?=の|を|寿|と)
        (?<![ァ-ヶー])(?:エイ|ホキ|ボラ|クエ|バサ|コイ|ソイ|フナ|アラ|ハゼ|メロ|コチ|ハタ|ムツ|アユ|イワシ|フグ|アヒ)(?![ァ-ヶー]) エイヒレ クロソイ アカハタ マハタ キジハタ ポケ(?!ッ) アイナメ アカウオ イシモチ イトヨリ イボダイ ウツボ カワハギ
        ウマヅラ ウルメ オヒョウ カサゴ ガシラ キチジ キンキ クロムツ ゲンゲ コノシロ サゴシ サヨリ シイラ シロギス タカベ チダイ ナマズ ニギス ヒラマサ ブダイ ホウボウ マトウダイ メジナ メヌケ メルルーサ ヤガラ ワラサ イナダ ティラピア パンガシウス ナイルパーチ バラマンディ
        シーバス ギンムツ キングクリップ ハラス マナガツオ タチウオ トビウオ
        [ァ-ヶ]ムツ`,
      latinMask: "cá (?:nhân|tính|thể|biệt|cược|độ), sole (?:focus|purpose|reason|source|responsibility|aim|goal)",
      // Conditional endings (食べたら, 減らしたら) unless what follows only fits the fish: 生たらを, 焼いたらの.
      jaMask: `(?:[っべしれけえいげぜてせねめびちじりぎ見出寝来似得着経煮]|茹で|でき|起き|てき|飽き|いき|生き|おき|ゆで|なで)たら(?![をがやのは]|と(?!思|い|良|よ|考)|こ|ちり|鍋|フライ|ムニエル|汁)
        もたら[すさしせそ] あたらし はたらか(?=な|せ|ず) はたら[きくけ] はたらこう(?!どん) たらふく
        さけて(?!ん|り) さける さけ(?=ま[しす]|な[いけく]|た[いほ]|れば|よう|られ) (?<=^|[。、」)?!])ただし だして をめざし(?=ま|て|た|、)
        いくら(?=でも|忙しくても|(?:食べ|飲ん|減らし|頑張っ|がんばっ|運動し|歩い)[てで]も) いくらか(?=[のはで、。]|減|少|抑|控|多|楽|増|下|上|良|高|低|軽|改|違|落)
        (?:久し|ひさし|日|週間|月|年)ぶり ブリトー ブリッ ブリオ ブリュレ アジア あじわ[いうえっ]`,
    },
    { latin: "", ja: "三杯酢 卯の花 たまご豆腐" },
  ],
  peanuts: [
    NUTS,
    {
      latin: `đậu phộng, đậu phụng, đậu phọng, đậu rang, muối đậu, lạc, muối vừng, muối mè, mè xửng, cu đơ, kẹo dồi, nộm, gỏi, nem nướng, satay, sate, sa tế, cung bảo, bò bía, bò lá lốt, cơm hến, xôi, chè,
        bún thịt nướng, bún trộn, bún bò nam bộ, miến trộn, phở trộn, mì quảng, bánh tráng, bánh bèo, bánh đúc, bánh hỏi, bánh ít, nem lụi, peanut, groundnut, pb&j, pb & j, pb and j, snickers, reese, m&m, pad thai, som tam, papaya salad,
        kung pao, gado gado, massaman, dan dan, tantanmen, goi cuon, summer roll,
        nasi lemak, mie goreng, mafe, rojak, pbj, african stew, panang, thịt nướng, hủ tiếu, mì trộn, rau trộn, chocolate bar, candy bar, kẹo`,
      ja: `落花生 ピーナ 南京豆 豆菓子 ジーマーミ 柿の種 柿ピー かきピー バターピー バタピー スニッカーズ パッタイ ソムタム ヤムウンセン 担々 担担 坦々 坦坦 タンタン 棒棒鶏 バンバンジー 宮保 ガドガド マッサマン 生春巻
        みそピー 味噌ピー 花生 豆花 ナシレマ ミーゴレン 火鍋 マフェ ゴイクン チョコクランチ サテー`,
      jaExact: "サテ",
      latinMask: "(?:liên|thất|mạch|an|hoan|khoái|cực|câu) lạc, lạc (?:quan|hậu|đề|lõng|đường|đà|loài|lối|hướng)",
    },
  ],
  tree_nuts: [
    NUTS,
    {
      latin: `điều rang, hạnh nhân, óc chó, dẻ, hồ đào, mắc ca, macca, quả hạch, thập cẩm, bánh trung thu, almond, walnut, cashew, pecan, hazelnut, filbert, pistachio, macadamia, chestnut, marron,
        mont blanc, brazil, marzipan, pesto, baklava, amaretto, frangipane, gianduja, macaron, financier, brownie, nutella, ferrero, rocher, dukkah, romesco, korma, waldorf, mooncake, annin,
        hồ trăn, bơ hạnh nhân, kẹo hạnh phúc, noisette, biscotti, dacquoise, linzer, stollen, panettone, butter chicken, biryani, carrot cake, banana bread,
        turron, turrón, torrone, florentine, bakewell, cannoli, sohan, ginkgo, muhammara, knafeh, kunafa, dubai chocolate, pistou, nougatine, frangipan`,
      ja: `アーモンド くるみ 胡桃 カシュー ピスタチオ マカダミア マカデミア ヘーゼル ペカン ピーカン 栗 甘ぐり 焼きぐり (?<!っ)くり(?=ごはん|ご飯|きんとん|おこわ|ようかん) マロン モンブラン 松の実 ぎんなん 銀杏
        マジパン ジェノベーゼ ジャンドゥ マカロン フィナンシェ フロランタン ブラウニー ヌテラ フェレロ ロシェ バクラヴァ バクラバ 月餅 杏仁 ゆべし
        ウォルナット ノワゼット ビスコッティ ダックワーズ シュトーレン パネットーネ アマレット フランジパーヌ ザマンド ロメスコ コルマ ビリヤニ バターチキン ドバイチョコ キャロットケーキ ワルドルフ 栃餅 とち餅 トチの実 かやの実 茶碗蒸 茶わん蒸 カッサータ サチャインチ バジルソース
        ヌガティーヌ (?:甘|焼き|蒸し|むき|ゆで)ぐり`,
      latinMask: "da dẻ",
      jaMask: "ピーナッツ 片栗 やりくり",
      jaExact: `(?<![ァ-ヶー])クリ(?![ァ-ヶー]) (?<![っつづらくめさたゃお])くり(?=[をのはもとやが、。・入餅]|ごはん|ご飯|おこわ|きんとん|ようかん|まんじゅう|$) (?<![ァ-ヶー])デュカ (?<![ァ-ヶー])ペスト`,
    },
    { latin: "bạch quả", ja: "" },
  ],
  milk_lactose: [
    BAKED,
    CREAMY,
    PROCESSED_MEAT,
    {
      latin: `sữa, phô mai, pho mai, phô mát, pho mát, bơ, kem, da ua, ya ua, sô cô la, socola, sôcôla, ca cao, bạc xỉu, bạc sỉu, nâu đá, cà phê muối, cà phê trứng, trân châu, sinh tố, khoai tây nghiền,
        flan, caramen, bột đạm, milk, milkshake, cheese, cheesy, yogurt, yoghurt, yaourt, butter, buttercream, buttered, buttery, buttermilk, butterscotch, margarine, cream, creamy, creamer, crème, creme,
        dairy, whey, casein, caseinate, lactose, ghee, custard, latte, cappuccino, frappuccino, flat white, cortado, affogato, mocha, macchiato, au lait, bubble tea, boba, kefir, curd, paneer,
        lassi, raita, tikka masala, korma, tandoori, gelato, parfait, sundae, soft serve, panna cotta, brulee, brûlée, ganache, frosting, chai, mozzarella, burrata, parmesan, cheddar, feta, ricotta,
        mascarpone, brie, camembert, gouda, gruyere, gruyère, emmental, halloumi, queso, tzatziki, caesar, ranch, pudding, smoothie, shake, whipped, protein powder, protein bar, chocolate, cocoa,
        fondue, risotto, toffee, caramel, mashed potato, annin, yakult, calpis, calpico, probi, vinamilk, milo, ovaltine, haagen dazs, häagen dazs, snickers,
        cà phê nâu, nâu lắc, trà thái, mì ý, skyr, quark, labneh, provolone, pecorino, gorgonzola, manchego, roquefort, stilton, raclette, comte, comté,
        havarti, edam, asiago, colby, monterey jack, pepper jack, romano, caprese, greek salad, pesto, pistou, fromage, froyo, half and half, half & half,
        hollandaise, bearnaise, béarnaise, dulce de leche, tres leches, ayran, kulfi, burfi, gulab jamun, rasgulla, ras malai, shrikhand, saag, masala,
        biryani, butter chicken, dal makhani, naan, omelet, omelette, scrambled, porridge, eggnog, mousse, bavarois, pilaf, pasta, ice pop, sherbet, bingsu,
        elote, spanakopita, greek yogurt, cottage cheese, horlicks, r-1, danone, activia, chobani, buffalo wing, mashed, scalloped, au gratin,
        blue cheese dressing,
        banana split, frappe, frappé, con leche,
        cheese[a-z]*, milky, eton mess, banoffee, kheer, malai, payasam, khoya, rabri, mishti doi, barfi, dahi, lactic, curds, float,
        vanilla, brownie, truffle, bechamel sauce, alfredo sauce, kiev, french onion soup, onion dip, ranch dip, green goddess, crema, cotija, oaxaca,
        stracciatella, tiramisu, cannoli, semifreddo, spumoni, junket, blancmange, syllabub, posset, junior mint, twix, kit kat, m&m, reese, oreo,
        sữa hạt sen, bắp rang bơ, bò né, bơ tỏi`,
      ja: `乳 ぎゅうにゅう ミルク チーズ バター マーガリン ヨーグルト ホエイ ホエー カゼイン ラクトース プロテイン クリーム ホイップ あいす(?!こーひー|てぃー|らんど|み|る|べ) ジェラート パナコッタ パンナコッタ ブリュレ
        カプチーノ フラペチーノ マキアート フラットホワイト チョコレート カスタード ババロア (?<!ス)ムース パフェ シェイク シェーク シャーベット スムージー ラッシー リゾット フォンデュ マッシュポテト マッシュドポテト 杏仁 タピオカ
        モッツァレラ パルメザン カマンベール リコッタ マスカルポーネ チェダー ゴーダ ゴルゴンゾーラ カッテージ ブッラータ ケフィア キャラメル シーザー タンドリー
        ヤクルト カルピス ピルクル ハーゲンダッツ スニッカーズ ヌテラ
        カプレーゼ ギリシャサラダ ギリシアサラダ グリークサラダ ジェノベーゼ バジルソース パニール フロマージュ 雪見だいふく スカイア クワルク ラブネ アイラン グリュイエール ペコリーノ ラクレット ミモレット ロックフォール スティルトン マンチェゴ ハルーミ ハロウミ プロヴォローネ
        パルミジャーノ グラナパダーノ エメンタール ストリングチーズ オイコス パルテノ ビヒダス ダノン ミルミル ブルガリアヨ フローズンヨ モナ王 クーリッシュ パピコ バナナジュース ミックスジュース フラッペ ミルクセーキ オムレツ スクランブルエッグ ピラフ バターライス コロッケ ムニエル
        ソテー かぼちゃスープ かぼちゃのスープ パンプキンスープ ビリヤニ コルマ ティッカ ライタ グラブジャムン ポリッジ ナチョス トレスレチェ カルーア ロイヤルミルク ピンス パッピンス ダルゴナ
        コブサラダ アフォガート ガナッシュ ミルキー ブラマンジェ ズコット 生キャラメル 生チョコ キーマ レアチーズ フロート バスク クレマカタラーナ カタラーナ シカゴピザ マルゲ トライフル ビスク バニラ ミルク粥 乳清 乳糖
        特濃 アカディ ザバス`,
      jaExact: `ラテ(?!ン|ア) モカ ココア チョコ ミロ フェタ (?:いちご|苺|イチゴ|バナナ|カフェ|コーヒー|珈琲|フルーツ|抹茶|ほうじ茶|紅茶|メロン|黒糖|キャラメル)・?オ・?ー?レ
        (?<!ス)プリン(?!体|ト|グ) ぷりん
        チャイ(?![ァ-ヶー]) (?<![ァ-ヶー])ギー(?![ァ-ヶー]) (?<![ァ-ヶー])ピノ(?![ァ-ヶー]) (?<![ァ-ヶー])コンテ(?![ァ-ヶー]) (?<![ァ-ヶー])ブリー(?![ァ-ヶー]) サンデー ジョア (?<![ァ-ヶー])マミー
        ソフト(?!ウ|ド|ボ|タ|な|に|で|コ|カ|ス)`,
      latinMask: `sữa (?:đậu nành|đậu|gạo|hạt(?! sen)|yến mạch|hạnh nhân|dừa|tắm), (?:quả|trái) bơ, bơ (?:đậu phộng|đậu phụng|lạc|hạt|ca cao),
        (?:soy|soya|oat|almond|coconut|rice|nut|cashew|plant) milk, coconut cream, (?:peanut|almond|nut|cashew|cocoa|shea) butter, cream of tartar, bean curd,
        (?:một|hai|ba|mỗi|nửa|cái|vỏ|nắp|từng|nhiều|các|những|[0-9]+) chai, chai (?:nước|bia|trà|nhựa|thủy tinh|thuỷ tinh|dầu|rượu|nhỏ|lớn|[0-9]+),
        shake (?:off|up|the habit|things up|your head|hands)`,
      jaMask: `豆乳 乳化 乳酸(?!菌) 授乳 母乳 乳がん 乳幼児 乳児 離乳 ココナッツミルク アーモンドミルク オーツミルク ライスミルク
        ピーナッツバター ピーナツバター アーモンドバター ココアバター カカオバター`,
    },
    { latin: "", ja: "コンソメ ファットスプレッド" },
  ],
  eggs: [
    BAKED,
    FRIED,
    PROCESSED_MEAT,
    {
      latin: `trứng, hột vịt, hột gà, vịt lộn, ốp la, ốp lết, lòng đỏ, lòng trắng, flan, caramen, mì tươi, mì quảng, cơm rang, cơm tấm, thịt kho, bò né, bún riêu, bún thang, kem, hoành thánh, xà lách trộn, salad nga,
        egg, eggnog, omelet, omelette, omurice, frittata, shakshuka, benedict, mayonnaise, mayo, aioli, tartar, tartare, caesar, cobb salad, nicoise, niçoise, potato salad, macaroni salad, coleslaw, slaw,
        hollandaise, meringue, marshmallow, custard, pudding, quiche, souffle, soufflé, brulee, brûlée, carbonara, ice cream, gelato, sundae, albumin, tkg, tamago, tamagoyaki, dashimaki, oyakodon,
        chawanmushi, sukiyaki, oden, zosui, hiyashi chuka, ramen, bibimbap, loco moco, gapao, hamburger, burger, meatloaf, meatball, scotch egg,
        ranch, thousand island, pad thai, nasi goreng, mie goreng, nasi lemak, spanish tortilla, tortilla espanola, tortilla española, huevos,
        hot and sour soup, champuru, piccata, bearnaise, béarnaise, remoulade, rémoulade, kewpie, tuna salad, chicken salad, mimosa salad, tuna sandwich,
        tuna mayo, scrambled, sunny side, popover, spaetzle, fettuccine, tagliatelle, fresh pasta, ravioli, tortellini, matzo ball, menemen, zabaglione,
        sabayon, lemon curd, nougat, mousse, parfait, crab stick, fish cake, sushi, bento, egg noodle, chow mein, egg foo young, kedgeree, nem, nem rán,
        xíu mại, súp cua, hủ tiếu, salad cá ngừ, bánh đa trứng, sốt trứng, mì vàng, mcmuffin, yorkshire pudding, donburi,
        burrito, kuku, tortilla de patatas, pavlova, khai jiao, khai dao, pad see ew, pad kra pao, hopper, bread pudding, spoonbread, creme caramel,
        crème caramel, fried noodle, mì xào, mì cay, mì tôm trứng, hủ tíu mì, bún chả trứng, russian salad, olivier, waldorf, croque madame,
        avgolemono, stracciatella, crab cake, fritter, latke, matzo brei, kugel, noodle kugel, breakfast sandwich, breakfast wrap, special sauce, big mac,
        burger sauce`,
      ja: `卵 玉子 たまご エッグ マヨネーズ タルタル アイオリ オランデーズ 親子丼 親子煮 他人丼 三色丼 そぼろ丼 オムレツ オムライス オムそば 目玉焼 茶碗蒸 茶わん蒸 茶碗むし 茶わんむし だし巻 だしまき 伊達巻 錦糸 天津
        [かカ]に玉 かき玉 かきたま [ニに]ラ玉 にらたま 玉とじ たまとじ うな玉 うなたま ふわたま 温玉 煮玉 味玉 半熟 月見 うずら ピータン すき焼 すきやき おでん 雑炊 おじや チャーハン 炒飯 カスタード メレンゲ マシュマロ
        ブリュレ あいす(?!こーひー|てぃー|らんど|み|る|べ) ソフトクリーム ジェラート カルボナーラ シーザー ニース風 キッシュ ハンバーグ バーガー ミートボール 肉団子 つくね はんぺん かまぼこ ちくわ 白身(?!魚|の魚|フライ|のフライ) 黄身
        らーめん つけ麺 冷麺 冷やし中華 ビビン ロコモコ ガパオ ナシゴレン チヂミ 太巻 恵方巻 ちらし寿司 ちらしずし おせち ポテトサラダ ポテサラ マカロニサラダ マカサラ コールスロー コブサラダ
        チャンプルー ピカタ サウザン パッタイ ミーゴレン ナシレマ トルティージャ フリッタータ サンラータン 酸辣 シャクシュカ 玉丼 木の葉丼 開化丼 柳川 弁当 幕の内 寿司 手巻 ミモザサラダ レムラード ベアルネーズ キューピー ツナサラダ チキンサラダ エビマヨ 厚焼 炒り豆腐 中華麺
        ちゃんぽん フェットチーネ フィットチーネ タリアテッレ 生パスタ ババロア (?<!ス)ムース パフェ ミルクセーキ エッグノッグ ケランチム ボーロ サバイヨン ポーチド ユッケ カニカマ かにかま 練り物 さつま揚 フレンチドレ ウエボス 雪見だいふく
        親子うどん 親子そば すき鍋 う巻
        のりたま カルボ 釜玉 とろ玉 肉玉 スタミナ丼 とじ丼 牛とじ とじうどん 玉うどん タコライス ブッシュドノエル スイートポテト カヌレ 台湾カステラ 巣ごもり トライフル カタラーナ サバラン スフレ 伊達 フロランタン フィッシュケーキ パヴロヴァ 生春巻 チリマヨ オーロラソース 太平燕
        明太マヨ`,
      jaExact: "マヨ オム(?!ツ|ロ|ニ) (?<!ス)プリン(?!体|ト|グ) ぷりん",
    },
    { latin: "", ja: "かわらせんべい 巻きせんべい 栗まんじゅう とうまんじゅう" },
  ],
  soy: [
    JAPANESE_DISHES,
    EAST_ASIAN_DISHES,
    PROCESSED_MEAT,
    {
      latin: `đậu, đỗ tương, đỗ nành, tương, tàu hũ, tàu hủ, tào phớ, phù trúc, phù chúc, xì dầu, tàu vị yểu, maggi, dầu hào, xá xíu, thịt kho, chao, chay, giá đỗ, bột đạm, soy, soya, soybean, soymilk, tofu, bean, legume,
        edamame, zunda, natto, tempeh, tamari, shoyu, okara, yuba, kinako, inari, inarizushi, aburaage, atsuage, agedashi, hiyayakko, dengaku, oyster sauce, kecap, lecithin, plant based, vegan,
        veggie burger, meat substitute, protein powder, protein bar,
        xào, kho, phá lấu, bò kho, vịt quay, mì ăn liền, mì gói, mì ly, mì tôm, cà ri, poke, tvp, textured protein, textured vegetable protein, textured soy,
        impossible burger, beyond burger, beyond meat, tofurky, mock meat, veggie sausage, vegetarian, adobo, ginger dressing, sesame dressing,
        asian dressing, meatball, hamburger, chocolate, curry, bean curd, tofu skin, seaweed salad, wakame salad, instant noodle, worcestershire,
        orange chicken, miso, soy milk,
        rô ti,
        veggie dog, mongolian beef, jerky, meatless, lettuce wrap, tofurkey, soyrizo, soynut, soy nut, liquid aminos, bragg, mì xào, ram mặn, rim, sườn xào,
        gà rán, bbq sauce, barbecue sauce, tonkatsu sauce, sushi`,
      ja: `大豆 だいず 豆 (?:えだ|くろ|黒|枝|煮|いり)まめ [とど]うふ 醤油 醬油 正油 しょうゆ しょう油 しょーゆ なっとう ひきわり きなこ きな粉 黄粉 おから(?!だ) ずんだ 油揚 油あげ あぶらあげ お揚げ おあげ 厚揚 厚あげ
        生揚 がんもどき がんも 湯葉 ゆば 冷奴 冷やっこ ひややっこ いなり ソイラテ ソイジョイ テンペ 甜麺醤 レシチン プロテイン せんべい 煎餅 おかき 柿の種 オイスターソース 焼きおにぎり チャーハン 炒飯 中華炒め 野菜炒め ステーキソース
        冷や奴 もろきゅう もろみ 呉汁 いり鶏 炒り鶏 ぬか漬 漬物 金山寺 八丁 カオマンガイ カオソーイ パッシーイウ アドボ サラダチキン カレー シチュー ハヤシ ハンバーグ ミートボール 肉団子 つくね チョコレート ソイミート 代替肉 インスタント カップ麺 カップヌードル 腐乳 味付け海苔
        わかめサラダ 海藻サラダ 中濃 とんかつソース
        ジンギスカン 手羽先 切り干し 切干 なます バター醤油 照焼 ふろふき つくだ煮 肉豆腐 ジャーキー 生湯葉 腐竹 代替チーズ 甘酢`,
      jaExact: `ソイ (?<![かあがも])たまり(?!ま|やす|すぎ)
        チョコ`,
      latinMask: `đậu (?:bắp|phộng|phụng|phọng|xanh|đỏ|đen|trắng|que|ve|cô ve|cove|hà lan|lăng|gà|đũa|ván|ngự|rồng|khấu),
        (?<!nước |đậu |đỗ )tương (?:đương|đối|lai|tự|ứng|tác|quan|phản|trợ|xứng|hợp|thích|đồng),
        (?:coffee|green|kidney|black|red|white|pinto|adzuki|azuki|mung|string|broad|fava|cocoa|vanilla) bean(?!s? sauce|s? paste)`,
      jaMask: "小豆 コーヒー豆 豆苗 豆知識",
    },
    SOY_SAUCE_FOODS,
    { latin: "doubanjiang", ja: "うぐいすもち" },
  ],
  sesame: [
    EAST_ASIAN_DISHES,
    {
      latin: `mè, vừng, loại hạt, bánh rán, bánh cam, bánh đa, bánh tráng, bánh tiêu, sesame, tahini, hummus, houmous, halva, halvah, falafel, dukkah, goma[a-z]*, furikake, shichimi, shabu shabu,
        hiyashi chuka, tantanmen, bagel, hamburger, burger,
        mè đen, gỏi, nộm, xôi, chè trôi nước, bánh trôi, bánh trung thu, bánh dày, bún trộn, baba ganoush, baba ghanoush, baba ganouj, za['’]atar, zaatar,
        simit, lavash, breadstick, grissini, bun, burger bun, poke, granola, seaweed salad, wakame salad, mole sauce, mole poblano, sushi roll,
        california roll, sushi, teriyaki, yakiniku, ramen, kinpira, muhammara, everything seasoning, multigrain, seeded, crispbread, gyudon, shawarma, kebab,
        pita, benne`,
      ja: `ごま 胡麻 芝麻 セサミ タヒニ タヒーニ フムス ハルヴァ ファラフェル 大学芋 大学いも 韓国のり 韓国海苔 しゃぶしゃぶ 七味 いなり ラー油 赤飯 ふりかけ 冷麺 バーガー バンズ ベーグル
        冷しゃぶ 豚しゃぶ しゃぶ ババガヌーシュ ババガヌージュ ザータル フンムス ホムス きんぴら 金平 和え 焼肉 焼き肉 やきにく おはぎ ぼたもち かりんとう せんべい 煎餅 あんパン ポキ らーめん つけ麺 太巻 手巻 高菜 塩昆布 野沢菜 ねぎ塩 グラノーラ シリアルバー ミックスシード
        和風ドレ わかめサラダ 海藻サラダ グリッシーニ ピタパン ケバブ シャワルマ ひじき おこわ サムゲタン`,
      // The ご of たまご and the ま of また after it read as ごま.
      jaMask: "(?:たま|りん|いち|だん)ご ごまか[さしすせそ]",
      jaExact: `ポケ(?!ッ) (?<![ァ-ヶー])デュカ (?<![ァ-ヶー])ピタ(?![ァ-ヶー])`,
    },
    { latin: "rayu", ja: "昆布のつくだ煮" },
  ],
  buckwheat: [
    {
      latin: `kiều mạch, tam giác mạch, mạch ba góc, mì lạnh, [a-z]*soba[a-z]*, tenzaru, kamonanban, kamo nanban, buckwheat, kasha, blini, galette, naengmyeon,
        makguksu, memil, pizzoccheri, blintz, toshikoshi, juwari, crepe bretonne`,
      ja: `そば 蕎 韃靼 ガレット 冷麺 天ざる 天せいろ せいろ 鴨南蛮 更科 緑のたぬき
        十割 二八 マッククス ブリニ ブリヌイ ピッツォッケリ`,
      latinMask: "yaki soba",
      jaMask: `${BESIDE} 焼きそば 焼そば やきそば 焼きソバ 焼ソバ やきソバ ヤキソバ 中華そば`,
    },
  ],
};
