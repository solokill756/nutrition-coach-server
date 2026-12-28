import type { CheckWords } from "./advice-check-words";
import { jaPattern, latinPattern, matcher, type Text, toText } from "./advice-text";
import { mentionsAllergen } from "./allergy-words";
import type { AdviceData, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic } from "./types";

type FoodKind = "riceBowl" | "instantNoodles" | "milk" | "inBroth";

/** One reviewed way to act on a topic, in English for the AI: the kinds of food or the moment it is for, then what to do. */
export type Way = {
  text: string;
  /**
   * What a sentence must say to be this way: one of the words of every group. Patterns, written like those in
   * advice-check-words. Generous in wording, strict in meaning.
   */
  says: Record<AdviceLanguage, string[]>;
  /** The only kind of food it makes sense for, checked by the app. */
  only?: FoodKind;
  /** A kind of food it makes no sense for, checked by the app. */
  except?: FoodKind;
  /** Compares two labels, which no other advice may do. */
  comparesLabels?: true;
  /** Eating less of the food itself, not of its salt or fat. */
  less?: true;
  /** Fruit has potassium, which a doctor may limit for a person with a condition. */
  fruit?: true;
  weighIn?: true;
  /** A fall on the stairs does more harm with age. */
  stairs?: true;
};

const r = String.raw;
const MAX_STAIRS_AGE = 64;

// ---- Kinds of food

const VI_MILK_CUP = "một|ly|cốc|hộp|chai|bịch";
const VI_PLAIN_MILK = "nguyên (?:kem|chất)|(?:tiệt|thanh) trùng|(?:có|không|ít) đường|nóng|lạnh|ấm|nhật(?: bản)?|100%";
const VI_MILK_SIZE = r`\p{N}+(?:[.,]\p{N}+)? ?(?:ml|l|lít)?|${VI_MILK_CUP}`;
/** A brand in plain letters, or one of the known ones with accents. The words of `not` are still left out. */
const VI_MILK_BRAND = "mộc châu|ba vì|đà lạt|long thành|cô gái hà lan|[a-z]+(?: [a-z]+){0,2}";

/** `is` a food of this kind, unless the name also has a word of `not`. */
const KINDS: Record<FoodKind, { is: CheckWords; not: CheckWords }> = {
  riceBowl: {
    is: {
      latin: [
        "gyu{1,2}don", "katsudon", "oyakodon", "butadon", "donburi", "cơm (?:thịt )?bò (?:kiểu )?nhật", "cơm (?:tô|bát)",
        "(?:beef|pork|chicken|cutlet|katsu|tempura) (?:cutlet )?(?:and (?:egg|onion) )?(?:rice )?bowls?",
      ],
      ja: ["牛(?:丼|めし|飯)", "(?:カツ|かつ|親子|天|豚|他人)丼"],
    },
    not: { latin: ["noodles?", "soup", "salad", "onigiri", "rice balls?"], ja: ["丼風", "おにぎり", "うどん", "そば", "の具"] },
  },
  instantNoodles: {
    is: {
      latin: [
        "mì (?:ly|gói|cốc|ăn liền)", "(?:mì )?hảo hảo",
        // "Mì tôm" is any instant noodle, but with real shrimp or lobster it is not.
        "mì tôm(?! (?:hùm|tươi|sú|thẻ|càng|đất|sông|biển|nõn))", "(?:phở|bún|miến|hủ tiếu) (?:ly|gói|ăn liền)",
        r`(?:cup|instant|pot|packet) (?:of )?(?:\p{L}+ )?(?:noodles?|ramen|udon|soba|pho)`,
      ],
      ja: [
        "カップ(?:麺|めん|ラーメン|らーめん|ヌードル|そば|うどん|焼き?そば|やきそば)",
        "(?:即席|インスタント)(?:麺|めん|ラーメン|ヌードル|そば|うどん|焼き?そば|フォー)", "袋(?:麺|めん|ラーメン)", "チキンラーメン",
        "どん兵衛", "赤いきつね", "緑のたぬき", "サッポロ一番",
      ],
    },
    not: { latin: [], ja: [] },
  },
  // Generous: a food that is taken for one only misses a way.
  inBroth: {
    is: {
      latin: [
        "(?<!(?:cải|rau) )canh", "(?:s[úu]p|xúp)(?! lơ)", "lẩu", "cháo", "phở", "bún", "miến", "hủ (?:tiếu|tíu)", "mì nước", "bánh đa",
        "vằn thắn", "hoành thánh", "bò kho", "hầm", "tần",
        "soups?", "stews?", "broth", "hot ?pots?", "porridge", "congee", "chowder", "bisque", "minestrone", "shabu[ -]?shabu", "sukiyaki",
        "oden", "pho", "ramen", "udon", "soba",
      ],
      ja: [
        "汁", "みそしる", "吸い?物", "雑煮", "スープ", "ポタージュ", "チャウダー", "ポトフ", "シチュー", "鍋", "おでん", "しゃぶ", "すき焼き", "すきやき", "水炊き", "チゲ",
        "雑炊", "粥", "おかゆ", "ちゃんぽん", "[担坦][々担坦]麺", "ラーメン", "らーめん", "うどん", "そば", "フォー",
      ],
    },
    not: { latin: [], ja: [] },
  },
  milk: {
    is: {
      // The whole name: "sữa" is also the start of many sweet drinks.
      latin: [
        r`^(?:(?:\p{N}+|${VI_MILK_CUP}) )*sữa(?:(?: tươi| bò)*| tươi(?:,? (?:${VI_PLAIN_MILK}))*,? (?:${VI_MILK_BRAND}))`
          + `(?:,? (?:${VI_PLAIN_MILK}))*(?:,? (?:${VI_MILK_SIZE}))*$`,
        r`milk(?=$|,? (?:\p{N}|ml|carton|glass|cup))`,
      ],
      ja: [r`牛乳(?=$|\p{N}|コップ|一杯|パック)`, "^ミルク$"],
    },
    // Other drinks and dishes, and milk that already is low in fat.
    not: {
      latin: [
        "sữa (?:chua|đặc|đậu|hạt|hạnh|dừa|yến|gạo|bắp|ngô|mè|ong|bột|công thức|lắc|gầy)", "(?:ít|tách|không) béo",
        "mẹ", "bé", "trẻ", "ensure", "trân châu", "đường đen", "trái cây", "hoa quả", "óc chó", "trứng", "ngũ cốc", "(?<!nguyên )kem", "caramel", "khoai", "cam", "vani", "oreo", "pudding",
        "breast", "human", "mother's", "bab(?:y|ies)", "infants?", "toddlers?", "formula", "cereal", "boba", "brown sugar", "honey", "vanilla", "walnut",
        "trà", "cà phê", "ca cao", "socola", "sô cô la", "chocolate", "milo", "dâu", "chuối", "bánh", "với", "và",
        "soya?", "almond", "oat", "coconut", "rice", "nut", "cashew", "hazelnut", "pea", "strawberry", "banana", "coffee", "latte", "tea",
        "matcha", "condensed", "evaporated", "powdered", "malted", "skim(?:med)?", "(?:low|reduced|non) ?fat", "nonfat", "fat free", "half",
        "with", "and",
      ],
      ja: [
        "コーヒー", "珈琲", "カフェ", "いちご", "イチゴ", "苺", "バナナ", "フルーツ", "チョコ", "ココア", "抹茶", "紅茶", "ティー", "豆乳", "低脂肪",
        "無脂肪", "[とや]牛乳", "母乳", "粉ミルク", "育児", "赤ちゃん", "ベビー", "乳児", "シリアル", "タピオカ", "黒糖", "はちみつ", "キャラメル",
      ],
    },
  },
};

const kindMatchers = Object.fromEntries(
  Object.entries(KINDS).map(([kind, { is, not }]) => [kind, { is: matcher(is), not: matcher(not) }]),
) as Record<FoodKind, Record<"is" | "not", (text: Text) => boolean>>;

/** Whether the way makes sense for the food. Looks at every name of the food, since one dish may be logged in any language. */
export function fitsFood({ only, except }: Way, { name }: AdviceFood): boolean {
  if (!only && !except) return true;
  const names = Object.values(name).map((text) => toText(text.normalize("NFKC")));
  const isOf = (kind: FoodKind) => names.some(kindMatchers[kind].is) && !names.some(kindMatchers[kind].not);
  return (!only || isOf(only)) && !(except && isOf(except));
}

// ---- The words of the ways

/** Doing something, and not being told not to. */
const viDo = (words: string) => `(?<!(?:đừng|không|chớ|tránh|chẳng|chưa|khỏi) (?:(?:nên|cần|phải|được|bao giờ) )?)(?:${words})`;
const enDo = (words: string) => `(?<!(?:don't|do not|never|not|not to|no need to|avoid|without|instead of|rather than|stop) )(?:${words})`;

const VI_CHOOSE = viDo("chọn|mua|lấy|gọi|đổi|thay|thử|tìm|đặt|dùng|làm");
const JA_CHOOSE = "選(?!ば(?:ず|な))|買(?!わ(?:ず|な))|購入|頼|注文|変え|替え|換え|切り替え|代わ|かわ|探|試|に(?:する|し(?!な))";
const EN_CHOOSE = enDo("take|choose|choosing|pick|buy|buying|order|ordering|get|try|have|look for|go for|opt for|select|switch|swap|make it");
const VI_ASK = viDo("nói|xin|gọi|yêu cầu|nhờ|dặn|bảo|đặt|nhắn|chọn");
const JA_ASK = "頼|注文|伝え|言|お願い|選";
const EN_ASK = enDo("ask|asking|say|request|tell|order|choose|get");

const VI_VEGETABLES = "rau|rau củ|củ quả|nấm|salad";
const JA_VEGETABLES = "野菜|サラダ|きのこ|青菜|海藻";
const EN_VEGETABLES = "vegetables?|veggies|veg|greens|salad|mushrooms";
const VI_LESS_SALTY = "thấp|ít (?:muối|mặn|hơn)|nhạt|giảm muối";
const JA_LESS_SALTY = "低(?:い|め|く)|少な|控えめ|減塩";
const EN_LESS_SALTY = "lower|less|lowest|least|low|reduced";
const VI_LEAVE = viDo("để lại|chừa|bỏ lại|để (?:riêng|thừa|dư|nguyên)|bỏ (?:bớt|phần|riêng|ra|qua)|gạt");
const VI_BROTH = "(?:nước (?:dùng|lèo|súp|phở|mì|bún|canh|lẩu)|nước|súp)(?! (?:sốt|chấm|mắm|tương|xốt))";
const VI_NOT_USING = "(?:đừng|không|khỏi|hạn chế|thay vì|tránh) (?:(?:nên|cần|phải) )?";
const JA_LEAVE = "残(?!さ(?:ず|な))";
const EN_LEAVE = enDo("leave|leaving|skip|skipping|set aside|put aside|keep");
const EN_NOT_USING = "(?:don't|do not|without|no need to|instead of|avoid) ";

// Exercise is only for a person who feels well.
const VI_UP_TO_IT = "(?:nếu|khi) (?:bạn )?(?:thấy |cảm thấy )?(?:còn |vẫn |đủ |trong người )*(?:khoẻ|khỏe|sức|thoải mái|muốn|được|dễ chịu)"
  + "|(?:nếu|khi) (?:bạn )?(?:không|chưa) (?:(?:quá|thấy|cảm thấy|bị) )*mệt|nếu (?:cơ thể|sức khoẻ|sức khỏe) cho phép";
const JA_UP_TO_IT = "(?:体調|気分|調子)(?:が|の)?(?:よ|良|い[いれ])|無理の?(?:ない|し(?:ない|すぎ))|(?:でき|元気|余裕)[^。]{0,4}(?:なら|れば)"
  + "|疲れて(?:い)?な(?:ければ|い(?:なら|とき|時|日))";
const EN_UP_TO_IT = "(?:if|when|as long as) you (?:feel (?:up|well|good|fine|able|like)|are (?:able|well)|can|want)"
  + "|(?:if|when|as long as) (?:you are not|you're not|you aren't|you don't feel) (?:(?:too|very) )?tired";

const VEGETABLES_FIRST = {
  vi: [VI_VEGETABLES, "trước|đầu tiên|bắt đầu"],
  ja: [JA_VEGETABLES, "先に|から(?:先|食|始|いただ|手)|最初|まず"],
  en: [EN_VEGETABLES, "first|start|begin|before"],
};
const GRILLED = {
  vi: ["nướng|luộc|hấp|áp chảo", VI_CHOOSE],
  ja: ["焼|ゆで|茹|蒸|煮|グリル", JA_CHOOSE],
  en: ["grilled|boiled|steamed|roasted?|baked|poached", `${EN_CHOOSE}|instead`],
};
const PART_AWAY = {
  vi: [viDo("cất|để (?:dành|lại|riêng|phần)|chia|chừa|gói"), "phần|một ít|bớt|số"],
  ja: ["一部|少し|いくらか|取り分け|とりわけ|分け", "しま|取り分け|とりわけ|取って|とって|別|片付|片づけ|保存|分け"],
  en: ["part|some|rest|portion|a few|remainder", "away|aside|save|keep|store|back"],
};

// No digits and no allergen-free claims. The spec holds each way, written out in every language, against the answer check.
export const WAYS: Record<AdviceTopic, Way[]> = {
  salt: [
    {
      text: "Noodles in broth: eat the noodles and toppings and leave most of the broth in the bowl.",
      says: {
        // The broth is what is left, not the noodles.
        vi: [
          `(?:${VI_LEAVE}|${VI_NOT_USING}(?:uống|húp|chan)) (?:(?!mì|sợi|bún|phở|và|rồi|cơm)\\p{L}+ ){0,5}${VI_BROTH}`
            + `|${VI_BROTH} ${r`(?:(?!và|rồi)[\p{L}◇]+ ){0,4}`}(?:${VI_LEAVE})`,
        ],
        ja: [`(?:スープ|汁|つゆ|だし)[^。、]{0,14}(?:${JA_LEAVE}|飲(?:ま(?:ず|な)|み(?:干さ|切ら|きら|すぎな|過ぎな)))`],
        en: [
          `(?:${EN_LEAVE}|${EN_NOT_USING}(?:drink|drinking|finish|finishing)) (?:(?!and|then|noodles?|toppings?)\\p{L}+ ){0,5}(?:broth|soup)`
            + `|(?:broth|soup) (?:(?!and|then)[\\p{L}◇]+ ){0,4}(?:behind|unfinished|in the bowl)`,
        ],
      },
    },
    {
      text: "Instant or cup noodles: stir in only part of the seasoning powder and throw the rest of the packet away.",
      only: "instantNoodles",
      says: {
        vi: ["bột|gia vị|gói súp", "phần|một ít|ít|chút|bớt"],
        ja: ["粉|調味料|スープ", "一部|少し|少なめ|控えめ|だけ|残(?!さ(?:ず|な))|(?:全部|すべて|全て|全量)[^。]{0,6}(?:ず|な[いく])"],
        en: ["powder|seasoning|packet|sachet|soup base", "part|some|less|only|a little|a bit|rest|not all"],
      },
    },
    {
      text: "Cold noodles or food with a dipping sauce: dip only the tip instead of soaking it.",
      says: {
        vi: [viDo("chấm"), "nhẹ|đầu|một chút|chút|ít|thay vì|đừng"],
        ja: ["つけ|付け|浸", "先|端|軽く|少し|少量|少なめ|ちょっと|どっぷり[^。]{0,8}(?:ず|な[いく])"],
        en: [enDo("dip|dipping"), "tip|tips|end|edge|lightly|just|only|a little|instead of"],
      },
    },
    {
      text: "Beef or cutlet rice bowls (gyudon, katsudon): ask the shop for less sauce; in Japanese that is つゆ少なめ.",
      only: "riceBowl",
      says: {
        vi: ["つゆ少なめ|(?:ít|bớt|giảm) (?:nước sốt|nước tương|sốt|xốt)", VI_ASK],
        ja: ["(?:つゆ|たれ|タレ|汁)(?:は|を|の量[をは])?(?:少な|控えめ)", JA_ASK],
        en: ["つゆ少なめ|less (?:of the )?sauce", EN_ASK],
      },
    },
    {
      text: "Boxed meals, cutlets and fried food: leave the sauce packet closed.",
      says: {
        vi: ["sốt|xốt|nước (?:chấm|tương|mắm)|xì dầu", `${VI_LEAVE}|${VI_NOT_USING}(?:mở|xé|dùng|chan|rưới|cho|chấm)`],
        ja: ["ソース|しょうゆ|醤油|たれ|タレ|小袋", `${JA_LEAVE}|開け(?:ず|な)|あけ(?:ず|な)|使わ(?:ず|な)|かけ(?:ず|な)|閉じ`],
        en: ["sauce|packet|sachet", `${EN_LEAVE}|closed|unopened|${EN_NOT_USING}(?:open|opening|use|using)`],
      },
    },
    {
      text: "Boxed meals and set meals: leave the pickles that come with them.",
      says: {
        vi: ["dưa|đồ chua|(?:đồ|món|củ cải|rau|mơ) muối|đồ ngâm|kim chi", `${VI_LEAVE}|${VI_NOT_USING}(?:ăn|gắp)`],
        ja: ["漬物|漬け物|つけもの|お新香|香の物|梅干|たくあん|沢庵", `${JA_LEAVE}|食べ(?:ず|な[いく])|よけ|避け|取り除|外(?:し|す)`],
        en: ["pickles?|pickled", `${EN_LEAVE}|${EN_NOT_USING}(?:eat|eating)`],
      },
    },
    {
      text: "Soup cooked at home: put in more vegetables and less seasoning.",
      says: {
        vi: [VI_VEGETABLES, "nhạt|nhẹ tay|(?:ít|bớt|giảm) (?:gia vị|muối|miso|nước mắm|hạt nêm|bột nêm|nêm|tương)"],
        ja: [JA_VEGETABLES, "(?:調味料|味噌|みそ|塩|しょうゆ|醤油|だし|味付け|味つけ|味)[^。、]{0,5}(?:控え|少な|減ら|薄)|薄味|薄め"],
        en: [EN_VEGETABLES, r`less (?:\p{L}+ )?(?:seasoning|salt|miso|soy sauce|stock)|season(?:ed)? (?:it |the soup )?(?:less|lightly)|lightly seasoned`],
      },
    },
    {
      text: "Pickles and pickled plums: next time take a kind with a lower 食塩相当量 (salt) line.",
      says: {
        vi: ["食塩相当量|muối|nhạt|mặn", VI_LESS_SALTY, VI_CHOOSE],
        ja: ["食塩|塩分|減塩", JA_LESS_SALTY, JA_CHOOSE],
        en: ["食塩相当量|salt|salty", EN_LESS_SALTY, EN_CHOOSE],
      },
    },
    {
      text: "Salted or grilled fish: add no sauce at the table; use lemon for flavour.",
      says: {
        vi: ["chanh", "không|đừng|thay|khỏi|bỏ|chỉ"],
        ja: ["レモン|すだち|ゆず|柚子|かぼす", "ずに?|ない|なく|なし|代わ|かわ|だけ"],
        en: ["lemon", "no|not|don't|without|instead|rather than|skip|only|just|in place of"],
      },
    },
    {
      text: "Packaged food: next time compare the 食塩相当量 (salt) line with a similar product and take the lower one.",
      comparesLabels: true,
      says: {
        vi: ["食塩相当量|muối", "so|so sánh|đối chiếu", VI_LESS_SALTY],
        ja: ["食塩|塩分", "比べ|比較|見比べ", JA_LESS_SALTY],
        en: ["食塩相当量|salt", "compar(?:e|ing)", EN_LESS_SALTY],
      },
    },
  ],
  saturated_fat: [
    {
      text: "Meat with fat or skin: cut off the white fat or the skin before eating.",
      says: {
        vi: ["mỡ|da", viDo("cắt|bỏ|lọc|gỡ|lột|gạt|tách|lạng")],
        ja: ["脂|皮", "切り|取り|取っ|外|除|はが|剥|残(?!さ(?:ず|な))"],
        en: ["fat|skin", enDo("cut|cutting|trim|trimming|remove|take|peel|pull|leave|slice")],
      },
    },
    { text: "Breaded or deep-fried meat: next time take the grilled or boiled version.", says: GRILLED },
    {
      // Food that cools slowly outside the fridge is a known cause of food poisoning.
      text: "Braised dishes, stews and curry cooked at home: cool the dish quickly in a shallow container, keep it in the fridge, "
        + "take off the fat that has set, then heat it through. The sentence must name the fridge.",
      says: {
        vi: ["tủ lạnh|tủ mát|ngăn mát", "mỡ|chất béo", viDo("vớt|hớt|gạt|bỏ|lấy|loại|gỡ")],
        ja: ["冷蔵", "脂|油", "取|除|すく|外"],
        en: ["fridge|refrigerat(?:e|ed|or)", "fat", enDo("take|taking|skim|remove|lift|scrape|spoon")],
      },
    },
    {
      text: "Milk: buy the low-fat kind next time; the pack says 低脂肪.",
      only: "milk",
      says: {
        vi: ["低脂肪|(?:ít|tách|không|ít chất) béo", VI_CHOOSE],
        ja: ["低脂肪|無脂肪", JA_CHOOSE],
        en: ["低脂肪|(?:low|lower|reduced) fat|fat free|skim(?:med)?|semi skimmed", EN_CHOOSE],
      },
    },
    {
      text: "Curry and rice bowls: next time take the version with vegetables or lean meat.",
      says: {
        vi: [`${VI_VEGETABLES}|nạc`, VI_CHOOSE],
        ja: [`${JA_VEGETABLES}|赤身|脂身の少な|ささみ`, JA_CHOOSE],
        en: [`${EN_VEGETABLES}|lean|leaner`, EN_CHOOSE],
      },
    },
    { text: "Ice cream, chocolate and sweet bread: put part of the pack away before you start eating.", less: true, says: PART_AWAY },
    {
      text: "Ice cream, chocolate and sweet bread: keep it for another day and have fruit as the next snack.",
      less: true,
      fruit: true,
      says: {
        vi: ["(?:ngày|hôm|lần|dịp) khác|để dành|mai|cuối tuần", "trái cây|hoa quả"],
        ja: ["別の日|後日|また今度|次の(?:日|機会)|取っておき|とっておき|明日|週末", "果物|フルーツ|くだもの"],
        en: ["(?:another|some other|a different) (?:day|time)|later|tomorrow|weekend", "fruits?"],
      },
    },
    {
      text: "Sandwiches and rice balls with mayonnaise: next time take one with another filling.",
      says: {
        vi: ["nhân|vị|loại", "khác|không (?:có )?(?:sốt )?mayonnaise", VI_CHOOSE],
        ja: ["具|種類|味|中身|マヨ", "別|ほか|他|違う|マヨ(?:ネーズ)?(?:なし|の(?:ない|入っていない)|を使(?:わない|っていない))", JA_CHOOSE],
        en: ["filling|fillings|kind|flavou?r|one|mayonnaise|mayo", "another|other|different|without mayo(?:nnaise)?|no mayo(?:nnaise)?", EN_CHOOSE],
      },
    },
  ],
  energy: [
    {
      text: "Rice dishes and boxed meals: ask for less rice; in Japanese that is ご飯少なめ.",
      less: true,
      says: {
        vi: ["ご飯少なめ|(?:ít|bớt|giảm) (?:lượng )?cơm|cơm ít", VI_ASK],
        ja: ["(?:ご飯|ごはん|ライス)[^。、]{0,4}(?:少な|控えめ|減ら|小盛)", JA_ASK],
        en: ["ご飯少なめ|(?:less|smaller|small) (?:\\p{L}+ ){0,3}rice", EN_ASK],
      },
    },
    { text: "Deep-fried food: next time take the grilled or boiled version.", says: GRILLED },
    { text: "Sweet bread, snacks and sweets: put part of the pack away before you start eating.", less: true, says: PART_AWAY },
    { text: "Noodles and rice bowls: add a vegetable side dish and eat it first.", says: VEGETABLES_FIRST },
    {
      text: "Dishes with dressing, mayonnaise or sauce: ask for it on the side and use a little.",
      says: {
        vi: ["sốt|xốt|mayonnaise|nước (?:chấm|tương|mắm)", "riêng|bên cạnh|để ngoài"],
        ja: ["ドレッシング|ソース|マヨ|たれ|タレ", "別|横に|小皿"],
        en: ["dressing|sauce|mayonnaise|mayo", "on the side|separate|separately|apart"],
      },
    },
  ],
  habit: [
    {
      text: "Rice balls, bread and noodles from a shop: add a bag of cut vegetables (カット野菜) from the same shop.",
      says: {
        vi: [`カット野菜|${VI_VEGETABLES}`, viDo("thêm|kèm|cùng|mua|lấy|chọn")],
        ja: [JA_VEGETABLES, "加え|足|追加|一緒|選(?!ば(?:ず|な))|買(?!わ(?:ず|な))|購入|添え|プラス|合わせ"],
        en: [`カット野菜|${EN_VEGETABLES}`, enDo("add|adding|buy|get|pick up|grab|take|choose|have")],
      },
    },
    {
      text: "Boxed meals: next time take the one with more vegetable side dishes.",
      says: {
        vi: [VI_VEGETABLES, "nhiều|thêm|đầy|phong phú", VI_CHOOSE],
        ja: [JA_VEGETABLES, "多|たっぷり|豊富|充実|たくさん", JA_CHOOSE],
        en: [EN_VEGETABLES, "more|plenty|lots|extra|most|several", EN_CHOOSE],
      },
    },
    {
      text: "Soups and stir-fried dishes cooked at home: add frozen vegetables while cooking.",
      says: {
        vi: ["đông lạnh", VI_VEGETABLES, viDo("thêm|cho|bỏ|thả|nấu|xào")],
        ja: ["冷凍", `${JA_VEGETABLES}|ほうれん草|ブロッコリー|いんげん`, "加え(?!ず)|入れ(?!ず)|足|一緒|使(?!わ(?:ず|な))"],
        en: ["frozen", `${EN_VEGETABLES}|spinach|broccoli`, enDo("add|adding|put|toss|stir|throw|use|mix|drop")],
      },
    },
    { text: "Plain rice: put a vegetable side dish next to it and eat that first.", says: VEGETABLES_FIRST },
    {
      text: "Meat, fish or eggs: serve them on a bed of vegetables.",
      except: "inBroth",
      says: {
        vi: [`${VI_VEGETABLES}|xà lách|bắp cải`, "trên|lót|lớp|nền"],
        ja: [`${JA_VEGETABLES}|レタス|キャベツ`, "上に|敷|のせ|乗せ"],
        en: [`${EN_VEGETABLES}|lettuce|cabbage`, "bed|on|over|on top of|onto"],
      },
    },
  ],
  water: [
    {
      text: "Any meal: drink a glass of water with it.",
      says: {
        vi: [viDo("uống|rót|lấy|gọi"), "nước"],
        ja: ["飲(?!ま(?:ず|な))|添え|用意", "水"],
        en: [enDo("drink|drinking|have|sip|pour|get"), "water"],
      },
    },
    {
      text: "Going out: fill a bottle with water before leaving home.",
      says: {
        vi: ["bình|chai", "nước", viDo("đổ|rót|mang|đem|chuẩn bị|châm|lấy")],
        ja: ["水筒|ボトル", "水|お?茶", "入れ|持|用意|満た"],
        en: ["bottle|flask", "water", enDo("fill|take|bring|carry|pack")],
      },
    },
    {
      text: "Vending machines and shops: take unsweetened tea; the label says 無糖.",
      says: {
        vi: ["trà|chè", "無糖|không đường", VI_CHOOSE],
        ja: ["茶", "無糖|砂糖(?:なし|の入っていない|不使用)", JA_CHOOSE],
        en: ["teas?", "無糖|unsweetened|sugar free|(?:no|without) sugar", EN_CHOOSE],
      },
    },
  ],
  weight: [
    {
      text: "After a meal: take a short walk near home, if you feel up to it.",
      says: {
        vi: ["đi bộ|đi dạo|dạo", VI_UP_TO_IT],
        ja: ["歩|散歩|ウォーキング", JA_UP_TO_IT],
        en: ["walk|stroll", EN_UP_TO_IT],
      },
    },
    {
      text: "Weighing: do it before breakfast, at the same time as last time.",
      weighIn: true,
      says: {
        vi: ["cân", "sáng"],
        ja: ["体重|はか|量|測", "朝"],
        en: ["weigh|weighing|weight|scales?", "breakfast|morning"],
      },
    },
    {
      text: "At the station or at work: take the stairs, if you feel up to it.",
      stairs: true,
      says: {
        vi: ["thang bộ|cầu thang(?! (?:cuốn|máy))", VI_UP_TO_IT],
        ja: ["階段", JA_UP_TO_IT],
        en: ["stairs", EN_UP_TO_IT],
      },
    },
  ],
};

/** Whether the sentence is this way, by what it says. */
export function saysWay({ says }: Way, language: AdviceLanguage, text: Text): boolean {
  return says[language].every((group) =>
    (language === "ja" ? jaPattern([group], "u").test(text.ja) : latinPattern([group], "u").test(text.latin)));
}

/** How the AI names one of the ways it was offered. */
export const wayCode = (index: number) => `W${index + 1}`;

/** The ways this person may get. A way that names something they are allergic to is left out as a whole. */
export function waysFor(topic: AdviceTopic, gate: AdviceGate, { profile, weighIns }: AdviceData): Way[] {
  const hasCondition = profile.conditions.some((condition) => condition.trim() !== "");
  const mayTakeStairs = profile.age !== null && profile.age <= MAX_STAIRS_AGE;
  return WAYS[topic]
    .filter(({ less, fruit, weighIn, stairs }) =>
      !(less && gate.blockEatLess) && !(fruit && hasCondition) && !(weighIn && weighIns.today) && !(stairs && !mayTakeStairs))
    .filter(({ text }) => !mentionsAllergen(text, profile.allergies));
}
