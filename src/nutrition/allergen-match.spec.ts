import { MEXT_FOODS, toFoodRow } from "../meal-planning/mext-foods/mext-foods";
import { findAllergens } from "./allergen-match";

describe("findAllergens", () => {
  it.each([
    ["Trứng gà", ["Eggs"], ["Eggs"]],
    ["Trứng gà", [" eggs "], [" eggs "]],
    ["Trứng gà".normalize("NFD"), ["Eggs"], ["Eggs"]],
    ["Cá hồi", ["Fish"], ["Fish"]],
    ["Cà chua", ["Fish"], []],
    ["Cám gạo", ["Fish"], []],
    ["Sữa chua", ["Milk or lactose"], ["Milk or lactose"]],
    ["Peanut butter", ["Peanuts"], ["Peanuts"]],
    ["Trứng vịt", ["Trứng"], ["Trứng"]],
    ["Thịt heo", ["Eggs", "Fish"], []],
    ["Nuts, almonds", ["Tree nuts"], ["Tree nuts"]],
    ["Prawns", ["Shellfish"], ["Shellfish"]],
    ["Soybeans, mature seeds", ["Soy"], ["Soy"]],
    ["Ice creams, vanilla", ["Milk or lactose"], ["Milk or lactose"]],
    ["Nước mắm", ["Fish"], ["Fish"]],
    ["Bánh mì", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Catfish, cooked", ["Fish"], ["Fish"]],
    ["Sardines, canned", ["Fish"], ["Fish"]],
    ["Nuts, mixed nuts", ["Tree nuts"], ["Tree nuts"]],
    ["Nuts, macadamia", ["Tree nuts"], ["Tree nuts"]],
    ["Buttermilk", ["Milk or lactose"], ["Milk or lactose"]],
    ["Kem vani", ["Milk or lactose"], ["Milk or lactose"]],
    ["Spaghetti, cooked", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Barley, pearled", ["Wheat or gluten"], ["Wheat or gluten"]],
    ["Soymilk, original", ["Soy"], ["Soy"]],
    ["Mollusks, scallop", ["Shellfish"], ["Shellfish"]],
    ["Eggplant", ["Eggs"], []],
    ["Mì soba", ["Buckwheat (soba)"], ["Buckwheat (soba)"]],
    ["Yakisoba", ["Buckwheat (soba)"], []],
    ["Xúc xích nướng", ["Eggs", "Milk or lactose", "Soy", "Fish"], ["Eggs", "Milk or lactose", "Soy"]],
    ["Thanh cua", ["Fish", "Shellfish", "Eggs"], ["Fish", "Shellfish", "Eggs"]],
    ["ちくわ", ["Fish", "Eggs", "Wheat or gluten"], ["Fish", "Eggs", "Wheat or gluten"]],
    ["ちくわぶ", ["Fish", "Eggs", "Milk or lactose", "Soy", "Wheat or gluten"], ["Wheat or gluten"]],
    ["チクワブ", ["Fish", "Wheat or gluten"], ["Wheat or gluten"]],
  ])("%s with %j -> %j", (food, allergies, expected) => {
    expect(findAllergens(food, allergies)).toEqual(expected);
  });
});

/**
 * The recipe maker takes foods out by their names, so the names of the food table must give the allergen away. Judged by
 * the heading of the table (`01 こむぎ ［パン類］ …`, with the number of the group in front) and by what a food of that kind
 * is always made of, not by our own names. A group or a kind counts as a whole; what is free of the allergen is named.
 */
type Expected = { label: string; holds: RegExp; except?: [RegExp, reason: string][] };

/** Kinds of food that are made with soy sauce, which is brewed from soybeans and wheat. */
const SOY_SAUCE =
  "しょうゆ|甘辛せんべい|米菓 あられ|みたらし|つくだ煮|かば焼|角煮|みりん干し|10 .*(甘露煮|あめ煮)|味付け(缶詰|瓶詰|開き|のり)|" +
  "缶詰 味付け|塩昆布|福神漬|焼き鳥|焼き肉|焼き豚|ジャーキー|めんつゆ|おでん用|すまし汁|ふりかけ|オイスターソース|マーボー|麻婆|テンメンジャン|冷やし中華|" +
  "中華風合わせ酢|[二三]杯酢|ごまだれ|和風ドレッシング|ごまドレッシング|焼きおにぎり|松前漬|卯の花|親子丼|牛飯|切り干し大根の煮物|きんぴら|いため煮|筑前煮|" +
  "肉じゃが|南蛮漬|酢豚|八宝菜|チャーハン|中華ちまき|つくね|ぎょうざ$|しゅうまい$|肉まん";
/** Coated in flour, egg and breadcrumbs. */
const BREADED = "とんかつ|^1[018] .*(フライ|メンチカツ)|コロッケ";

const EXPECTED: Expected[] = [
  {
    label: "Eggs",
    holds: new RegExp("^12 |マヨネーズ|サウザン|黄身酢|ふりかけ たまご|だて巻|15 .* はんぺん|＜水産練り製品＞ はんぺん|カステラ|タルト|カスタード|クリームパン|メロンパン|" +
      "シュークリーム|ケーキ|ワッフル|ドーナッツ|デニッシュ|ババロア|どら焼|今川焼|ボーロ|くりまんじゅう|とうまんじゅう|かわらせんべい|巻きせんべい|サブレ|" +
      `ソフトビスケット|クッキー|親子丼|お好み焼き$|ハンバーグ|天ぷら|${BREADED}`),
  },
  {
    label: "Milk or lactose",
    holds: /^13 |バター|マーガリン|ファットスプレッド|クリーム|チョコ|ミルク|牛乳|乳成分|チーズ|グラタン|ホワイトソース|シチュー|ケーキ|クロワッサン|ロールパン|リッチタイプ|メロンパン|デニッシュ|パイ( |$)|リーフパイ|タルト （洋菓子）|ワッフル|ドーナッツ|ウエハース|サブレ|ビスケット |クッキー|カスタード|ババロア|キャラメル|固形ブイヨン|ハンバーグ/,
    except: [
      [/^07 .*ココナッツミルク/, "coconut"],
    ],
  },
  { label: "Peanuts", holds: /らっかせい|落花生|おのろけ豆|ブリットル/ },
  {
    label: "Tree nuts",
    holds: /^05 |くるみ|アーモンド|ロシアケーキ|マロン|くりまんじゅう|ゆべし/,
    except: [
      [/らっかせい/, "a legume, has its own allergy"],
      [/ごま /, "a seed, has its own allergy"],
      [/あさ|あまに|えごま|かぼちゃ|けし|すいか|チアシード|ひまわり|はす/, "a seed"],
      [/ひし/, "a water plant"],
      [/ココナッツ/, "the fruit of a palm"],
    ],
  },
  {
    label: "Fish",
    holds: /^10 ＜(魚類|水産練り製品)＞|魚醤油|だし(類） (?!めんつゆ)|し |$)|かつお|煮干しだし|めんつゆ|おでん用|顆粒和風だし|すまし汁|即席みそ|とん汁|ふりかけ|お茶漬け|キムチ|三杯酢|豆腐竹輪|白身フライ|アジ|松前漬|お好み焼き$|親子丼|牛飯|卯の花|切り干し大根の煮物|たまご豆腐|たらのあぶら/,
    except: [
      [/鶏がらだし|中華だし|洋風だし|固形ブイヨン/, "made from meat and vegetables"],
    ],
  },
  {
    label: "Shellfish",
    holds: /^10 ＜(貝類|えび・かに類|いか・たこ類|その他)＞|えび|エビ|カニ|かに|いかフライ|かきフライ|オイスターソース|いしり|キムチ|八宝菜|松前漬|お好み焼き$/,
    except: [[/くらげ|なまこ|ほや|うに/, "neither a crustacean nor a mollusc"]],
  },
  {
    label: "Soy",
    holds: new RegExp(`だいず|大豆|豆腐|みそ|トウバンジャン|ずんだ|うぐいすもち|ごかぼう|みしま豆|ひなあられ 関東風|白和え|とん汁|五平もち|${SOY_SAUCE}`),
  },
  {
    label: "Wheat or gluten",
    holds: new RegExp("^0[1] |^15 |^18 |麦|ビール|発泡酒|穀物酢|金山寺みそ|ひしおみそ|即席めん|ルウ|デミグラス|ミートソース|ホワイトソース|固形ブイヨン|焼きそば|天ぷら|" +
      `から揚げ|ナゲット|いかあられ|ラーメン|${BREADED}|${SOY_SAUCE}`),
    except: [
      [/還元麦芽糖/, "a sugar made from starch"],
      [/^01 (アマランサス|あわ|きび|ひえ|もろこし|はとむぎ|キヌア|とうもろこし (?!コーンフレーク))/, "another grain"],
      [/^01 こめ (?!.*(焼きおにぎり|米粉パン))/, "rice"],
      [/^01 そば そば(粉|米)/, "buckwheat alone, without the wheat of the noodles"],
      [/甘納豆|八つ橋|ういろう|うぐいすもち|かしわもち|かのこ|かるかん|きび団子|ぎゅうひ|きりざんしょ|草もち|くし団子 あん|桜もち 関西風|大福もち|＞ ちまき|ねりきり|くずまんじゅう|もなか|ゆべし|練りようかん|水ようかん|くずもち 関西風|五平もち|笹だんご|ずんだ|しるこ/,
        "rice, beans, yam or kudzu starch"],
      [/きんぎょく糖|あめ玉|芋かりんとう|おこし|おのろけ豆|ごかぼう|しおがま|ひなあられ|揚げせんべい|ボーロ 小粒|みしま豆|らくがん (らくがん|もろこし)/, "rice, beans, potato and sugar"],
      [/＜(キャンデー|チューインガム|果実菓子)類＞|ゼリー|寒天|ババロア|プリン|チョコレートクリーム|(ホワイト|ミルク|スイート|アーモンド)チョコレート/,
        "sugar, milk, fruit or cocoa"],
    ],
  },
  { label: "Sesame", holds: /ごま(?!め)|ラー油|ナムル|中華風合わせ酢|冷やし中華|焼き肉|ふりかけ/, except: [[/えごま/, "perilla, another plant"], [/ごまさば/, "a mackerel"]] },
  { label: "Buckwheat (soba)", holds: /^01 そば |そばボーロ/ },
];

/** What only the notes or the figures of the table show, so that the name has to say it. */
const NOT_IN_HEADING: Record<string, string[]> = {
  "01112": ["Soy", "Wheat or gluten"], // yaki onigiri: soy sauce
  "01130": ["Buckwheat (soba)", "Wheat or gluten"],
  "01197": ["Buckwheat (soba)", "Wheat or gluten"],
  "13016": ["Milk or lactose"], // creams of vegetable fat with milk protein
  "13019": ["Milk or lactose"],
  "13022": ["Milk or lactose"],
  "13024": ["Milk or lactose"],
  "13049": ["Milk or lactose"], // sherbet
  "15020": ["Tree nuts", "Sesame", "Wheat or gluten"], // mooncake
};

/**
 * Products as a Japanese shop sells them: what their usual makers put in, also in small amounts. Judged by the heading, as
 * above. The letters are the ones of `LETTERS`.
 */
const LETTERS: Record<string, string> = {
  E: "Eggs", M: "Milk or lactose", F: "Fish", H: "Shellfish", S: "Soy", W: "Wheat or gluten", G: "Sesame", B: "Buckwheat (soba)", P: "Peanuts", N: "Tree nuts",
};
const PRODUCTS: [holds: RegExp, letters: string][] = [
  [/即席(中華めん|カップめん).*(含むもの|残したもの)|油揚げ味付け|ラーメンスープ/, "EMFHSWG"],
  [/焼きそば/, "FHSW"],
  [/ ［中華めん類］ .*中華めん/, "ESW"],
  [/冷めん/, "BW"], [/生パスタ/, "EW"],
  [/ハム|ソーセージ(?!.*魚肉)|ベーコン|ランチョンミート|コンビーフ|スモークタン|スモークレバー|レバーペースト|ローストビーフ|焼き豚|つくね|ミートボール/, "EMS"],
  [/かまぼこ|焼き竹輪|さつま揚げ|なると|はんぺん|つみれ|だて巻|魚肉(ハム|ソーセージ)|豆腐竹輪/, "EMFSW"],
  [/かに風味かまぼこ/, "H"],
  [/とんかつ|^1[018] .*(フライ( |$)|メンチカツ)|コロッケ|［パン粉］|パン粉/, "EMSW"],
  [/から揚げ( |$)|から揚げ粉|ナゲット|ハンバーグ/, "EMSW"],
  [/ぎょうざ$|肉まん|あんまん|チャーハン/, "EMSWG"],
  [/春巻き( |$)|しゅうまい$|中華ちまき/, "EMHSWG"],
  [/酢豚/, "ESWG"], [/八宝菜|エビチリ|えびチリ/, "EHSWG"], [/マーボー|麻婆/, "SWG"], [/トウバンジャン/, "SW"],
  [/中華だし|鶏がらだし/, "MSWG"], [/洋風だし|固形ブイヨン|顆粒和風だし|顆粒おでん用/, "MSW"],
  [/カレー(?!粉)/, "MSWGPN"], [/カレーパン/, "E"], [/ハヤシルウ|シチュー|デミグラス|ミートソース|ホワイトソース|クリームスープ|ピラフ/, "MSW"], [/グラタン/, "EMSW"],
  [/マヨネーズ/, "ES"], [/フレンチドレッシング|サウザン/, "EMS"], [/ごまドレッシング/, "ESWG"], [/ごまだれ/, "SWGP"], [/和風ドレッシング/, "FSWG"],
  [/ウスターソース( |$)/, "FSW"], [/中濃ソース|濃厚ソース/, "SW"], [/お好み焼き/, "EMFHSW"], [/ふりかけ/, "EMFSWG"], [/お茶漬け|三杯酢|ぽん酢|なべつゆ/, "FSW"],
  [/マーガリン|ファットスプレッド/, "MS"], [/ショートニング|調合油|大豆油|油漬 フレーク/, "S"],
  [/ごま酢|ごま和え/, "FSWG"], [/白和え/, "FSWG"], [/酢みそ和え|なます|即席みそ|とん汁/, "FSW"], [/ナムル/, "SWG"],
  [/きんぴら/, "FSWG"], [/煮物類|いため煮|筑前煮|肉じゃが|厚焼|だし巻|たまご豆腐/, "FSW"], [/厚焼|だし巻|たまご豆腐/, "E"],
  [/キムチ/, "FHSWG"], [/調味漬|野沢菜漬 調味|のざわな 調味漬|たくあん|塩押しだいこん漬|干しだいこん漬/, "FSW"], [/たかな漬|しば漬|からし漬|ザーサイ|べったら漬|めんま/, "SW"],
  [/味付けのり/, "FHSW"], [/塩辛|からしめんたいこ|イクラ|すじこ|調味干し|いか.*(くん製|切りいか)|はちの子/, "SW"],
  [/^12 .*甘煮|あぶらあげ 甘煮|油揚げ 甘煮|寺納豆/, "SW"], [/がんもどき/, "EG"],
  [/＜菓子パン類＞|＜ケーキ・ペストリー類＞(?! シュークリーム$)|＜ビスケット類＞ (?!クラッカー|プレッツェル)/, "EMSW"], [/クラッカー|プレッツェル/, "MSW"],
  [/カステラ|どら焼|今川焼|くりまんじゅう|とうまんじゅう|ボーロ|かわらせんべい|巻きせんべい|月餅|げっぺい|タルト （和菓子）|ホットケーキ/, "EMSW"],
  [/ ［パン類］ (?!かやき)/, "MSW"], [/ピザ/, "MSW"],
  [/チョコレート|キャラメル|バタースコッチ|ミルクココア/, "MS"], [/アイスクリーム類|ソフトクリーム|シャーベット/, "EMS"],
  [/ホイップクリーム|コーヒーホワイトナー|植物性脂肪/, "MS"],
  [/ポテトチップス|コーンスナック|コーンフレーク/, "MSW"], [/小麦粉あられ/, "MHSW"], [/ポップコーン/, "MS"], [/マシュマロ/, "ES"], [/ラムネ/, "M"], [/ゼリー コーヒー|にんじん.*グラッセ/, "M"],
  [/米菓 あられ|ひなあられ/, "HSWG"], [/甘辛せんべい|しょうゆせんべい|揚げせんべい/, "SW"], [/＜和干菓子類＞ おこし/, "PG"], [/八つ橋|草もち|くずもち/, "S"], [/ういろう/, "W"],
  [/かるかん/, "E"], [/ちゃつう/, "WG"], [/松風|＞ かりんとう/, "SWG"], [/おのろけ豆/, "PSW"], [/ゆべし/, "NSW"], [/五平もち/, "SWGN"], [/中華風クッキー/, "N"], [/赤飯/, "G"],
  [/ピーナッツバター/, "PS"], [/黒酢/, "W"],
];

describe("findAllergens on the MEXT foods", () => {
  const foods = MEXT_FOODS.map((food) => ({ code: food.code, heading: `${food.group} ${food.original}`, foodName: toFoodRow(food).foodName }));

  it.each(EXPECTED)("sees $label in every food of a kind that has it", ({ label, holds, except = [] }) => {
    const missed = foods.filter(({ heading, foodName }) =>
      holds.test(heading) && !except.some(([free]) => free.test(heading)) && findAllergens(foodName, [label]).length === 0);
    expect(missed).toEqual([]);
    // An exception that nothing needs would hide the next food of its kind.
    const needed = ([free]: [RegExp, string]) => foods.some(({ heading, foodName }) =>
      holds.test(heading) && free.test(heading) && findAllergens(foodName, [label]).length === 0);
    expect(except.filter((exception) => !needed(exception))).toEqual([]);
  });

  it.each(PRODUCTS)("sees in %s what the usual product can have in it: %s", (holds, letters) => {
    const found = foods.filter(({ heading }) => holds.test(heading));
    expect(found).not.toEqual([]);
    const missed = found.map(({ foodName }) => ({ foodName, missing: [...letters].filter((c) => findAllergens(foodName, [LETTERS[c]]).length === 0).join("") }));
    expect(missed.filter(({ missing }) => missing)).toEqual([]);
  });

  it.each(Object.entries(NOT_IN_HEADING))("sees in food %s what its heading does not say", (code, labels) => {
    const { foodName } = foods.find((food) => food.code === code)!;
    expect(labels.filter((label) => findAllergens(foodName, [label]).length === 0)).toEqual([]);
  });

  it.each([
    ["Bột mì số 13 làm bánh mì (強力粉 1等)", "Milk or lactose"], ["Men bánh mì khô (ドライイースト)", "Soy"], ["Bánh tráng (ライスペーパー 生春巻きの皮)", "Shellfish"],
    ["Cải bẹ takana tươi (高菜 生)", "Soy"], ["Bột cà ri (カレー粉)", "Milk or lactose"], ["Cá ngừ đóng hộp ngâm nước (ツナ缶 水煮・ライト)", "Soy"],
    ["Quả bơ (アボカド)", "Milk or lactose"], ["Dưa hấu đỏ (すいか 赤肉・生)", "Shellfish"],
    ["Dứa tươi (パイナップル 生)", "Wheat or gluten"], ["Nước cốt dừa (ココナッツミルク)", "Tree nuts"],
    ["Cơm trắng (ごはん 精白米)", "Wheat or gluten"], ["Khoai tây chiên bỏ vỏ (フライドポテト 皮なし・生から揚げたもの)", "Wheat or gluten"],
    ["Đu đủ chín (パパイア 完熟・生)", "Wheat or gluten"], ["Bơ lạc", "Milk or lactose"], ["Mạch nha (水あめ)", "Wheat or gluten"], ["Cà rốt bỏ vỏ sống (にんじん 皮なし・生)", "Fish"],
  ])("leaves %s to a person who avoids %s", (foodName, label) => {
    expect(findAllergens(foodName, [label])).toEqual([]);
  });
});
