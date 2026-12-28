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
    except: [
      [/＞ パイ /, "flour and fat"],
    ],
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
      [/ラーメンスープ|なべつゆ/, "pork, chicken and soy sauce as often as fish"],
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
      [/コーンスナック|ポテトチップス/, "maize or potato"],
      [/青菜の白和え|ごま和え|酢みそ和え|紅白なます|とん汁|ナムル/, "vegetables; the dressing has at most a drop of soy sauce"],
      [/えびピラフ/, "rice"],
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

  it.each(Object.entries(NOT_IN_HEADING))("sees in food %s what its heading does not say", (code, labels) => {
    const { foodName } = foods.find((food) => food.code === code)!;
    expect(labels.filter((label) => findAllergens(foodName, [label]).length === 0)).toEqual([]);
  });

  it.each([
    ["Quả bơ (アボカド)", "Milk or lactose"], ["Dưa hấu đỏ (すいか 赤肉・生)", "Shellfish"],
    ["Dứa tươi (パイナップル 生)", "Wheat or gluten"], ["Nước cốt dừa (ココナッツミルク)", "Tree nuts"],
    ["Cơm trắng (ごはん 精白米)", "Wheat or gluten"], ["Khoai tây chiên bỏ vỏ (フライドポテト 皮なし・生から揚げたもの)", "Wheat or gluten"],
    ["Đu đủ chín (パパイア 完熟・生)", "Wheat or gluten"], ["Bơ lạc", "Milk or lactose"], ["Mạch nha (水あめ)", "Wheat or gluten"], ["Cà rốt bỏ vỏ sống (にんじん 皮なし・生)", "Fish"],
  ])("leaves %s to a person who avoids %s", (foodName, label) => {
    expect(findAllergens(foodName, [label])).toEqual([]);
  });
});
