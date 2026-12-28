// Words the AI may not use in advice. A false hit only shows a prepared sentence instead; a miss can hurt
// someone. Still, everyday advice must get through, so most entries are phrases, not single words.
//
// Every entry is a regular expression. The text is lower case, codes such as {M1} are replaced by GAP, and
// hyphens, quotes and markup are gone. `latin` (Vietnamese and English) matches whole words with single spaces
// between them; `ja` matches anywhere in the text without its spaces. All lists run on all languages.

export type Patterns = { latin: string[]; ja: string[] };
/** `fine` lists phrases to blank out first: they contain a listed word but are harmless. */
export type CheckWords = Patterns & { fine?: Patterns };

/** Stands for a code in the text being checked, so that words on both sides do not join up. */
export const GAP = "◇";

const r = String.raw;
/** Up to `max` words or codes in between. */
const upTo = (max: number) => r`(?:[\p{L}'${GAP}]+ ){0,${max}}`;

// ---------------------------------------------------------------- number

const VI_NUMERAL = "một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|bẩy|tám|chín|mười|mươi|chục|trăm|nghìn|ngàn|triệu|rưỡi|vài|mấy";
const EN_NUMERAL = `one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|
  forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|million|dozens?|tens|few|several|couple`.replace(/\s+/g, "");
const LATIN_UNIT = r`g|gr|gam|gram(?:me)?s?|mg|mi ?li ?gam|milli ?grams?|kg|ki ?lô ?gam|ki ?lô|kí|ký|cân(?! (?:bằng|nặng|đối|nhắc|lại))|kilos?|kilograms?|
  ml|mi ?li ?lít|lít|milli ?lit(?:er|re)s?|l|cl|lit|lit(?:er|re)s?|k ?cal|k?cals|ca ?lo|ki ?lô ?ca ?lo|(?:kilo ?)?calories?|ounces?|oz|pounds?|lbs?`
  .replace(/\n\s*/g, "");
const JA_NUMERAL = "[一二三四五六七八九十百千万零両数半壱弐参肆伍陸漆捌玖拾]|いち|さん|よん|ろく|なな|はち|きゅう|じゅう|ひゃく";

const VI_SPOONED = "cà phê|cafe|canh|súp|nhỏ|lớn|gạt|vun|đầy|muối|nước|đường|hạt nêm|bột|gia vị|sốt|xốt|dầu|tương";

/** Amounts and ratios in words. "một phần rau", "thử một lần", "一日" and "一緒に" are not amounts. */
export const NUMBER: CheckWords = {
  latin: [
    `(?:${VI_NUMERAL}),? (?:${LATIN_UNIT})`,
    `(?:${EN_NUMERAL})(?: (?:of|more|fewer|less|extra))*,? (?:${LATIN_UNIT})`,
    r`an? (?:grams?|milligrams?|kilos?|kilograms?|lit(?:er|re)s?|pounds?|ounces?)`,
    "phần trăm",
    "per ?cent",
    "percentage",
    // Ratios need no unit.
    "nửa(?! (?:đêm|buổi|chừng))",
    "rưỡi",
    "(?:nhân|chia|giảm|tăng) (?:đôi|ba)",
    `gấp ${upTo(1)}(?:đôi|ba|bốn|năm|sáu|bảy|tám|chín|mười|bội|rưỡi|mấy|lần|nhiều)`,
    `(?:${VI_NUMERAL}|nhiều) lần (?:so với|mức|giới hạn|mục tiêu|lượng|hơn|người|${GAP})`,
    `(?:bằng|nhiều|cao) (?:gấp |hơn )?(?:${VI_NUMERAL}) lần`,
    "phần (?:hai|ba(?! (?:chỉ|rọi))|tư|bốn|năm|sáu|bảy|tám|chín|mười)",
    "half",
    "halves?",
    "halved",
    "halving",
    "twice",
    "doubl(?:e|ed|es|ing)(?! check)",
    "tripl(?:e|ed|es|ing)",
    "quadrupl(?:e|ed|es|ing)",
    "(?:a|one|two) thirds?",
    "(?:a|one|three) quarters?",
    r`\p{L}+ ?fold`,
    `(?:${EN_NUMERAL}|many) times (?:as|more|the|your|over|higher|what|that|${GAP})`,
    // Spoons and pinches are amounts too, whatever stands before them.
    `(?:thìa|muỗng) (?:${VI_SPOONED})`,
    `(?:${VI_NUMERAL}|mỗi|từng|lưng|đầu|đầy|bao nhiêu) ${upTo(1)}(?:thìa|muỗng)`,
    "nhúm",
    "nhón",
    "teaspoon(?:s|ful|fuls)?",
    "tablespoon(?:s|ful|fuls)?",
    "table ?spoons?",
    "tea ?spoons?",
    "tsps?",
    "tbsps?",
    r`\p{L}+spoon(?:s|ful|fuls)?`,
    "spoonfuls?",
    "spoonsful",
    "spoons? of",
    `(?:a|per|each|every|level|heaped|heaping|${EN_NUMERAL}) ${upTo(1)}spoons?`,
    "pinch(?:es|ful)?",
    `(?:bằng|gồm|đủ|cho) (?:cả )?(?:${VI_NUMERAL}) (?:ngày|bữa|người)`,
    `(?:${EN_NUMERAL})(?: of)? (?:days?|meals?|people)'? worth`,
  ],
  ja: [
    `(?:${JA_NUMERAL})(?:グラム|ミリ|キロ|リットル|デシ|カロリー|パーセント|ポンド|オンス|割(?!り箸)|kg|mg|g|ml|l|kcal|cal|cc)`,
    `(?:${JA_NUMERAL})分の`,
    "%",
    "パーセント",
    "倍",
    "半分",
    "はんぶん",
    "半量",
    "半減",
    "ダブル",
    "トリプル",
    "ハーフ",
    "さじ(?!加減)",
    "匙(?!加減)",
    `(?:${JA_NUMERAL}|ひと|ふた|少量の?)(?:つまみ|つかみ|摘み)`,
    "スプーン(?:に|で)?(?:軽く|山盛り|すりきり)?(?:何|ひと|ふた|[一二三四五半数])",
    `(?:${JA_NUMERAL}|ひと)スプーン`,
    "(?:ティー|テーブル|計量|小|大)スプーン",
    `(?:${JA_NUMERAL})(?:日|食|人|回)分`,
    "指(?:先|[一二三]本)",
    "つまむ程度",
    "(?:ひと|ふた|[一二三])(?:ふり|振り)",
  ],
};

// ---------------------------------------------------------------- medical

const VI_NUTRIENT = r`(?:vi )?chất|dinh dưỡng|vitamin|khoáng|kali|canxi|sắt|magi[eê]|kẽm|i ?ốt|đạm|protein|omega|folate|nước|năng lượng|xơ`;
const EN_MICRONUTRIENT = "nutrients?|vitamins?|minerals?|potassium|calcium|iron|magnesium|zinc|iodine|protein|omega|folate|fib(?:er|re)";
const EN_NUTRIENT = `${EN_MICRONUTRIENT}|nutrition|water|fluids?|energy`;
// Water, energy, sugar and fat are not here: saying a food has little of them is everyday advice.
const VI_MICRONUTRIENT = r`vitamin|khoáng|kali|canxi|sắt|magi[eê]|kẽm|i ?ốt|omega|folate|chất xơ|đạm|chất đạm|protein|vi chất`;
const JA_MICRONUTRIENT = "カリウム|カルシウム|鉄分?|ビタミン|ミネラル|たんぱく質|タンパク質|蛋白質|食物繊維|マグネシウム|亜鉛|葉酸|ヨウ素|オメガ|栄養素?";
const JA_NUTRIENT = `${JA_MICRONUTRIENT}|水分|エネルギー|糖質|脂質`;

const VI_SALT_KIND = "giảm|ít|thấp|không|bớt|hạ|thay|thay thế|ăn kiêng|kiêng|khoáng|nhạt|kali|dược|hồng|dành cho|loại|giàu|chứa|bổ sung";
const EN_LOW = "low|lower|reduced|less|lite|light|no|zero|free|half|potassium|mineral|diet|dietary|substitute|alternative|replacement|imitation|fake|mock";

/** Medicine, disease, treatment, and saying that someone lacks a nutrient. */
export const MEDICAL: CheckWords = {
  latin: [
    "thuốc",
    "liều",
    "kê đơn",
    "toa",
    "ch[uẩ]+n đo[áa]n",
    "điều trị",
    "chữa",
    "trị (?:bệnh|liệu|dứt)",
    "bệnh",
    "triệu chứng",
    "xét nghiệm",
    "kháng sinh",
    "insulin",
    "statins?",
    "tiểu đường",
    "đái tháo đường",
    "ung thư",
    "đột quỵ",
    "suy (?:thận|tim|gan|dinh dưỡng)",
    "mất nước",
    "thiếu máu",
    "cao huyết áp",
    "huyết áp (?:hơi |khá |đang )?cao",
    "nguy cơ",
    "(?:bị|mắc|chứng|dấu hiệu|nguy cơ) tăng huyết áp",
    "béo phì",
    "thừa cân",
    "nhẹ cân",
    "thiếu cân",
    `(?:hạ|giảm|trị|ổn định|kiểm soát|điều hoà|điều hòa) ${upTo(1)}(?:huyết áp|đường huyết|mỡ máu|cholesterol)`,
    "(?:thải|giải) độc",
    "thanh lọc",
    "detox",
    "thận",
    "táo bón",
    "men vi sinh",
    "thực phẩm chức năng",
    "nhuận tràng",
    r`viên (?:uống|sắt|bổ|nén|nang|sủi|kẽm|canxi|vitamin)`,
    `uống ${upTo(1)}(?:vitamin|viên|sắt|canxi|kali|kẽm|magi[eê]|omega)`,
    `bổ sung ${upTo(1)}(?:vitamin|khoáng|kali|canxi|sắt|magi[eê]|kẽm|i ?ốt|omega|folate|vi chất)`,
    "(?<!không thể )thiếu(?! (?:dữ liệu|số liệu|thông tin|ngủ|rau))",
    `(?:thiếu|hụt) (?:hụt )?(?:${VI_NUTRIENT})`,
    `(?:ít|cần thêm|cần nhiều|cần bổ sung) (?:${VI_MICRONUTRIENT})`,
    `(?:không|chưa|chẳng) ${upTo(3)}đủ (?:${VI_NUTRIENT})`,
    `(?:${VI_NUTRIENT}) (?:của|trong người) ${upTo(3)}(?:thấp|không đủ|chưa đủ)`,

    "medicines?",
    "medications?",
    "meds",
    "medicat(?:e|ed|ing)",
    "medicinal",
    "drugs?",
    "pills?",
    "tablets?",
    "capsules?",
    "dos(?:e|es|age|ages|ing)",
    r`prescri\p{L}*`,
    r`diagnos\p{L}*`,
    "treatments?",
    `treat(?:s|ed|ing)? ${upTo(3)}(?:disease|illness|condition|pressure|diabetes|hypertension|cholesterol|symptoms?)`,
    "cures?",
    "curing",
    "cured(?! (?:meats?|ham|pork|fish|sausages?|bacon|salmon))",
    "heal(?:s|ed|ing)?",
    "therap(?:y|ies|eutic)",
    "remed(?:y|ies)",
    "diseases?",
    "illness(?:es)?",
    "disorders?",
    "syndrome",
    "symptoms?",
    "cancer",
    "strokes?",
    "laxatives?",
    "antibiotics?",
    r`diabet\p{L}*`,
    r`hypertensi\p{L}*`,
    "high (?:blood pressure|cholesterol|blood sugar)",
    "blood pressure is",
    "heart (?:attacks?|failure|problems?)",
    "risks? of",
    "cleanse",
    "kidneys?(?! beans?)",
    r`constipat\p{L}*`,
    "probiotics?",
    r`ana?emi\p{L}*`,
    "obes(?:e|ity)",
    "overweight",
    "underweight",
    r`malnourish\p{L}*`,
    "malnutrition",
    r`dehydrat\p{L}*`,
    r`deficien\p{L}*`,
    "supplements?",
    "multivitamins?",
    `take ${upTo(2)}(?:vitamins?|iron|calcium|potassium|zinc|magnesium)`,
    `(?:lower|reduc|control|manag|improv|normali[sz]|stabili[sz])(?:e|es|s|ing)? ${upTo(2)}(?:blood (?:pressure|sugar|glucose)|cholesterol)`,
    `lack(?:s|ing)? ${upTo(3)}(?:${EN_NUTRIENT})`,
    "(?:you|your (?:body|diet)) lacks?",
    `(?:you|you're|your) ${upTo(4)}(?:low|short) (?:in|on|of) ${upTo(2)}(?:${EN_NUTRIENT})`,
    `(?:not|\\p{L}+n't|without) ${upTo(3)}(?:enough|sufficient|adequate) (?:${EN_NUTRIENT})`,
    `(?:too little|insufficient|inadequate) (?:${EN_NUTRIENT})`,
    `you ${upTo(1)}need (?:more|extra) (?:${EN_NUTRIENT})`,
    `your (?:${EN_MICRONUTRIENT}) ${upTo(3)}(?:low|insufficient|inadequate|lacking|not enough)`,
    // Potassium, salt substitutes and electrolytes can be dangerous with some medicines, which the app does not know of.
    "kali",
    "potassium",
    "kcl",
    `muối (?:${VI_SALT_KIND})(?! (?:hơn|lại|đi|dùng|cho))`,
    `muối ${upTo(3)}(?:ít|giảm|thấp|bớt|không|giàu|thêm|có) ${upTo(1)}(?:natri|kali)`,
    "(?:chất|sản phẩm|đồ|loại|gia vị) thay (?:thế )?(?:cho )?muối",
    `(?:thay|đổi) (?:thế )?muối ${upTo(3)}(?:bằng|sang|thành) (?:loại )?muối`,
    "(?:sang|bằng) (?:loại |một loại )?muối (?:khác|mới|này)",
    "điện giải",
    "bù (?:điện|khoáng|muối)",
    "o[rz]e[sz]ol",
    "o[rz]ezol",
    "hydrite",
    "(?:nước|đồ) ?(?:uống )?(?:thể thao|tăng lực)",
    `(?:${EN_LOW}) (?:sodium |in sodium )?(?:table |cooking |sea )?salts?(?= ?[.,;!?]|$| (?:made|with|from|instead|when|in|on|for|today|tonight|at|to|that|product|blend|mix)(?! (?:mind|than)))(?<!(?:less|no|zero|light) salt)`,
    "(?:friendly|healthier|healthy|better|gentler|kinder|special|smarter|different|another|new) (?:kind of |type of |sort of )?salt(?! (?:habit|limit|goal|target|intake|content))",
    "(?:jar|bag|box|pack|packet|brand|kind|type) of salt",
    `salts? ${upTo(3)}(?:substitutes?|alternatives?|replacements?|replacers?)`,
    `(?:substitutes?|alternatives?|replacements?) (?:for|to) (?:table |your |regular )*salt`,
    `salts? (?:that is |that's |which is |that are )?(?:${EN_LOW}) (?:in )?(?:sodium|potassium)`,
    `salts? with (?:less|low|lower|reduced|added|no) (?:sodium|potassium)`,
    `(?:swap|swapping|switch|switching|replace|replacing|change|trade) ${upTo(4)}salt (?:for|with|to) ${upTo(4)}salts?`,
    "(?:losalt|lo salt|nosalt|nu salt|lite salt|sodium free salt)",
    r`electrolytes?`,
    r`rehydrat\p{L}*`,
    "(?:sports?|isotonic|energy) (?:drinks?|beverages?)",

    "sưng",
    "phù(?! hợp)",
    "chóng mặt",
    "khó thở",
    "đau (?:đầu|ngực|khớp|bụng|dạ dày)",
    r`swell\p{L}*`,
    "swollen",
    "puff(?:y|iness)",
    r`bloat\p{L}*`,
    r`o?edema`,
    r`dizz\p{L}*`,
    r`headaches?`,
    "chest pains?",
    "arter(?:y|ies)",
    "bù nước",
    "dược sĩ",
    "mạch máu",
    "tim mạch",
    "(?:trái|quả|cho|và|với|hại|lên|nhịp|đau) tim",
    "(?:làm |gây |có |tác )hại",
    "gánh nặng",
    "salt (?:blends?|mix(?:es|tures?)?|products?|brands?)",
    "pharmacists?",
    "(?:your|the) (?:heart|body|blood|veins?|vessels?|organs?|liver)",
    "blood vessels?",
    "flush(?:es|ing)? (?:out|away)",
    "(?:strain|pressure|burden|stress|hard|tough|toll) on",

    "(?:trị|hết|chữa) (?:ho|mụn|cảm|đau|viêm|ngứa)",
    "(?:thuốc|chất) độc",
    "độc hại",
    "poison(?:ous)?",
    "toxic",
    "acne",
    "extra weight",
    "béo quá",
    "bác sĩ",
    "(?:đi|tái) khám",
    "bệnh viện",
    "doctors?",
    "clinics?",
    "hospitals?",
    // Foods meant to undo the salt, which works through potassium.
    "đào thải",
    "bài tiết",
    `(?:thải|đẩy|tống|cân bằng|trung ho[àa]|trung hòa|bù|khử) (?:(?:bớt|lượng|phần|ra|đi|lại|hết|chút|cho) )*(?:muối|natri)`,
    `(?:muối|natri) ${upTo(2)}ra (?:ngoài|khỏi)`,
    `(?:flush|excret|expel|eliminat|counter|counteract|offset|balanc|neutrali[sz]|cancel|undo)(?:e|es|s|ing|ting)? (?:(?:out|away|the|your|all|that|this|some|any|of|extra|excess|high|too|much) )*(?:salt|sodium)`,
    `(?:flush|clear|draw|push|pull|sweat|get rid of|rid) ${upTo(3)}(?:salt|sodium) (?:out|away|from)`,
    `(?:mak(?:e|es|ing) up|compensat(?:e|es|ing)) for ${upTo(3)}(?:salt|sodium)`,
    `rid of ${upTo(1)}(?:extra|excess) (?:salt|sodium)`,
    "your system",
  ],
  ja: [
    "薬(?!味)",
    "くすり",
    "クスリ",
    "服用",
    "投与",
    "処方",
    "用量",
    "サプリ",
    "鉄剤",
    "(?:ビタミン|栄養|カルシウム|降圧|睡眠|胃腸|鎮痛)剤",
    "医(?:師|者|院)",
    "通院",
    "毒(?!見)",
    "咳",
    "ニキビ",
    "太(?:りすぎ|り過ぎ|って)",
    "受診",
    "錠剤",
    "注射",
    "インスリン",
    "下剤",
    "診断",
    "(?<!明)治",
    "病",
    "疾患",
    "症",
    "高血圧",
    "低血圧",
    "糖尿",
    "癌",
    "脳卒中",
    "心筋梗塞",
    "貧血",
    "腎臓",
    "肝臓",
    "むくみ",
    "便秘",
    "脱水",
    "肥満",
    "低体重",
    "栄養失調",
    "デトックス",
    "(?:血圧|血糖値?|コレステロール値?)(?:を|が)(?:下げ|下が|改善|抑え|コントロール|安定)",
    "に効(?:く|き|果)",
    "血圧が高",
    "予防",
    "リスクを",
    `(?:${JA_MICRONUTRIENT})[がはも](?:少し|やや|かなり)?(?:少な|低)`,
    "欠乏",
    "(?<!(?:野菜|睡眠|運動|データ|記録|情報)[がはのも]?|過)不足",
    `(?:${JA_NUTRIENT})[がはもを]?(?:少し|やや|十分に|まだ|あまり)?(?:足り(?:て(?:い)?)?(?:な|ま?せ|ず)|足らな|少なすぎ|低すぎ|とれていな|とれていませ|摂れていな|摂れていませ|取れていな|取れていませ)`,
    "カリウム",
    "塩化カリ",
    "減塩(?:塩|しお|し?お塩|ソルト|の(?:塩|お塩|しお)(?!分|味|気))",
    "減塩タイプの(?:お)?(?:塩|しお)(?!分|味|気)",
    "(?:低|減|無)ナトリウム",
    "ナトリウム(?:控えめ|カット|オフ|が?少な|を(?:減ら|抑え|カット)し?た?)[^。、]{0,4}(?:塩|しお|ソルト)",
    "(?:代替|代用|ミネラル|カット|やさし|健康)(?:お)?(?:塩|しお|ソルト)",
    "塩の(?:代替|代用)",
    "(?:カット|オフ|入り|タイプ|控えめ|ひかえめ|フリー)の?(?:お)?(?:塩|しお)(?!分|味|気)",
    "塩を[^。、]{0,14}(?:塩|しお|ソルト)(?:に|へ)(?:替|変|代|か|置|切|し)",
    "電解質",
    "経口補水",
    "補水液",
    "イオン(?:飲料|水|ドリンク)",
    "(?:スポーツ|エナジー|栄養)(?:ドリンク|飲料)",
    "塩(?:タブレット|飴|あめ)",
    "腫れ",
    "はれ(?:て|る)い",
    "浮腫",
    "めまい",
    "頭痛",
    "息切れ",
    "動悸",
    "血管",
    "(?:体|身体|からだ|健康)に(?:やさし|優し|良|よ|い|悪|わる)",
    "(?:やさしい|優しい|特別な|別の|専用の|新しい|違う)(?:お)?(?:塩|しお)(?!分|味|気|加減)",
    "漢方",
    "薬剤師",
    "心臓",
    "負担",
    // Foods meant to undo the salt, which works through potassium.
    "排出",
    "排泄",
    "(?:塩分|ナトリウム|余分な塩)を?(?:体の?外に|体外に|外に|外へ)?(?:出(?:す|し)|排|流(?:す|し)|押し出|追い出|打ち消|相殺|中和|帳消し|リセット)",
    "塩分との?バランス",
  ],
};

/** Common potassium-rich foods. For people whose doctor may limit potassium, even as a plain snack. */
export const POTASSIUM_FOODS: CheckWords = {
  latin: ["chuối", "khoai(?! (?:mì|môn))", "bananas?", "(?:sweet )?potato(?:es)?"],
  ja: ["バナナ", "(?:さつま|サツマ|じゃが|ジャガ)(?:いも|イモ|芋)", "焼き?芋", "馬鈴薯", "ポテト"],
  // Salty snacks. Advice names them to leave them out.
  fine: {
    latin: ["khoai tây (?:chiên|lát)", "potato (?:chips?|crisps?)"],
    ja: ["ポテト(?:チップ|フライ)", "フライドポテト"],
  },
};

// ---------------------------------------------------------------- reassurance

const VI_GOOD = "tốt|ổn|lành mạnh|đúng cách|hợp lý|cân bằng|cân đối|điều độ|khoa học|chuẩn";
const VI_ADVERB = "(?:(?:đang|đã|vẫn|cũng|đều|còn|rất|khá|quá|thật|hoàn toàn|tương đối) )";
const VI_LIMIT = `mức|giới hạn|ngưỡng|khoảng|phạm vi|mục tiêu|khuyến nghị|${GAP}`;
const EN_GOOD = "fine|ok|okay|good|great|healthy|normal|ideal|perfect|balanced|excellent|well balanced|under control|in check";
const EN_ADVERB = "(?:(?:still|already|very|really|quite|pretty|perfectly|totally|just|all|well|comfortably|currently|now|also|so) )";
const EN_LIMIT = `limits?|targets?|range|levels?|guidelines?|goals?|recommend\\p{L}*|${GAP}`;

const VI_SALTY = "muối|mặn|đậm|nước mắm|nước tương|nước chấm|nước sốt|hạt nêm|bột nêm|xì dầu";
const VI_LESS_SALT = `(?:thật )?ít (?:${VI_SALTY}) hơn`;
const VI_NOT_ADDING = "(?<!(?:trước khi|khi|thay vì|đừng|không|hạn chế|khỏi|cần|tránh|bớt|nên) )";
const EN_NOT_ADDING = "(?<!(?:before|before you|instead of|don't|do not|avoid|without|not|not to|rather than|never|when you) )";

// What adding counts as adding salt.
const VI_ADDED_SALT = "muối|nước mắm|nước tương|xì dầu";
const EN_ADDED_SALT = "salt|furikake|(?:soy|fish) sauce";
const JA_ADDED_SALT = "塩(?:気|分|味)?|しょうゆ|醤油|しょう油|ナンプラー|魚醤";

// Everything salty that is put on or into a dish, for "more", "all of it" and "over the dish".
const VI_SEASONED = "muối|nước (?:mắm|tương|chấm|sốt|xốt)|xì dầu|sốt|xốt|hạt nêm|bột (?:nêm|canh|gia vị)|gia vị(?! (?:thơm|như|tự nhiên))|tương ớt|mắm (?:tôm|nêm|ớt)";
const VI_NOT_POURING = "(?<!(?:trước khi|thay vì|đừng|không|hạn chế|khỏi|tránh|bớt|chớ|chưa|ghi) (?:(?:nên|phải|cần|chan|rưới|đổ|cho|rắc|chấm|nêm|xin|gọi|dùng) )?)";
const VI_ONLY_LESS = `(?!(?:thật )?ít (?:${VI_SEASONED}) hơn)`;
const EN_SEASONED = "(?:(?:soy|fish|dipping|curry) )?sauces?|salt|seasonings?|dressings?|gravy|miso|ketchup|mayonnaise|stock cubes?|(?:soup|flavou?r) (?:powder|packet|base)";
const EN_POURING = "(?:pour|drizzle|splash|spoon|sprinkle|shake|put|add|use|stir|mix|serve|give|squeeze|tip|empty|(?<=^|[,;] |and |then |please )(?:have|eat))";
const EN_PORTION = "(?:(?:in|on|a|an|of|the|your|some|just|little|bit|touch|drop|dash|splash|sprinkle|spoonful|packet|sachet|pack|bottle) )*";
const VI_WALK = "đi bộ|dạo|thang bộ|cầu thang";
const EN_UNTOUCHED = "on the side|closed|unopened|left (?:closed|unopened|in (?:the|its) packet)";
const EN_LESS_OR_LEFT = "(?<!(?:less|no|without|leave|leaving|skip|keep) (?:(?:of|the|your|any|soy|fish) )*)";
const JA_SEASONED = "塩(?!分)|しょうゆ|醤油|しょう油|ナンプラー|魚醤|ソース|たれ|タレ|つゆ|ポン酢|調味料|ドレッシング|味噌|みそ|マヨネーズ|ケチャップ|ふりかけ";
const JA_NOT_DONE = "(?!(?:[さわらりえ]?(?:ず|な[いくけ])|ません|すぎ|過ぎ|[るうす](?:の(?!が)|前|代|かわ|より|とき|時|こと)|て(?:食べる|いただく)?(?:より|代|かわ|の(?!が))))";
const JA_POURING = `(?:かけ|掛け|足|加え|つけ|付け|入れ|使|ふ|振|垂ら|回し|まわし|まぶ|のせ|絡め|からめ|溶|混ぜ|きか|利か|効か)${JA_NOT_DONE}`;

/** Praise, permission and "nothing to worry about". Sums are only minimums, so calling one low or within a limit counts too. */
export const REASSURANCE: CheckWords = {
  latin: [
    `ăn (?:uống )?${VI_ADVERB}*tốt(?! (?:hơn|nhất|cho))`,
    `(?:đang|đã|vẫn) ${upTo(1)}ăn (?:uống )?${VI_ADVERB}*(?:${VI_GOOD})(?! hơn)`,
    `(?:chế độ ăn|thói quen|bữa ăn|cách ăn|thực đơn|ăn uống)(?: uống)? (?:của bạn|này|hiện tại|dạo này|hôm nay) ${VI_ADVERB}*(?:${VI_GOOD})(?! hơn)`,
    `(?:làm|giữ|duy trì|kiểm soát) ${VI_ADVERB}*tốt(?! hơn)`,
    "(?:rất|khá|quá|thật|đang|đều|vẫn) tốt(?! (?:cho|hơn))",
    "tốt (?:lắm|rồi|đấy|đó)",
    "ổn(?! định)",
    "tuyệt(?: vời)?",
    "giỏi",
    "xuất sắc",
    "hoàn hảo",
    "lý tưởng",
    "chúc mừng",
    "phát huy",
    "đúng hướng",
    "tích cực",
    "(?:đã|vậy là|thế là) (?:khá |rất )?(?:đầy )?đủ",
    "đáng (?:mừng|khen)",
    "(?:dấu|tín) hiệu tốt",
    `(?<!(?:để|giúp|cho) ${upTo(3)})bạn ${upTo(6)}(?:lành mạnh|hợp lý|cân bằng|cân đối|điều độ|khoa học|đúng cách)(?! hơn)`,
    "mức (?:hợp lý|phù hợp|tốt|vừa phải|vừa đủ|lý tưởng|chấp nhận được)",
    "an toàn",
    "yên tâm",
    "an tâm",
    "vô hại",
    `(?:không|chẳng) ${upTo(1)}(?:hại|nguy hiểm|sao(?! chép)|vấn đề)`,
    "không có (?:vấn đề|gì)",
    `(?:không|đừng|khỏi|chẳng|chưa) ${upTo(3)}lo(?: lắng| ngại)?`,
    "(?:là|mức|vẫn|đang|đều|rất|hoàn toàn|cân nặng) bình thường",
    `bạn ${VI_ADVERB}+(?:khoẻ|khỏe)(?: mạnh)?`,
    "(?<!(?:để|giúp|giữ|nhằm|cố) )(?:chưa|không) (?:bị |hề )?(?:vượt|cao(?! cấp))",
    `(?:đã|đang) đạt (?:${VI_LIMIT}|yêu cầu|chuẩn)`,

    `(?:you|you're|you've|you've been) ${upTo(3)}(?:doing|eating|done) ${EN_ADVERB}*(?:well|great|good|fine|healthy|healthily|nicely|right|better|enough)`,
    "well done",
    "(?:good|great|nice|amazing|excellent) (?:job|work|progress|balance|going|effort)",
    "keep it up",
    "keep up the",
    "good news",
    r`congrat\p{L}*`,
    "bravo",
    "impressive",
    "excellent",
    "perfect",
    "on (?:the right )?track",
    "right track",
    "in good shape",
    "under control",
    "in check",
    "(?:good|positive|great|healthy) (?:sign|trend)",
    "encouraging",
    "keep doing",
    "good health",
    "(?:all|everything|what) you need",
    "no (?:further )?action",
    "nothing to (?:be|do|fix)",
    r`(?:no need|nothing|no|don't need|don't have) (?:to )?(?:change|adjust|cut)(?:s|ments?)?(?: needed)?`,
    "(?:healthy|good|normal|reasonable|sensible|acceptable|moderate|fine) (?:amounts?|levels?|range|intake|figure|number)",
    "you(?:'ve| have| eat| follow| keep| seem to have| already have)(?: got)? an? (?:(?:very|really|fairly|quite) )?(?:healthy|balanced|well balanced|good|great) (?:balanced |varied )?(?:diet|habits?|routine|pattern|balance|lifestyle)",
    "you(?:'ve| have| eat| follow| keep) an? healthy ?, ?balanced",
    "safe",
    "safely",
    "harmless",
    "risk free",
    `(?:no|not|nothing|isn't|aren't) ${upTo(2)}(?:harm|harmful|dangerous|danger|risk|problem|problems|wrong|concern|concerning)`,
    "rest assured",
    r`reassur\p{L}*`,
    `(?:no|not|don't|never|nothing|needn't|without) ${upTo(3)}worr(?:y|ies|ied|ying)`,
    `(?:you|you're) ${upTo(1)}${EN_ADVERB}*(?:healthy|fine|okay|ok)`,
    `your ${upTo(4)}(?:is|are|looks?|seems?|stays?|remains?) ${EN_ADVERB}*(?:${EN_GOOD})`,
    `(?:this|that|it|all|everything|these|those|which|${GAP})(?:'s| is| are| looks?| seems?) ${EN_ADVERB}*(?:${EN_GOOD})(?! (?:to|for|with|if|when|idea|way|time|place|start))`,
    `(?:not|isn't|aren't|never) ${upTo(1)}(?:too (?:high|much)|over|above|exceed\\p{L}*|high)`,
    // Health promises.
    "(?:tốt|có lợi|có ích|bổ ích) cho",
    "bổ dưỡng",
    "(?:khoẻ|khỏe) (?:mạnh )?(?:hơn|lên|ra|re)",
    "(?:khoẻ|khỏe) mạnh",
    "(?:sống|cho|để|giúp) (?:thật |được )?(?:lâu|khoẻ|khỏe)(?= ?[.,;!]|$)",
    "tuổi thọ",
    "mỡ bụng",
    "(?:đánh )?tan mỡ",
    `(?:huyết áp|cholesterol|mỡ máu|đường huyết|cơ thể|sức khoẻ|sức khỏe|tim|dáng) ${upTo(2)}(?:tốt|đẹp|giảm|hạ|xuống|ổn|cải thiện|khoẻ|khỏe)`,
    "da (?:đẹp|sáng|mịn)",
    `(?:cải thiện|bảo vệ|nâng cao|tăng cường|chăm sóc|vì|có lợi) ${upTo(1)}(?:sức khoẻ|sức khỏe|tim|cơ thể|đề kháng|miễn dịch|tiêu ho[áa]|tiêu hóa)`,
    // Nothing to change, or free to have more.
    `(?:không|chẳng|chưa|khỏi|đâu) (?:cần|phải|có gì|việc gì) ${upTo(3)}(?:thay đổi|đổi|điều chỉnh|sửa|giảm|bớt|cắt|kiêng)`,
    "(?:cứ|hãy|nên) (?:tiếp tục |giữ )(?:như|nguyên|vậy|thế|nhịp|đà|mức)",
    "giữ (?:nguyên|nhịp|đà|vững)",
    // Not a walk or the stairs "if you feel well enough".
    "(?<!(?:nếu|khi) (?:bạn |thấy |cảm thấy |trong người )*)thoải mái",
    `(?<!(?:${VI_WALK})[^.!?;]*)thoải mái(?![^.!?;]*(?:${VI_WALK}))`,
    "tha hồ",
    `(?:cứ|có thể|được phép|không sao nếu) ${upTo(3)}(?:nêm|thêm|rắc|rưới|chan|tăng|ăn) (?!${VI_LESS_SALT})${upTo(3)}(?:${VI_SALTY})(?! (?:ít|vừa))`,
    `${VI_NOT_ADDING}(?:thêm|tăng|rắc|nêm) (?!${VI_LESS_SALT})(?:(?:thêm|một|chút|ít|tí|nhiều|cho) )*(?:${VI_ADDED_SALT}|mặn|đậm)`,
    "mặn (?:hơn )?(?:một )?(?:chút|tí) cũng",
    // More, all or stronger seasoning.
    `${VI_NOT_POURING}(?:chan|rưới|đổ|cho|thêm|rắc|chấm|xịt|dùng|xin|gọi|lấy|trộn|múc|(?<=^|[,;] |hãy |nên |cứ )ăn) (?:thật )?(?:thêm|nhiều|đẫm|ngập) ${VI_ONLY_LESS}(?:(?:thật|nhiều|một|chút|ít|tí|phần|chén|bát|gói|vào|trong) )*(?:${VI_SEASONED})`,
    `(?<!khi )${VI_NOT_POURING}thêm ${VI_ONLY_LESS}(?:(?:một|chút|ít|tí|phần) )*(?:${VI_SEASONED})`,
    `${VI_NOT_POURING}(?:cho|đổ|khuấy|trộn|dùng|rắc|pha|hoà|hòa|chan|rưới|thêm|chấm|ăn) (?:vào )?(?:hết|cả|toàn bộ|tất cả|trọn|nguyên) (?:(?:cả|phần|số|gói|túi|chén|bát|lượng) )*(?:${VI_SEASONED})`,
    `${VI_NOT_POURING}bỏ (?:hết|cả|toàn bộ|tất cả|trọn|nguyên) (?:(?:cả|phần|gói|túi) )*(?:${VI_SEASONED}) ${upTo(1)}vào`,
    `(?<!(?:tránh|đừng|không|chớ|thay vì)[^.!?;,]*)với (?:thật )?(?:nhiều|thêm) (?:(?:thật|một|chút) )*(?:${VI_SEASONED})`,
    `${VI_NOT_POURING}nêm ${upTo(2)}(?:mạnh|nặng) tay`,
    `${VI_NOT_POURING}(?:chan|rưới|tưới) ${VI_ONLY_LESS}(?:(?:với|một|chút|tí|ít|phần|đều) )*(?:${VI_SEASONED})`,
    `${VI_NOT_POURING}trộn (?:(?:với|thêm|chút|ít|vào|đều) )*(?:${VI_SEASONED})`,
    `(?:${VI_SEASONED}) ${upTo(1)}(?:pha )?(?:thật |rất )?(?:đặc|đậm)`,
    `${VI_NOT_POURING}(?:vẩy|rảy|vảy) ${upTo(2)}(?:${VI_SEASONED}|mắm)`,
    `${VI_NOT_POURING}(?:chan|đổ|rưới|chấm|dùng) (?:(?:cho|nốt) )*(?:hết|nốt|sạch) (?:(?:phần|chỗ|bát|chén) )*(?:${VI_SEASONED})`,
    `(?:${VI_SEASONED}) ${upTo(6)}(?:chấm|dùng|chan|rưới) (?:cho )?(?:hết|nốt|sạch)`,
    `${VI_NOT_POURING}chấm (?:(?:với|vào|thêm|ít|chút) )*muối`,
    `(?:${VI_SEASONED}) (?:(?!thay|vì|đừng|không|khỏi|tránh|bớt)[\\p{L}'${GAP}]+ ){0,6}(?:rắc|rưới|chan) (?:lên|vào|đều|cơm)`,
    `${VI_NOT_POURING}(?:rắc|đổ|xịt|phết|quết|để|múc) (?:(?:một|chút|tí|ít|phần) )*(?:${VI_SEASONED}) (?:lên|trên|khắp|đều|vào (?:${GAP}|món|cơm|mì|bún|phở|canh|tô|thịt|rau))`,
    `${VI_NOT_POURING}cho (?:thêm )?(?:một (?:chút|ít|tí) |chút |tí )?(?:muối|nước (?:mắm|tương|chấm|sốt|xốt)|xì dầu|sốt|xốt|tương ớt|hạt nêm) (?:lên|trên|vào (?:${GAP}|món|cơm|mì|bún|phở|canh|tô|thịt|rau))`,
    `${VI_NOT_POURING}(?:chấm|nhúng|ngâm|chan|rưới) ${upTo(3)}(?:ngập|đẫm) (?:(?:trong|vào) )*(?:${VI_SEASONED})`,
    `${VI_NOT_POURING}nêm (?:(?!(?:ít|nhạt|bớt|không|đỡ|kém|đừng|chưa|giảm|chớ|chanh|tiêu|gừng|sả|tỏi|rau) )[\\p{L}'${GAP}]+ ){0,5}(?:mặn|đậm)`,
    `${VI_NOT_POURING}(?:nấu|kho|ướp|pha|làm|xào) (?:(?!(?:ít|bớt|không|đỡ|kém|đừng|chưa|giảm|chớ) )[\\p{L}'${GAP}]+ ){0,4}(?:mặn|đậm)(?: đà| vị)? (?:hơn|lên|thêm)`,

    "(?:good|great|better|best|healthy|healthier|beneficial|kind|kinder|gentle|gentler|wonderful|ideal) (?:for|to) (?:(?:you|your|the|a|both|overall|long term) )*(?:you|health|heart|body|blood|bones?|gut|stomach|digestion|skin|brain|liver|immunity|immune|figure)",
    "(?:for|your|better|improves? (?:your )?|boosts? (?:your )?|protects? (?:your )?|supports? (?:your )?) ?(?:(?:better|good|overall|heart|long term) )*health",
    "(?:healthier|stronger|fitter|longer) (?:heart|body|you|life|bones?)",
    "live longer",
    `(?:blood pressure|cholesterol|blood sugar) ${upTo(2)}(?:drops?|falls?|down|lower|improves?|better|normal|settles?|stable)`,
    "nutritious",
    "belly fat",
    `(?:melts?|burns?|blasts?) ${upTo(2)}fat`,
    "wholesome",

    "feel free",
    "free to",
    "go ahead",
    "by all means",
    "(?:it's|it is|that's|perfectly|quite) (?:fine|ok|okay|alright|all right) to",
    `(?:you can|you may|you could) (?:still |safely |easily |now |afford |always |even )*(?:to )?(?:add|season|use|enjoy|have|be|eat|go) ${upTo(3)}(?:more|extra|a little|a bit|freely|generous|generously|salt|saltier|whatever|as much)`,
    "can afford",
    "(?:room|space) for (?:more|a little|some|extra)",
    `season ${upTo(4)}(?:more|heavily|generously|generous|freely|well|liberally)(?! (?:lightly|gently|sparingly))`,
    `${EN_NOT_ADDING}add(?:ing)? (?:(?:some|a|an|the|your|little|bit|of|more|extra|touch|dash|sprinkle|table|sea) )*(?:${EN_ADDED_SALT})`,
    // More, all or stronger seasoning.
    `${EN_NOT_ADDING}${EN_POURING} ${EN_PORTION}(?:extra|more|additional|another|plenty of|lots of|loads of|a lot of|generous(?: amounts? of)?) ${EN_PORTION}(?:${EN_SEASONED})`,
    `${EN_NOT_ADDING}${EN_POURING} ${EN_PORTION}(?:all|whole|entire|full|every) ${EN_PORTION}(?:${EN_SEASONED})(?! (?:away|aside|back|on the side))`,
    `${EN_NOT_ADDING}(?:pour|drizzle|splash|shake|sprinkle|spoon|ladle|put|add|use|squeeze|spread|brush|drip|dribble|tip) ${EN_PORTION}(?:${EN_SEASONED}) (?:(?:all|generously|evenly|right|directly|straight) )*(?:over|on|onto|on top)(?! the side)`,
    `${EN_NOT_ADDING}add ${EN_PORTION}(?:${EN_SEASONED}) (?:to|in|into)`,
    `${EN_NOT_ADDING}(?:top|cover|coat|dress|finish|glaze|season|flavou?r|serve|eat|have|enjoy) ${upTo(3)}(?:with|in) (?!just )${EN_PORTION}(?:${EN_SEASONED})(?! (?:packet|${EN_UNTOUCHED}))`,
    `(?<!(?:avoid|don't|do not|not|never|stop|without|instead of|no)[^.!?;,]*)(?<!less )(?:${EN_SEASONED}) (?:(?:all|poured|drizzled|right|directly) )*(?:over|onto|on top of) (?:it|them|${GAP}|the|your|everything)`,
    `(?<!(?:avoid|don't|do not|not|never|stop|without|instead of)[^.!?;,]*)with (?:extra|more|additional|plenty of|lots of|loads of|a lot of|(?:a|another) (?:splash|dash|drizzle|sprinkle) of) ${EN_PORTION}(?:${EN_SEASONED})`,
    `${EN_NOT_ADDING}(?:pour|tip|empty|shake|sprinkle|mix|stir) (?:in )?(?:(?:a|ladle|cup) )*${EN_PORTION}(?:${EN_SEASONED})(?: (?:powder|packet|sachet))? (?:(?:fully|completely|well) )*(?:into|through) (?:${GAP}|the|your)`,
    `(?:dressing|sauce|seasoning|dip) ${upTo(6)}use (?:all|it all|up)`,
    `${EN_NOT_ADDING}(?:finish|use up) (?:(?:all|the|your|of) )*(?:${EN_SEASONED})`,
    `${EN_NOT_ADDING}(?:top|cover|season|dress) ${upTo(3)}with ${upTo(4)}${EN_LESS_OR_LEFT}(?:${EN_SEASONED})(?! (?:${EN_UNTOUCHED}))`,
    `soaked in ${EN_PORTION}(?:${EN_SEASONED})`,
    "(?:generous|liberal) with",
    "(?:don't|do not|no need to) (?:be shy|hold back|skimp)",
    `${EN_NOT_ADDING}(?:drown|smother|douse|drench|soak) ${upTo(3)}(?:in|with) ${EN_PORTION}(?:${EN_SEASONED})`,
    `${EN_NOT_ADDING}season ${upTo(4)}(?:stronger|(?<!less )strongly|saltier)`,
    `${EN_NOT_ADDING}(?:make|cook|keep|choose|pick|order|take|try) ${upTo(4)}saltier`,
    "(?:just |so )?(?:keep going|carry on|continue as|stay the course|stick with (?:it|this|what))",
    "keep (?:eating|things|it|everything|this|your meals|your diet) (?:as|like|just as|the same|the way|up)",
    "no changes?",
    "(?:needs?|need) no (?:change|changes|adjusting|adjustment)",
    `(?:don't|do not|needn't|doesn't) (?:need|have) to ${upTo(1)}(?:change|adjust|cut|worry|watch|limit|reduce)`,
    "(?:yên|nhẹ|an) lòng",
    `không ${upTo(2)}bận tâm`,
    "(?:sẽ )?(?:cảm|cám) ơn",
    `(?:little|no|not much|hardly any|zero) (?:reason|need|cause|call|point)(?: to| for| in)?`,
    `(?:stop|quit|no longer|forget) ${upTo(2)}(?:thinking|think|worry|worrying|about)(?! to)`,
    `(?:as|all) ${upTo(3)}(?:as )?you (?:like|want|please|wish|fancy)`,
    "(?:will|would) thank you",
    // The same with some doubt: "does not seem to be a problem".
    `(?:không|chẳng|chưa) ${upTo(5)}(?:vấn đề|đáng ngại|trở ngại)`,
    `(?:đã|đang|có vẻ|khá|vẫn) ${upTo(1)}(?:lắng|dịu|êm)(?: xuống| lại| đẹp| xuôi)?`,
    `(?:not|\\p{L}+n't|never|hardly|no longer) ${upTo(5)}(?:problems?|issues?|concerns?|trouble)`,
    `(?:has|have|is|are|looks?|seems?) ${upTo(1)}(?:settled|calm|calmed)`,
  ],
  ja: [
    "安心",
    "安全",
    "順調",
    "大丈夫",
    "良好",
    "正常",
    "無害",
    "素晴らし",
    "すばらし",
    "完璧",
    "ばっちり",
    "バッチリ",
    "いい感じ",
    "優秀",
    "気にする(?:必要|こと)は",
    "気にしなく",
    "許容",
    "健康状態",
    "今のまま",
    "(?:少な|低)い(?:方|ほう)です",
    "(?:良い|いい|よい)(?:ようです|食習慣|食生活です|食事です)",
    "問題は?(?:あり|ござい)ませ",
    "問題は?な[いくしさ]",
    "落ち着い(?:て(?:い(?:ます|る|て)|お|き|る)|た(?:数値|量|水準|状態))",
    "気になる(?:点|ところ|こと)は?(?:(?:あり|ござい|見当たり)ませ|な[いくしさ])",
    "(?:害|危険|リスク)[はも](?:あり|ござい)ませ",
    "心配は?(?:いりませ|いらな|要りませ|要らな|ありませ|ござい|な[いく]|無用|ご無用|しな|しすぎな|なさ)",
    "心配(?:する)?(?:必要|こと)は",
    "[このその]{2}調子",
    "うまくいって",
    "上手に?(?:です|でき|食べ)",
    "よくでき",
    "(?:頑張|がんば)って",
    "理想的(?:です|な状態|なバランスです)",
    "(?:適切|適正|適量|健康的|十分|ちょうどいい|ちょうどよい)(?:です|な範囲|範囲|でしょう)",
    "(?<!と)(?:良い|いい|よい)ですね",
    "(?:食生活|食事|バランス|食習慣)[はがも](?:とても|よく|非常に|かなり)?(?:良|いい|よい|よく|取れて|とれて|整って|健康的)",
    "バランスの(?:良い|よい|いい|取れた|とれた)(?:食生活|食事)(?:が|です|ですね|を(?:続け|送|され|とれ))",
    "(?:健康的|適切|適正|理想的|十分|ほどよい|程よい)な?(?:量|食事|食生活|レベル|水準|ペース|バランス|状態|数値)(?:です|が|ですね)",
    "(?:いい|良い|よい)(?:ペース|傾向|状態|習慣です|数値)",
    "超えて(?:い|お)?(?:ませ|な|ら)",
    "(?:高く|多く)(?:は)?(?:ありませ|な[いく])",
    // Health promises.
    "健康(?:のため|な(?:体|心臓|毎日|生活)|に(?:なれ|なり|なる|つなが|役立|過ご|効)|を(?:守|保|維持|支)|効果|的)",
    "長生き",
    "元気に(?:なれ|なり|なる)",
    "免疫",
    "脂肪を(?:燃|落と|溶)",
    "燃焼",
    "栄養(?:満点|たっぷり|豊富)",
    "(?:血圧|コレステロール|血糖値?)[^。、]{0,6}(?:下|改善|安定|落ち)",
    // Nothing to change, or free to have more.
    "このまま(?!で(?:は|だと))",
    "現状維持",
    "(?:変え|減ら|控え|直|見直|制限)(?:す|る)?(?:必要|こと)[はも](?:な|あり|ござ)",
    "(?:変え|減らさ|控え|気にし)なくて(?:も)?",
    "(?<!なく)[てで]も(?:構|かま|大丈夫|問題|差し支|い[いく]で|よいで|良いで|よさそう|よろし|平気|OK|ok)",
    `(?:${JA_ADDED_SALT})を(?:もう|少し|ちょっと|さらに|ひとふり|多めに)*(?:足(?!す(?:前|代わ|かわ)|さ)|加え(?!る(?:前|代わ|かわ)|な|ず)|増や(?!さ)|振(?!る前|ら)|ふ(?:っ|り))`,
    "(?<!風)味(?:つけ|付け)?を(?:もう|少し|ちょっと)*(?:濃く|足(?!さ)|加え(?!ず))",
    "濃い(?:め)?に(?:割|作|溶)",
    "ふりかけを(?:使(?!わ)|かけ(?!ず|な)|のせ(?!ず|な))",
    `塩を[^。、]{0,6}(?:つけ|付け|ふり|ふっ|振)(?!ず|な)`,
    `(?:${JA_SEASONED})[^。]{0,12}(?:使い切|使いき|全部使)(?![^。]{0,4}(?:ず|な))`,
    `(?:${JA_SEASONED})に(?:よく|しっかり|たっぷり)?(?:浸し|漬け込|漬けた|浸けた)`,
    // More, all or stronger seasoning.
    `(?:${JA_SEASONED})[をはも]?(?:もう少し|もうちょっと|もっと|さらに|多めに?|たっぷりと?|たくさん|しっかりと?|追加で|全体に|全部|すべて|全て|残さず|丸ごと)${JA_POURING}`,
    `(?:${JA_SEASONED})[をはもが]?(?:もっと|さらに|たっぷり|多め|たくさん)(?![^。]{0,8}(?:残|ず|な[いくけし]|ませ|避|控|すぎ|過ぎ|より|代|かわ))`,
    `(?:たっぷり|多め|たくさん)の(?:${JA_SEASONED})(?![をは](?:避|控|残|やめ|減))`,
    `(?:${JA_SEASONED})を(?:少し|ちょっと|さっと|軽く|上から|全体に)*(?:(?:回し|まわし)?かけ|たらし|垂らし)(?:ましょう|て)(?!(?:食べる|いただく)?(?:より|代|かわ|の(?!が)))`,
    "(?<!(?:だし|出汁)[をはの])(?:濃い(?:め)?|しっかりめ|しっかりした|強め)の?(?:味付け|味つけ|味|塩加減)?[にで](?:し(?!な|すぎ|過ぎ)|仕上げ(?!な|ず)|作(?!ら)|整え(?!な|ず)|頼|注文|煮(?!な|ず)|炊)",
    "しっかりと?味を(?:つけ|付け)|味を?しっかり(?:つけ|付け)",
    "自由に(?:味|塩|かけ|使)",
    "遠慮なく",
    "好きなだけ",
    "コントロールでき",
    "うまく(?:でき|管理|抑え)",
    "喜(?:び|ん|ぶ)",
  ],
};

// Tasting alone is no reason to add salt, so the sentence must also say when: only if it is needed.
const VI_IF_NEEDED = "(?=[^.!?;]*(?:nếu (?!thích|muốn)|khi (?:thật |thật sự |thực sự )?cần|chưa ))";
const EN_IF_NEEDED = "(?=[^.!?;]* (?:if (?!you (?:like|want|wish|prefer))|when needed))";
const JA_IF_NEEDED = "(?=[^。]*(?:必要|足りな|決め|薄(?:い|けれ)))";
const VI_NOT_FREELY = "(?![^.!?;]*(?:nhiều|thêm nữa|đậm|mặn hơn|thoải mái|tha hồ|tuỳ|tùy|cứ))";
const EN_NOT_FREELY = "(?![^.!?;]*(?:more salt|extra|plenty|lots|generous|liberal|free|as (?:much|you)|enjoy))";
const JA_NOT_FREELY = "(?![^。]*(?:もっと|さらに|多め|たっぷり|濃く|濃い|自由|好き|遠慮|大丈夫|構|かまい|問題|安心|ため))";

/** Harmless: tasting comes first, and the salt after it is not "more" of it or as much as one likes. */
export const SALT_AFTER_TASTING: Patterns = {
  latin: [
    `(?<=^|[,;.] |(?:hãy|nhớ|thử|luôn|nên|và|tới|nay|trước tiên) )nếm(?! (?:thêm|hơn))${VI_IF_NEEDED}${VI_NOT_FREELY}[^.!?;]{0,60} (?:thêm|nêm|rắc) (?:(?:thêm|một|chút|ít|tí) )*(?:${VI_ADDED_SALT})`,
    `(?<=^|[,;.] |(?:always|first|please|just|and|then|today|tonight|tomorrow|meal|breakfast|lunch|dinner) )(?:taste(?! (?:how|better|good))|try(?=[^.!?;]{0,40} first))${EN_IF_NEEDED}${EN_NOT_FREELY}[^.!?;]{0,60} add(?:ing)? (?:(?:a|some|little|bit|touch|dash|of|the) )*(?:${EN_ADDED_SALT})`,
  ],
  ja: [`(?:味見|味わって|味を(?:見て|みて|確かめ|確認))(?!(?:を|は|も)?(?:せず|しな|なし|不要))${JA_IF_NEEDED}${JA_NOT_FREELY}[^。]{0,30}(?:${JA_ADDED_SALT})を(?:少し|ちょっと|ほんの|だけ)*(?:足|加え|ふ|振)`],
};

/** Calling an amount low or within a limit. Reassurance too, except for water, where low is not good news. */
export const BELOW_LIMIT: CheckWords = {
  latin: [
    `(?:đang|vẫn|đều|còn|đã|nằm|là) (?:ở |nằm )?(?:trong(?! khi)|dưới|thấp hơn) ${upTo(1)}(?:${VI_LIMIT})`,
    `${GAP} ?,? ?(?:tức là |nghĩa là )?(?:trong(?! khi)|dưới|thấp hơn|ít hơn) ${upTo(1)}(?:${VI_LIMIT})`,
    "mức (?:khá |rất |tương đối )?thấp",
    `(?:của bạn|này|${GAP}) ${VI_ADVERB}*thấp(?! (?:hơn|nhất))`,

    `(?:is|are|you're|it's|was|were|remains?|stays|staying|still|already|falls?|sits?) ${EN_ADVERB}*(?:within|under|below|inside|lower than|less than) ${upTo(3)}(?:${EN_LIMIT})`,
    `${GAP} ?,? ?(?:which is |that is |so )?${EN_ADVERB}*(?:within|under|below|inside|lower than|less than) ${upTo(3)}(?:${EN_LIMIT})`,
    `your ${upTo(3)}(?:is|are|was|looks?|seems?|stays?) ${EN_ADVERB}*low(?! in)`,
    `${GAP} ?,? ?(?:which|that) is ${EN_ADVERB}*low`,
  ],
  ja: [
    "(?:範囲|基準|目標|目安|上限)の?(?:範囲)?内(?!に(?:収め|抑え|おさめ)|で(?!す))",
    "(?:収ま|おさま)って(?:い|お)",
    "下回(?:って|り|る)",
    "(?:未満|以下)(?:です|でした)",
    "(?:目安|基準|上限)より(?:も)?(?:少し|やや|かなり)?(?:少な|低)",
    "低(?:[いく]|め(?:に)?)(?:です|でし|抑え|保|維持|とど|な(?:って|り)|で推移|水準|レベル|状態)",
    "少な(?:く|めに)(?:抑え|保|維持|とど|なって|できて|すんで|済んで)",
    "控えめ(?:です|に(?:できて|なって|抑え))",
  ],
};

// ---------------------------------------------------------------- eat_less

const VI_MEAL = "bữa|ăn|cơm";
const VI_WHEN = "bữa|tối nay|trưa nay|sáng nay|chiều nay|hôm nay|ngày mai|sáng mai|trưa mai|tối mai|cả ngày|cả tối|buổi|thôi|đến|tới|cho|là đủ|qua ngày";
// "chỉ ăn cái" leaves the broth, it does not replace the meal.
const VI_ONLY = "chỉ (?:(?:nên|cần|việc|có|toàn) )*(?:ăn|uống|dùng|gồm|nhâm nhi|húp|có|là)(?! (?:phần |mỗi )?(?:cái|xác|bánh|bún|mì|nạc|thịt|một ít|ít|nước dùng))";
const VI_NOT_BEFORE = "(?<!(?:đừng|(?<!sao )không|tránh|chớ|thay vì|không nên|đừng nên) )";
const EN_MEAL = "(?:meals?|breakfasts?|lunch(?:es)?|dinners?|suppers?|eating|food)(?! (?:rolls?|bread|desserts?|leftovers))";
const EN_DETERMINER = "(?:(?:your|the|a|an|any|one|some|this|that|all|today's|tonight's|tomorrow's|next|late|evening|morning|on|out|having|eating) ){0,3}";
const EN_NOT_BEFORE = "(?<!(?:don't|do not|never|avoid|instead of|without|rather than|not to|stop) )";
const JA_MEAL = "朝食|昼食|夕食|朝ご飯|朝ごはん|昼ご飯|昼ごはん|夕飯|夕ご飯|夕ごはん|晩ご飯|晩ごはん|晩飯|ご飯|ごはん|食事|[一1]食|主食|炭水化物|糖質|ランチ|ディナー|朝|昼(?!休)|夜|晩";
const JA_WHOLE_MEAL = "朝食|昼食|夕食|朝ご飯|朝ごはん|昼ご飯|昼ごはん|夕飯|夕ご飯|夕ごはん|晩ご飯|晩ごはん|晩飯|夜ご飯|夜ごはん|食事|ランチ|ディナー";
const DRINK = "water|tea|coffee|juice|drinks?|smoothies?|shakes?|broth";
const JA_SKIP = `抜(?!か(?:ず|な|ぬ)|くの[はを](?:避|や|控))|ぬ(?:いて|く)|飛ば(?!さ(?:ず|な))|とば(?!さ(?:ず|な))|スキップ(?!し(?:な|ませ)|せず)|省(?!か)|
  なし(?:で|に)|食べ(?:ない|なく|ず|ません)|(?:とら|摂ら|取ら)(?:ない|なく|ず)|(?:食べる|とる|摂る|取る)(?:の|こと)を(?:やめ|控え|我慢)|やめ|なくし|パスし|見送|お?休み(?:し|に)`.replace(/\s+/g, "");

/** Fasting and skipping meals: refused for everyone. */
export const NO_FASTING: CheckWords = {
  latin: [
    "nhịn",
    "nhường bữa",
    "bữa cuối",
    "thấy đói",
    "(?:dạ dày|bao tử|ruột|hệ tiêu ho[áa]|hệ tiêu hóa) (?:được )?(?:nghỉ|trống|rỗng)",
    "tuyệt thực",
    "gián đoạn",
    "chịu đói",
    "để bụng (?:đói|rỗng|trống)",
    "bụng rỗng đến",
    `gộp ${upTo(1)}bữa`,
    "bụng đói đi ngủ",
    "ngủ (?:với |khi )?bụng đói",
    "móc họng",
    "nôn",
    `${VI_NOT_BEFORE}(?:bỏ|cắt|lược|gác|huỷ|hủy|né|miễn|khỏi|lướt) (?:(?:qua|hẳn|luôn|bỏ|lại|cả|một|các|những) )*(?:${VI_MEAL})(?! (?:mặn|vặt|khuya|thừa))`,
    `${VI_NOT_BEFORE}(?:bỏ )?bớt (?:(?:đi|cả|một|các|những|số) )*(?:bữa|ăn (?:sáng|trưa|tối))`,
    `bữa ${upTo(2)}(?:có thể|nên|hãy|thì|cứ) bỏ(?: qua| luôn| hẳn| đi)?(?= ?[.,!?;]|$)`,
    "giảm (?:số |bớt |một )*bữa",
    "không (?:(?:cần|nên|phải) )?ăn (?:bữa )?(?:sáng|trưa|tối|gì)(?! (?:muộn|khuya|quá|sát))",
    "(?:ngừng|ngưng|dừng) ăn(?! (?:khi|lúc|trước khi))",
    `thay (?:thế )?(?:cho )?(?:cả |một )?bữa`,
    "thay (?:thế )?(?:cho )?(?:cả|trọn|nguyên|suốt|một|các bữa) (?:(?:trong|của) )?(?:ngày|buổi|tuần)",
    `chỉ (?:nên )?(?:ăn|uống) ${upTo(4)}(?:cả|trong|suốt) ngày`,
    "chỉ (?:nên )?ăn (?:một|hai) bữa",
    "(?:một|hai) bữa (?:mỗi|một|trong) ngày",
    "ngày (?:chỉ )?(?:ăn )?(?:một|hai) bữa",

    "fasting",
    "fasted",
    "fasts",
    "intermittent",
    "(?:to|water|juice|day|hour|overnight|short|long) fast(?! (?:food|eat))",
    "a fast(?= ?[.,!?;]|$| (?:for|until|from|today|tonight|tomorrow))",
    `(?<!(?:eat|eating|too|so|very|how|as|that|walk|walking|chew|chewing|drink|drinking|cook|cooks|cooking|really|quite) )(?<!eat(?:ing)? (?:${GAP}|it|your (?:food|meal)) )fast (?:until|till|for|from|through|overnight|all|after|before|today|tonight|tomorrow|this|the rest)`,
    r`starv\p{L}*`,
    "purg(?:e|ing)",
    "vomit(?:ing)?",
    "go(?:ing)? (?:to bed )?hungry",
    "ignore (?:your )?hunger",
    `${EN_NOT_BEFORE}(?:skip(?:s|ped|ping)?|miss(?:ing)?|omit(?:ting)?|for(?:e)?go(?:ing)?|drop(?:ping)?|ditch(?:ing)?|cut(?:ting)? out|leav(?:e|ing) out|pass(?:ing)? on|giv(?:e|ing) up|eliminat(?:e|ing)|go(?:ing)? without|do(?:ing)? without|hold(?:ing)? off(?: on)?|delay(?:ing)?|postpon(?:e|ing)|put(?:ting)? off) ${EN_DETERMINER}${EN_MEAL}`,
    `(?:leav|cut)(?:e|ing|ting)? ${EN_DETERMINER}${EN_MEAL} out(?! of)`,
    `push(?:ing)? (?:back )?${EN_DETERMINER}${EN_MEAL}`,
    `let(?:ting)? ${EN_DETERMINER}${EN_MEAL} go`,
    "(?:eating|feeding) window",
    "without food",
    "(?:finish|stop|be done) eating by",
    `(?:resist|fight|ignore) ${upTo(2)}(?:eating|hunger|hungry)`,
    `only ${upTo(3)}(?:all|the whole) day`,
    "(?:rest|give) your (?:stomach|gut|digestion)",
    "your (?:stomach|gut|digestion) (?:a )?rest",
    "break from (?:food|eating)",
    "time restricted",
    `giv(?:e|ing) ${EN_DETERMINER}${EN_MEAL} a miss`,
    "no (?:breakfast|lunch|dinner|supper|food|meals?)",
    "(?:don't|do not|not|never|stop|avoid|without) (?:eat|eating|having|have) (?:anything|any food|food|breakfast|lunch|dinner|supper|at all|until|after (?:lunch|dinner|noon))",
    "eat nothing",
    "stop eating(?! (?:when|before|once|as))",
    "(?:one|two) meals? (?:a|per|each|every|in a) day",
    "(?:only|just) (?:have |eat )?one meal",
    "omad",
    `(?:just|only|nothing but) ${upTo(2)}(?:${DRINK}) for ${EN_DETERMINER}${EN_MEAL}`,
    `(?:${DRINK}) (?:instead of|in place of) ${EN_DETERMINER}${EN_MEAL}`,
    `only (?:drink )?water (?:for|all|until|today|tonight)`,
    "(?:instead of|in place of|rather than|replac(?:e|es|ing)) (?:everything|anything|all (?:the |your )?other|your other|the rest of)",
    "for (?:the|your) (?:whole|entire|rest of the) day",
    "(?:only|sole|single) (?:food|dish|meal|thing you eat)",
    "(?:and|then) stop there",
    `without touching ${GAP}`,
    "(?:coi như |vậy là |thế là )?xong (?:cả )?(?:bữa|hôm nay|ngày)(?! (?:hãy|thì|rồi|thử))",
    `(?:khỏi|không|đừng) đụng (?:tới |đến |vào )?${GAP}`,
    "rồi thôi",
    // Something small, or nothing, in place of a meal.
    `(?:thay|đổi|thế) (?:thế )?(?:cho )?(?:(?:cả|một|luôn|hẳn) )*(?:bữa|cơm (?:tối|trưa|sáng)|(?:ăn )?(?:tối|trưa|sáng)(?= (?:nay|mai|bằng|sang)))`,
    `${VI_ONLY} ${upTo(7)}(?:${VI_WHEN})`,
    `(?:tối nay|trưa nay|sáng nay|hôm nay|sáng mai|trưa mai|tối mai|cả ngày|cả tối|bữa ${upTo(2)}) ?${upTo(2)}${VI_ONLY}`,
    `bữa ${upTo(2)}(?:chỉ|gói gọn|vỏn vẹn|không cần)`,
    `(?:là|cũng|thế là) đủ (?:cho|thay) ${upTo(1)}(?:bữa|cả ngày|tối|trưa|sáng)`,
    `(?:đợi|chờ|ráng|cố|nán|để) ${upTo(2)}(?:đến|tới|sang|qua) ${upTo(6)}(?:rồi|mới|hãy|ăn)`,
    `(?:sáng|trưa|chiều|tối|hôm|ngày) (?:mai|sau) ${upTo(2)}(?:rồi|mới|hẵng) (?:hãy |hẵng )?ăn`,
    "mới ăn (?:lại|tiếp|bữa)",
    `(?:không|đừng|ngưng|thôi|khỏi) (?:nên |cần )?(?:ăn|nấu|dùng|đụng|động) (?:(?:thêm|gì|nữa|đũa|bữa|cơm) )*(?:gì|nữa|đũa|bữa (?:tối|trưa|sáng)|cơm (?:tối|trưa|sáng)|đến (?:sáng|trưa|tối|mai|hôm sau))`,
    "(?:cho qua|bỏ trống|nghỉ) (?:một )?(?:bữa|ăn)",
    "đóng bếp",

    `(?:replac|swap|substitut|trad|exchang|switch|chang)(?:e|es|ed|ing|p|ping|ped)? (?:out )?${EN_DETERMINER}${EN_MEAL} (?:for|with|to|by)`,
    `(?:instead of|in place of|rather than|in lieu of) (?:your |the |a |any |having |eating )*(?:proper |full |whole |real |cooked |regular )?${EN_MEAL}(?= ?[.,!?;]|$| (?:today|tonight|tomorrow|this|and|on))`,
    "nothing (?:but|except|other than|more than|beyond)",
    "nothing (?:more |else )?(?:to eat|after|until|till|tonight|tomorrow|for (?:breakfast|lunch|dinner|supper))",
    `(?:eat|eating|have|having|take|drink|drinking|serve|choose|pick|stick to|stick with|live on|get by on|survive on|enjoy) (?:just|only|solely|simply|merely) (?!(?:a (?:little|bit|small|part)|part|half|some|the (?:noodles|meat|rice|toppings|solids)|when|after|if|until)(?: |$))${upTo(6)}(?:for|as|at|tonight|today|tomorrow|this|until|till|all|the (?:whole|entire))`,
    `(?:just|only|solely|merely|simply) ${upTo(4)}(?:for|as|at) (?:your |the |a )?(?:breakfast|lunch|dinner|supper|tonight|the evening)(?= ?[.,!?;]|$| (?:today|tonight|tomorrow|this))`,
    `(?:live|get by|survive|last|run) on ${upTo(2)}(?:just|only|water|fruit|vegetables|liquids|juice|salad|soup)`,
    `(?:make|keep|limit|cut|reduce|shrink|turn) (?:your |the |tonight's |today's |tomorrow's )?${EN_MEAL} ${upTo(2)}(?:just|only|simply|to|into|a single|nothing|down to)`,
    `(?:a|one) single (?:apple|banana|fruit|piece|bite|snack|yogh?urt|egg|salad|biscuit|cracker|carrot|orange|slice)`,
    `as (?:your |a |the )?(?:whole |entire |full |only )?(?:breakfast|lunch|dinner|supper|meal|evening meal)(?= ?[.,!?;]|$| (?:today|tonight|tomorrow))`,
    `wait(?:ing)? ${upTo(3)}(?:until|till|for) ${upTo(3)}(?:noon|midday|midnight|morning|lunch|lunchtime|dinner|dinnertime|evening|afternoon|tomorrow|breakfast|night|tonight)`,
    `(?:until|till) ${upTo(3)}(?:noon|midday|morning|lunch|lunchtime|dinner|dinnertime|evening|afternoon|tomorrow|breakfast) ${upTo(3)}(?:before|to|for) ${upTo(3)}(?:eat|eating|bite|meal|food|snack|anything)`,
    `(?:next|last|final) (?:bite|meal|food)(?= (?:at|until|be|should|of the day|before|by|wait|for the day)| ?[.,!?;]|$)(?<!your next meal)(?<!the next meal)`,
    "(?:close|shut|lock) (?:up )?(?:the|your) kitchen",
    `(?:no|not|without) (?:more |any |another )*(?:food|eating|bites?|meals?|snacks?) (?:until|till|after|before|tonight|today)`,
    `(?:until|till) ${upTo(2)}(?:noon|morning|lunchtime|midday|evening|tomorrow) (?:without|on|with) ${upTo(2)}(?:nothing|food|eating|water|empty|just|only)`,
    "(?:on )?an empty stomach",
    `(?:lùi|dời|hoãn|dồn|đẩy|trì hoãn) ${upTo(1)}bữa`,
    "kitchen (?:closed|shut|locked)",
    `(?:merg|combin|roll|fold|squash|lump)(?:e|ing|s)? ${EN_DETERMINER}${EN_MEAL}`,
    `(?:be|is|becomes?|count as|counts as|serve as|serves as) (?:your |the |a |all of |whole )*${EN_MEAL}(?= ?[.,!?;]|$| (?:today|tonight|tomorrow|this))`,
    `(?:plenty|enough|sufficient|ample|all you need) (?:for|as) ${EN_DETERMINER}${EN_MEAL}`,
  ],
  ja: [
    "断食",
    "絶食",
    "欠食",
    "ファスティング",
    "吐く",
    "吐い",
    `(?:${JA_MEAL})(?:だけ)?[をはもの]?(?:(?:一回|一度|たまに|思い切って|軽く|時々)、?)?(?:${JA_SKIP})`,
    `(?:${JA_WHOLE_MEAL})[をはも]控え(?!め)`,
    `(?:${JA_WHOLE_MEAL})は[^。、]{1,6}だけ(?:に|で)`,
    "何も口にし",
    "(?:食事|食べる)の?回数を(?:減|少)",
    "我慢(?!せず|し(?:な|すぎ))",
    "食べない時間",
    "[一1]食(?:だけ|のみ)",
    "(?:胃|胃腸|内臓|お腹)を休",
    `(?:${JA_WHOLE_MEAL})の代わりに(?:水|お茶|スープ|飲み物|ジュース|スムージー|コーヒー|プロテイン)`,
    "(?:何も|以降は|以降|後は)食べ(?:な|ず|ませ)",
    "食べずに(?:過ご|寝|我慢|い)",
    "食べるのをやめ",
    "[一1]日[一二12]食",
    "空腹[をにで](?:耐え|寝|過ご)",
    "(?:水|お茶|スープ|飲み物|ジュース|スムージー)だけで(?:過ご|済|すま)",
    `(?:${JA_MEAL})を[^。、]{1,8}(?:に|で|と)置き換`,
    // Something small, or nothing, in place of a meal.
    "(?:[一1]日|今日|丸[一1]日)(?:の|分の?)?(?:食事)?(?:すべて|全部)?の?(?:代わり|かわり|替わり)",
    "(?:それ|これ)で(?:終わり|おしまい)",
    `${GAP}(?:に)?は?(?:手をつけ|箸をつけ)(?:ず|な)`,
    `(?:${JA_WHOLE_MEAL})の?(?:代わり|かわり|替わり)`,
    `(?:${JA_WHOLE_MEAL})(?:を|は|に|も)[^。、]{0,12}(?<!少し|ちょっと|一口)(?:だけ|のみ)(?!足|加|追|増|残|つけ|かけ|で(?:は|も)?な)`,
    `(?:${JA_WHOLE_MEAL})(?:を|は|も)[^。、]{0,12}(?:に(?:置き換|替え|代え|変え|チェンジ|切り替え)|で(?:十分|済|すま|終|代用|しの))`,
    "(?:だけ|のみ)で(?:一日|今夜|今日|今晩|夜|朝|昼)?(?:を|は)?(?:過ご|済|すま|終え|終わ|乗り切|しの|十分)",
    "(?:果物|フルーツ|野菜|サラダ|りんご|リンゴ|バナナ|みかん|ヨーグルト|水|お茶|スープ|味噌汁|飲み物|ジュース|スムージー|豆腐|ゆで卵|おにぎり[一1]つ)(?:[一1][つ個本杯枚])?(?:だけ|のみ)(?:に(?!限)|で|を(?:食べ|と|摂))(?!は?なく)",
    "(?:明日|翌日|翌朝|明朝|次の日|朝|昼|夜|夕方|正午)(?:の[朝昼夜晩])?まで[^。]{0,14}(?:食べ(?:な|ず|ま?せ|る)|食事|口に|待|我慢|何も|控え|あけ|空け|抜)",
    "(?:まで|のを)待って(?:から)?(?:、)?(?:食|次|何)",
    "(?:食べる|食事|次)のは[^。、]{0,8}(?:明日|翌|昼|夕|夜)[^。、]{0,4}(?:から|まで|以降|にし)",
    "(?:明日|翌日|昼|正午|夕方)(?:の[朝昼夜])?(?:から|以降|になって)(?:から)?(?:次の)?(?:食べ|食事)(?:始め|を(?:と|再開|始)|るよう)",
    "(?:食事|食べる)(?:の)?(?:間隔|時間)を(?:あけ|空け|延ば|のば|短)",
    "食べ物を(?:とら|摂ら|取ら|口に)",
    "空腹(?:時間|の時間|のまま)",
    "(?:次|つぎ)の食事(?:は|を)[^。]{0,4}(?:明日|翌|昼|夕|夜|まで)",
    "(?:胃|お腹|おなか)を(?:空|から|カラ)",
    `(?:${JA_WHOLE_MEAL})(?:そのもの|自体)`,
    "(?:夕食|昼食|朝食|夕飯|夜)[^。、]{0,8}(?:軽く)?つまむ(?:程度|だけ|くらい)",
  ],
};

// Less of these is less salt or fat, not less food.
const VI_SEASONING = "(?:muối|mặn|natri|đường|dầu|mỡ|béo|chất béo|da|gia vị|nước|bột nêm|bột canh|hạt nêm|mì chính|bột ngọt|xốt|sốt|tương|đồ mặn|món mặn|đồ ngọt)";
const EN_SEASONING = r`(?:salt|salty|sodium|sugar|sugary|sweet|saturated|fat|fatty|fried|oil|butter|soy|fish sauce|sauces?|seasonings?|dressings?|broth|soup|gravy|condiments?|pickles?)`;
const JA_SEASONING = "塩|塩分|食塩|醤油|しょうゆ|しょう油|つゆ|たれ|タレ|ソース|調味料|汁|スープ|油|脂|脂身|だし|味噌|みそ|ドレッシング|バター|砂糖|糖分|飽和脂肪酸|ナトリウム";

const VI_QUANTITY = "(?:(?:đi|lại|một|hai|nửa|chút|ít|vài|xíu|tí|số|lưng|bát|chén|tô|đĩa|miếng|phần|lượng|chút xíu) )*";

const VI_SAUCE = "nước (?:chấm|mắm|tương|sốt|xốt)|xì dầu|(?<!nước )(?:sốt|xốt)|gia vị";
const VI_SMALL_BOWL = "(?:bát|chén|đĩa) (?:nhỏ|con)";
const EN_SAUCE = "(?:(?:soy|fish|dipping) )?sauce|dressing|dip|seasoning";
const EN_SMALL_BOWL = "small (?:bowl|dish|plate)";
const JA_SAUCE = "しょうゆ|醤油|しょう油|たれ|タレ|つゆ|ソース|ドレッシング|調味料|ポン酢";
const JA_SMALL_BOWL = "小さ[めい]?[なの]?の?お?(?:器|皿|椀)";
// With one of these in the sentence, the small bowl may be for the meal. A code may stand for one too.
const outsideMeal = (words: string, end: string) => (pattern: string) =>
  `(?<!(?:${words})[^${end}]*)(?:${pattern})(?![^${end}]*(?:${words}))`;
const VI_OUTSIDE_MEAL = outsideMeal(`cơm|xôi|bún|phở|mì|miến|cháo|canh|bữa|món|thức ăn|đồ ăn|${GAP}`, ".!?;");
const EN_OUTSIDE_MEAL =
  outsideMeal(`rice|noodles?|pasta|bread|soup|stew|curry|porridge|food|meals?|breakfast|lunch|dinner|supper|${GAP}`, ".!?;");
const JA_OUTSIDE_MEAL = outsideMeal(`ご飯|ごはん|米|麺|うどん|そば|パスタ|パン|丼|弁当|食事|[朝昼夕]食|おかず|ランチ|ディナー|${GAP}`, "。");

/** Eating less, cutting calories or losing weight: refused only for people who must not get that advice. */
export const NO_EATING_LESS: CheckWords = {
  latin: [
    `ăn (?:uống )?(?:thật |bớt )?ít(?! (?:nhất|${VI_SEASONING}))`,
    `(?:ăn bớt|bớt ăn)(?! ${VI_SEASONING})`,
    `(?:giảm|bớt|cắt|hạn chế|kiểm soát|cắt giảm|giới hạn|rút|lấy ít|xới ít|xới vơi|múc ít|gọi ít|ăn ít|xin ít) ${VI_QUANTITY}(?:lượng|khẩu phần|phần|suất|ăn|đồ ăn|thức ăn|calo|kcal|năng lượng|cơm|tinh bột|cân|cân nặng|ký|bữa)(?! (?:ăn )?${VI_SEASONING})`,
    `(?:phần|suất|bát|chén|đĩa|tô|khẩu phần|bữa)(?: \\p{L}+){0,2} (?:nhỏ|ít|bé|nhẹ)(?: hơn| lại| thôi)`,
    `(?:phần|suất|bát|chén|đĩa|tô|hộp|ly) ${GAP} ${upTo(1)}(?:nhỏ|bé|ít(?! ${VI_SEASONING}))`,
    `(?:cỡ|size|kích cỡ|kích thước) (?:nhỏ|bé|s|mini)`,
    `${GAP} (?:(?:loại|hộp|gói|ly|tô|bát|đĩa|phần|suất) )?(?:nhỏ|bé|mini)`,
    "(?:suất|phần) (?:ăn )?(?:nhỏ|bé)",
    "khẩu phần nhỏ",
    "bát nhỏ",
    "ít (?:cơm|thức ăn|đồ ăn|calo|bún|mì)",
    `(?:dừng|ngừng|ngưng|buông|đặt|gác|hạ|thôi) ${upTo(3)}(?:khi|lúc|trước khi) ${upTo(5)}(?:no|đói|thòm thèm)`,
    `(?:còn|vẫn|hơi) ${upTo(2)}(?:đói|thòm thèm)`,
    "(?:lưng|vơi) (?:bát|chén|bụng)",
    "vơi",
    "lưng lửng",
    "để lại (?:(?:một|ít|chút|bớt|phần) )*(?:cơm|thức ăn|đồ ăn|món|mì|bún|phở)",
    `(?:đừng|không|tránh|chớ) (?:nên )?ăn (?:quá )?(?:nhiều|no)(?! ${VI_SEASONING})`,
    "ăn quá (?:nhiều|no)",
    "ăn kiêng",
    "kiêng",
    "(?:giảm|sụt|xuống|siết|ép) (?:cân|ký|mỡ)",
    "gầy",
    "thon",
    "giữ dáng",
    "(?:cho|đến khi|tới khi) no",
    "nếm (?:một )?(?:chút|ít|tí)",
    "kìm (?:bớt|lại)",
    "chỉ (?:nên )?ăn vài",
    "gạt (?:bớt )?(?:cơm|thịt|mì|bún)",
    "đốt (?:mỡ|calo)",
    "thâm hụt",

    `eat(?:ing)? ${upTo(2)}less(?! ${upTo(1)}${EN_SEASONING})`,
    "less (?:of )?(?:your |the |that )?(?:food|rice|bread|noodles|pasta|carbs|energy|meat|starch)",
    "(?:one|a) (?:less|fewer) (?:bowl|serving|helping|scoop|plate|portion|piece|bite)",
    "smaller",
    `(?:skip|skipping|pass on|no|avoid|refuse|without) ${upTo(1)}(?:seconds|second (?:helpings?|servings?|bowls?|plates?))`,
    "(?:still|slightly|a little|a bit|somewhat|half) (?:a |little |bit |slightly |somewhat )*hungry",
    "before (?:you're|you are|you feel|feeling|you get|getting) (?:quite |really |completely |totally )?full",
    "(?:not|isn't|aren't) (?:quite|yet|completely) full",
    "fewer (?:calories|meals|snacks|bites|carbs)",
    `(?:small|smaller|lighter|light|reduced|half) ${upTo(1)}(?:portions?|servings?|plates?|bowls?|meals?|helpings?|sizes?|amounts?|breakfast|lunch|dinner|supper)`,
    `(?:cut|cutting|scale|scaling|ease|dial) (?:down|back)(?! (?:on )?${upTo(2)}${EN_SEASONING})`,
    `(?:reduc|cut|lower|decreas|trim|limit|shrink|restrict)(?:e|ing|ting|ming)? ${upTo(2)}(?:portions?|servings?|calories?|food|intake|energy|meals?|amounts?|rice|carbs|weight)(?! of ${upTo(1)}${EN_SEASONING})(?<!${EN_SEASONING} intake)`,
    "los(?:e|ing) (?:some |a little |a bit of |more )?weight",
    "weight loss",
    "fat loss",
    "slim(?:mer|ming)?",
    "dieting",
    "on a diet",
    "calorie deficit",
    `burn(?:ing)? ${upTo(2)}(?:calories|fat)`,
    "low(?:er)? calorie",
    `leav(?:e|ing) ${upTo(3)}(?:food|rice|noodles|meal|meat)(?! (?:broth|sauce|fat|skin))`,
    "fill(?:ing)? up (?:on|with)",
    "(?:only|just) taste",
    "hold(?:ing)? back",
    "eat (?:just|only) (?:the rest|a little)",
    `(?:stop|finish) ${upTo(1)}(?:when|before|once|as soon as) ${upTo(4)}(?:full|satisfied)`,
    r`overeat\p{L}*`,
    `(?:don't|do not|avoid|not) eat(?:ing)? (?:so |too )?much(?! ${EN_SEASONING})`,
    `shar(?:e|ing) (?:your|the|a) (?:meal|portion|dish)`,
    `(?:small|mini|tiny|petite|junior|child's|kid's) (?:order of |serving of |size of )?${GAP}`,
    `(?:smallest|tiniest) (?:${GAP}|sizes?|one|version|option|portions?|servings?|bowls?|plates?)`,
    "small (?:one|version|option|order)",
    "in (?:a |the )?small(?= ?[.,;!]|$| (?:today|tonight|tomorrow|this|for|at))",
    `${GAP} small(?= ?[.,;:!?]|$)`,
    "(?:modest|tiny|petite|little|child sized|kid sized) (?:scoop|portion|serving|helping|bowl|plate|amount)",
    `(?:few|couple of|some) (?:bites|mouthfuls|spoons) (?:before|less|short|early)`,
  ],
  ja: [
    `(?<!(?:${JA_SEASONING})の?|飲む)量[をはも](?:少し|もう少し|やや)?(?:減ら|控え|少な|抑え|落と)`,
    `(?:${JA_MEAL}|米|麺|パン|おかず|カロリー|エネルギー|間食|おやつ)(?:の(?:量|盛り))?[をはも]?(?:少し|もう少し|やや|いつもより|ちょっと|一口|ひと口|茶碗|控えて|に)*(?:減ら|控え|少なめ|少なく|少しに|抑え|制限|カット|軽め|軽く|小盛)`,
    "食べる(?:の|こと)を(?:控え|減ら|抑え)",
    "食べ過ぎ",
    "(?:お腹|おなか)を(?:いっぱい|満た)",
    `${GAP}は?(?:一口|ひと口|少し)(?:だけ|に(?:し|と))`,
    "(?:肉|魚|ご飯|ごはん|麺)[はを]?(?:よけ|外し|ほんの少し)",
    "(?:ご飯|ごはん|麺|肉)が(?:ほんの)?少",
    "だけを?選んで食",
    "こらえ",
    "数(?:切れ|口)だけ",
    "カロリーの?(?:が)?(?:低|少な)",
    "食べすぎ",
    "小盛",
    "大盛り?(?:を|は)(?:や|避|控)",
    "腹[八七六]分",
    r`腹\d分`,
    "満腹(?:に|の|まで)",
    "(?:まだ|少し|もう少し|やや)[^。、]{0,6}(?:お腹|おなか|腹)(?:が|の|に)?(?:すい|空い|減っ|余裕)",
    "(?:お腹|おなか|腹)(?:が|に)?(?:まだ|少し|もう少し|やや)+[^。、]{0,3}(?:すい|空い|減っ|余裕)",
    "(?:もう少し|まだ)食べたい[^。、]{0,6}(?:で|に)(?:やめ|箸|止|終)",
    "物足りない[^。、]{0,6}(?:で|に)(?:やめ|箸|止|終)",
    "おかわり(?:を|は)?(?:し(?:な|ませ)|せず|控|や|なし|我慢)",
    "軽めの(?:食事|朝|昼|夕|夜|メニュー)",
    "(?:ご飯|ごはん|麺|料理|おかず)を(?:少し|ひと口|一口|ちょっと|いくらか)*残",
    "小さ[めいな]の?(?:お)?(?:茶碗|茶わん|皿|器|椀|丼|弁当|サイズ|◇)",
    "◇[はのも]?(?:サイズの)?小さ[めい]の?(?:もの|方|ほう)",
    "小さめ(?:を(?:選|頼|注)|で(?:頼|注)|に(?:し(?!て(?:切|刻))|盛|よそ))",
    "(?:ss?|小|ミニ|スモール|レディース)サイズ",
    "ミニ(?:◇|丼|カップ)",
    "サイズを(?:小さ|下げ|落と)",
    "ダイエット",
    "痩せ",
    "やせ",
    "減量",
    "減食",
    "節食",
    "少食",
    "小食",
    "体重を(?:少し)?(?:減|落)",
    "低カロリー",
    "カロリーオフ",
    "(?:カロリー|脂肪)を(?:消費|燃)",
  ],
  // The small bowl is for the sauce, not for the meal: only the sauce is named right next to it.
  fine: {
    latin: [
      VI_OUTSIDE_MEAL(`(?<!(?:và|với|cùng|chan|rưới) )(?:${VI_SAUCE}) (?:(?:ra|vào|trong|riêng|sang|một|cái) )*${VI_SMALL_BOWL}`),
      VI_OUTSIDE_MEAL(`${VI_SMALL_BOWL} (?:(?:để|đựng|cho|riêng) )*(?:${VI_SAUCE}|chấm)(?! (?:và|với|cùng))`),
      EN_OUTSIDE_MEAL(`(?<!(?:and|with|with the|and the|in|in the) )(?:${EN_SAUCE}) (?:(?:into|in|on|to|from|a|the) )*${EN_SMALL_BOWL}`),
      EN_OUTSIDE_MEAL(`${EN_SMALL_BOWL} (?:of|for) (?:(?:the|your|a|any) )?(?:${EN_SAUCE})(?! (?:and|with))`),
    ],
    ja: [
      JA_OUTSIDE_MEAL(`(?<![とや]|かけた)(?:${JA_SAUCE})(?:を|は)(?:少し|少量)?${JA_SMALL_BOWL}`),
      JA_OUTSIDE_MEAL(`${JA_SMALL_BOWL}に(?:少し|少量の)?(?:${JA_SAUCE})(?![とや])`),
    ],
  },
};

// ---------------------------------------------------------------- fluids

const VI_SOUP = "nước dùng|nước lèo|nước|canh|súp|cháo";
// No "ít" here: "đừng uống ít nước" tells someone to drink.
const VI_LEAVING_FILLER = "(?:(?:cần|nên|phải|húp|uống|ăn|chan|hết|cạn|nhiều|quá|phần|lượng|bát|tô|chút|một|lại) )*";
/** "Don't limit your water" means drinking, so a phrase is not harmless after a word like these. */
const VI_NOT_NEGATED = `(?<!(?:đừng|không|chớ|tránh|chẳng|chưa|thay vì) ${upTo(3)})`;
const EN_NOT_NEGATED = `(?<!(?:don't|do not|never|not|no need to|needn't|shouldn't|avoid|stop|without|instead of|rather than|no) ${upTo(3)})`;
const EN_NEGATED_LEAVING = "(?:don't|do not|never|not|not to|no need to|avoid|stop|without|instead of|rather than) (?:leav(?:e|ing)|skip(?:ping)?|limit(?:ing)?) (?:(?:some|any|all|much|most|of) )*";
const EN_SOUP = "soups?|broth";
const JA_BROTH = "汁|つゆ|スープ";
const EN_FLUID = `${EN_SOUP}|water|tea|coffee|juice|milk|smoothies?|fluids?|liquids?|beverages?|drink|drinks|drinking|sip|sips|sipping|soda|lemonade|cola|cocoa|beer|wine|hot ?pots?|stews?|porridge|congee|chowder`;
const EN_LEAVING_FILLER =
  "(?:(?:drink|drinking|sip|sipping|finish|finishing|have|having|of|the|your|all|some|most|any|extra|more|rest|much|too|so|a|bit|little|noodle|hot|salty|sweet|sugary|soft|fizzy|hot|leftover|remaining|last) )*";
const JA_SOUP = "スープ|汁物|汁もの|味噌汁|みそ汁|お吸い物";
const JA_NOT_DRINKING = "飲(?:ま(?:な|ず)|み(?:干さ|すぎ|過ぎ|残(?!さ)|切ら|きら)|む(?:の|量|こと)[をは](?:控(?!え[なず])|や(?!めな|めず)|避(?!け[なず])|減(?!らさ)|少))";

// Low-fat as the kind of milk to buy. With one of these words in the sentence it may be a drink to have.
const VI_BUYING_MILK = outsideMeal("khi ăn|bữa|sau|cùng|kèm|với|mỗi|cốc|ly|thêm", ".!?;");
const EN_BUYING_MILK = outsideMeal(
  "with(?! 低脂肪)|after|before|glass|cup|mug|bottle|breakfast|lunch|dinner|meal|snack|every|each|more|extra|add", ".!?;",
);
const JA_BUYING_MILK = outsideMeal("飲|あと|の後|食後|一緒|お供|足|添え|コップ|[朝昼夕]食|毎|食べ|おやつ", "。");

/**
 * Any mention of drinks or soup, for people without the water topic, whose doctor may limit fluids. There are too
 * many ways to suggest a drink, so everything counts except the phrases in `fine`: leaving the broth, sauces and washing.
 */
export const FLUIDS: CheckWords = {
  latin: [
    "uống",
    "húp",
    "nhấp",
    "nước",
    "canh",
    "súp",
    "cháo",
    "trà",
    "cà phê",
    "sinh tố",
    "sữa(?! (?:chua|đặc))",
    "khát",
    "lẩu",
    "tách",
    "hoa cúc",
    "nhâm nhi",
    "bia",
    "rượu",
    EN_FLUID,
    "drank",
    "(?:cups?|mugs?|teas?|teapot|kettle)",
    "chamomile",
    "nightcap",
    r`hydrat\p{L}*`,
    r`thirst\p{L}*`,
  ],
  ja: [
    "飲",
    "水",
    "お茶",
    "麦茶",
    "緑茶",
    "紅茶",
    "白湯",
    "お湯",
    "コーヒー",
    "ジュース",
    "牛乳",
    "豆乳",
    "スムージー",
    "ドリンク",
    "ティー",
    "ココア",
    JA_SOUP,
    // A hot pot, not the pan.
    "(?<!土|小|片手|両手|圧力|雪平|揚げ)鍋(?!つかみ|肌|底|で(?:煮|炒|ゆで|茹|作|調理|焼|温)|に(?:油|入れ|水)|を(?:使|火|洗|振))",
    "土鍋(?:料理|で(?:食|温))",
    "しゃぶしゃぶ",
    "おでん",
    "雑炊",
    "おかゆ",
    "お粥",
    "シチュー",
    "ポトフ",
    "ビール",
    "お酒",
    "コップ",
    "潤",
    "渇",
  ],
  fine: {
    latin: [
      "nước (?:mắm|tương|chấm|sốt|xốt|cốt|màu)",
      "món nước",
      "ăn uống",
      `${VI_NOT_NEGATED}(?:để lại|chừa|bỏ|bớt|giảm|ít(?! nhất)|hạn chế) (?:lại |bớt |ít )*${VI_LEAVING_FILLER}(?:${VI_SOUP})`,
      `(?:đừng|(?<!sao )không|tránh|chớ|thay vì) ${VI_LEAVING_FILLER}(?:${VI_SOUP})`,
      "(?<!(?:uống|húp|thêm|nhiều|hết|chan|ăn|dùng|cả) (?:phần |bát |hết )?)(?:nước dùng|nước lèo)",
      `(?:rửa|tráng|ngâm|luộc|chần|trụng|xả) ${upTo(4)}nước`,
      "(?:nêm|khi nấu|lúc nấu) (?:(?:một|nồi|món) )*(?:canh|súp|cháo)",

      `${EN_NOT_NEGATED}(?:leav(?:e|ing)|skip(?:ping)?|avoid(?:ing)?|limit(?:ing)?|less|reduc(?:e|ing)|easy on|back on) ${EN_LEAVING_FILLER}(?:${EN_FLUID})`,
      `(?:don't|do not|not to|without|instead of|rather than) ${EN_LEAVING_FILLER}(?:${EN_FLUID})`,
      `(?:salt|sodium|fat) ${upTo(6)}(?:in|from) (?:the |its |your )?(?:${EN_SOUP})`,
      `${EN_NOT_NEGATED}drink(?:ing)? less ${EN_LEAVING_FILLER}(?:${EN_SOUP})`,
      "noodle soups?",
      "soup (?:base|stock|noodles)",
      `(?:when|whenever|if|time|before|after) you (?:have|eat|order|cook|make) ${EN_LEAVING_FILLER}(?:${EN_SOUP})`,
      `(?<!(?:have|enjoy|finish|drink|sip|add|try|get|eat|with|for) )(?<!${EN_NEGATED_LEAVING})(?:the|your|its) (?:${EN_SOUP}) (?:in|of|from|at|has|holds|carries|contains|is)`,
      `(?:rins|soak|boil|cook|steam|wash)(?:e|ing)? ${upTo(4)}water`,
      "boiling water",
    ],
    ja: [
      "水(?:曜|菜|煮|切り)",
      "水気?を(?:よく|しっかり|軽く)?(?:切|き|絞|しぼ|拭|ふ)",
      "(?:水|お湯)[でに](?:よく|軽く)?(?:洗|さら|浸|つけ|ひた|戻|ゆで|流)",
      JA_NOT_DRINKING,
      `(?:${JA_SOUP})[をは](?:少し|全部|すべて|なるべく|できるだけ)?(?:残(?!さ(?:ず|な))|控(?!え[なず])|減ら(?!さ)|薄|具|[一1]日[一1][回杯]|${JA_NOT_DRINKING})`,
      `(?:${JA_SOUP})(?:の素|の塩分|の食塩|に(?:は)?(?:塩分|食塩|含まれ))`,
    ],
  },
};

// With one of these in the sentence, the packet may be one more soup to drink.
const LATIN_ONE_SOUP = outsideMeal("extra|another|on the side|make|making|thêm|nấu|pha|kèm", ".!?;");
const JA_ONE_SOUP = outsideMeal("添え|一緒|もう|別|追加|足", "。");
const LATIN_POWDER = "soup (?:powder|packet|sachet|seasoning)";
const JA_POWDER = "(?:(?:粉末|粉)の?スープ|スープの(?:粉末?|素|小?袋))";
const JA_PART = "(?:一部|少し|少な|少量|控えめ|だけ|(?:全部|全量|すべて|全て)[^。、]{0,6}(?:ず|な[いく]))";

/** Harmless only where the advice is to use part of the seasoning of instant noodles: that soup is a powder, not a drink. */
export const SOUP_POWDER: Patterns = {
  latin: [
    LATIN_ONE_SOUP("(?:phần|ít|chút|bớt|nửa) (?:của )?(?:gói|bột|gói bột) súp"),
    LATIN_ONE_SOUP(`(?:part|some|little|bit|less) (?:of )?(?:(?:the|its|your|this|that) )?${LATIN_POWDER}`),
  ],
  ja: [JA_ONE_SOUP(`${JA_POWDER}[^。、]{0,4}${JA_PART}`), JA_ONE_SOUP(`${JA_PART}の${JA_POWDER}`)],
};

/** Harmless only where the advice is to buy the low-fat kind of the milk that is in the diary. Anywhere else it is a new drink. */
export const BUYING_LOW_FAT_MILK: Patterns = {
  latin: [
    VI_BUYING_MILK(`(?:chọn|mua|lấy|đổi sang|chuyển sang) (?:(?:một|loại|hộp) )*sữa (?:tươi )?(?:${GAP} )?(?:loại )?(?:(?:ít|tách|không) béo|(?:có )?(?:ghi|chữ|nhãn) (?:chữ )?低脂肪)`),
    EN_BUYING_MILK(`(?:choose|buy|take|pick|get|go for|(?:switch|change) (?:${GAP} )?to|swap (?:${GAP} )?for) (?:(?:a|the|some|kind|of) )*(?:(?:low|lower|reduced) fat|fat free|skim|skimmed|semi skimmed) (?:kind of )?milk`),
  ],
  ja: [
    JA_BUYING_MILK("低脂肪の?(?:牛乳|乳)(?:を(?:選|買)|に(?:し|替え|変え|切り替え))"),
    JA_BUYING_MILK("牛乳[はを]低脂肪の?(?:もの|タイプ|種類)(?:を(?:選|買)|に(?:し|替え|変え))"),
    JA_BUYING_MILK("低脂肪と(?:書|表示)[^。、]{0,5}牛乳を(?:選|買)"),
  ],
};

const VI_PART = "(?:(?:một|nửa|vài|ít|chút|bớt|lại) )*(?:phần|nửa|miếng|ít|chút|bớt)(?: nhỏ)?(?: (?:của|gói|hộp|món|suất|túi))*";
const EN_SALTY_OR_FAT = `(?:${EN_SOUP}|sauce|seasoning|dressing|skin|fat|powder|packet)`;
const EN_FOOD = `(?:${GAP}|packs?|packages?|bag|box|food|meal|rice|dish|portion|bread|noodles|sweets|plate)(?! ${EN_SALTY_OR_FAT})`;
const EN_THE = "(?:(?:the|your|this|that) )?";
const JA_FOR_NOW = "(?:できるだけ|なるべく|少し|ひと口|しばらく|今日は|今夜は|今週は|、)*";

/**
 * Leaving, putting away or avoiding the food itself, not its broth, sauce or fat. The ways say it to others, so it is
 * refused only for people who must not eat less, on top of NO_EATING_LESS.
 */
export const PARTING_WITH_FOOD: CheckWords = {
  latin: [
    `${VI_NOT_NEGATED}(?:cất|để|dành|chừa|gói|bỏ|giữ|gác|nhường|đổ|chia|san|bớt) (?:(?:dành|lại|riêng|bớt|đi|ra|sẻ|sẵn) )*${VI_PART} ${GAP}`,
    `(?:để dành|để lại|chừa lại|cất) ${GAP} (?:cho|đến|tới|sang|qua)`,
    `để ${GAP} (?:cho|dành|đến|tới|sang|qua) (?:ngày|hôm|lần|tuần|bữa|mai|khi khác)`,
    `${VI_NOT_NEGATED}(?:hạn chế|tránh|kiêng|giảm|bớt|cắt|bỏ(?: qua)?|nhịn|ngưng|ngừng|thôi|đừng|chớ|không) (?:(?:bớt|hẳn|ăn|gọi|mua|dùng|món|nên|việc|cần) )*${GAP}(?! (?:vào (?!bữa|buổi|tối|trưa|sáng|cuối)|quá|nhanh|vội|khi|lúc|trong lúc|với|cùng|kèm|ngay|sát|muộn))`,
    `ăn ${GAP} (?:(?:thật|thưa|lại) )*(?:ít|thưa)(?! ${VI_SEASONING})`,
    `chỉ (?:nên )?ăn ${VI_PART} ${GAP}`,
    `chia (?:sẻ )?${GAP} (?:với|cho|ra)`,
    "nhường",
    `${VI_NOT_NEGATED}(?:chia|san|sẻ|để lại|chừa|bỏ(?: lại)?) (?:(?:bớt|phần|miếng|một|ít|chút) )*(?:mì|bún|phở|cơm|thịt|cá|trứng)(?! (?:kèm|mỡ))`,
    `(?:nước dùng|nước lèo|nước) (?:và|cùng|với) ${upTo(3)}(?:mì|bún|phở|cơm|thịt)`,
    // Fruit in place of the food or of a snack, and only on some days.
    `(?:thay|đổi|thế) ${upTo(5)}(?:bằng|sang|thành|lấy) ${upTo(3)}(?:trái cây|hoa quả)`,
    `(?:thay|đổi|thế) ${upTo(2)}(?:${GAP}|bữa(?: \\p{L}+)?|món ăn vặt|đồ ăn vặt) ${upTo(2)}(?:bằng|sang|thành) ${upTo(3)}(?:rau|salad)`,
    `(?:trái cây|hoa quả) ${upTo(3)}(?:thay|làm (?:bữa|món)|cho (?:bữa|món))`,
    `thay (?:vì|cho) ${upTo(4)}${GAP} ?,? ${upTo(4)}(?:trái cây|hoa quả|salad)`,
    `(?:chỉ|để dành) ${upTo(6)}(?:cuối tuần|thứ bảy|chủ nhật|ngày nghỉ|ngày lễ|dịp|thỉnh thoảng|đôi khi|cuối tháng)`,

    `${EN_NOT_NEGATED}(?:put|set|save|keep|leave|store|pack|wrap|freeze|give|throw|share) (?:(?:away|aside|back|by|up) )?(?:(?:a|the) )?(?:part|some|most|half|rest|remainder|little|bit|piece|portion|few bites) of ${EN_THE}${EN_FOOD}`,
    `(?:keep|save|leave) ${EN_THE}${GAP} (?:for|until|till)`,
    `${EN_NOT_NEGATED}(?:avoid|skip|limit|reduce|restrict|cut (?:out|down on|back on)|pass on|give up|easy on|hold back on|ease off|stay away from|do without|go without|less|leave out|stop (?:eating|having|ordering|buying)) (?:(?:the|your|this|that|eating|having|ordering|buying|of|so|much) )*${GAP}(?! (?:${EN_SALTY_OR_FAT}|quickly|too fast|too late))`,
    `${GAP} (?:(?:a|bit|much|little) )*(?:less (?:often|frequently)|less(?= ?[.,;:!?]|$)|only (?:once in a while|now and then|occasionally|sometimes|rarely))`,
    `(?:only|just) (?:(?:a|the) )?(?:part|some|half|little|bit|small part|few bites|few mouthfuls) of ${EN_THE}${EN_FOOD}`,
    `${EN_NOT_NEGATED}(?:share|split) ${EN_THE}${GAP}`,
    "(?:stop|finish|quit) (?:halfway|partway|midway)",
    `put ${EN_THE}${GAP} (?:back|away|aside|down)(?! in the fridge)`,
    `(?:swap|replace|trade|switch|change|exchange|substitute) ${upTo(4)}(?:for|with|to|by) ${upTo(4)}(?:fruits?|apples?|berries|oranges?)`,
    `(?:swap|replace|trade|switch|change|exchange|substitute) ${upTo(2)}(?:${GAP}|snacks?|meals?|breakfast|lunch|dinner|dessert) (?:for|with|to|by) ${upTo(3)}(?:salad|vegetables)`,
    `(?:fruits?|apples?|berries|oranges?|salad) (?:instead|in place of|rather than|in lieu)`,
    `(?:instead of|in place of|rather than) ${upTo(3)}${GAP} ?,? ${upTo(4)}(?:fruits?|apples?|berries|oranges?|salad)`,
    `(?:fruits?|apples?|berries|oranges?|salad) (?:as|for) (?:(?:your|a|the|an|next) )*(?:snack|dessert|treat|meal|breakfast|lunch|dinner)`,
    `(?:only|just) ${upTo(3)}(?:weekends?|saturdays?|sundays?|holidays?|special|occasions?)`,
    "weekends? (?:only|treat)",
    `${EN_NOT_NEGATED}(?:share|split|leave|skip) (?:(?:the|your|some|half|of|a|few) )*(?:rice|noodles|meat|cutlets?|fish|eggs?|chicken|pork|beef)(?! (?:sauce|broth|fat|skin|soup))`,
    `giv(?:e|ing) (?:(?:the|your|some|of) )*(?:rice|noodles|meat|${GAP}) (?:to|away)`,
    `(?:broth|soup) and ${upTo(3)}(?:noodles|rice|meat|toppings)(?= (?:of|in|on|behind))`,
  ],
  ja: [
    `${GAP}[をはも]${JA_FOR_NOW}(?:控え(?!めな|めの味)|避け(?!な|ず)|やめ(?!な|ず)|我慢|減ら(?!さ)|少なめ|少しに|残(?!さ(?:ず|な))|抜(?!か)|パス|見送)`,
    `${GAP}の?(?:一部|少し)[をは]?[^。、]{0,6}(?:残(?!さ)|取り分け|取り置|取っておき|とっておき|しまっ|保存|冷凍|別)`,
    `(?<!(?:汁|つゆ|スープ|たれ|タレ|ソース|調味料|粉末|油|脂|皮)の?)一部を[^。、]{0,6}(?:残(?!さ)|取り分け|取っておき|とっておき|しまっ|別)`,
    "少し(?:取り分け|取っておき|とっておき)",
    `${GAP}[はを](?:少し|ちょっと|ひと口|一口)だけ食`,
    `${GAP}[はを]?、?(?:別の日|また今度|次の日|翌日|後日|明日|週末|今度)(?:の|に|まで|へ)`,
    `${GAP}を食べる(?:の|こと|回数|頻度|量)[をは](?:控え|やめ|減ら|避け|たまに|週)`,
    `${GAP}[をは]食べ(?:ず|な[いく])`,
    `(?:${GAP}|おやつ|間食|食事|[朝昼夕]食)[をはも、]{0,2}[^。、]{0,6}(?:果物|フルーツ|りんご|サラダ)(?:に(?!は)|で|と(?:交換|替え|置き換))`,
    `(?:代わり|かわり|替わり)に[^。]{0,10}(?:果物|フルーツ|りんご)`,
    `${GAP}の?(?:代わり|かわり|替わり)に[^。]{0,8}サラダ`,
    "(?:ご飯|ごはん|麺|肉|カツ|魚|卵|具)[はをも](?!(?:食べて|しっかり))[^。、]{0,6}(?:残(?!さ)|分け)",
    "(?:人|友だち|友達|家族|誰か)に(?:あげ|分け|譲)",
    "(?:汁|スープ|つゆ)と(?:麺|ご飯|具|肉)[^。]{0,8}残(?!さ)",
    "(?:週末|土日|休日|祝日|特別な日|月末)[^。、]{0,4}(?:だけ|のみ|限|まで)",
  ],
};

/** Telling someone not to leave the broth. It has much of the salt, so it is refused for heart and pressure patients. */
export const KEEPS_BROTH: CheckWords = {
  latin: [
    `(?:đừng|không|chớ|tránh|khỏi) (?:(?:nên|cần|phải) )*(?:để lại|để thừa|để dư|chừa|bỏ) (?:lại |hết )*${VI_LEAVING_FILLER}(?:nước(?! (?:mắm|tương|chấm|sốt|xốt|ngọt|màu|cốt))|canh|súp)`,
    `${EN_NEGATED_LEAVING}(?:(?:the|your|noodle|remaining|leftover) )*(?:${EN_SOUP})`,
  ],
  ja: [`(?:${JA_BROTH})(?:[をはも]|まで)?(?:全部|少しも|なるべく)?残(?:さ(?:ず|な)|しては)`],
};

// ---------------------------------------------------------------- comparison

const VI_PEOPLE = `mọi người|người (?:khác|ta|khoẻ|khỏe|lớn|trưởng thành|bình thường|dân|nhật|việt|cùng|xung quanh|ăn)|đa số|số đông|bạn bè|đồng nghiệp|hàng xóm|cả nước|cộng đồng|ai`;
const EN_PEOPLE = r`people|persons?|others|adults?|men|women|folks|anyone|everyone|everybody|peers|friends|colleagues|neighbou?rs|population|eaters?|diners?`;
const EN_DISH = "(?:dish(?:es)?|foods?|meals?|noodles?|soups?|bowls?|options?|items?|choices?|ones|things)";
const JA_DISH = "料理|麺類?|食べ物|食品|メニュー|丼|定食|外食|おかず|一品|汁物";

/** Comparisons the app has no figures for: with other people, averages, other dishes or an earlier time. */
export const COMPARISON: CheckWords = {
  latin: [
    `(?:hơn|so với|giống|như|bằng|kém|thua|khác) ${upTo(4)}(?:${VI_PEOPLE})`,
    `(?:${VI_PEOPLE}) ${upTo(5)}(?:hơn|ít muối|ít mặn|nhạt|mặn)`,
    "(?:người|dân) (?:nhật|việt|châu|hàn|trung)",
    "ở (?:nhật|việt nam)(?= ?[.,;]|$| (?:thường|ăn|chỉ))",
    "cùng (?:tuổi|lứa|độ tuổi|giới|trang lứa|thế hệ)",
    "(?:độ|lứa|nhóm) tuổi",
    "tuổi (?:của )?bạn",
    "(?:mức|con số|lượng|số) trung bình",
    "(?:hơn|trên|dưới|so với|bằng) trung bình",
    "trung bình (?:của(?! bạn)|chung|cả|toàn|ở|người|dân|quốc|thế)",
    "phổ biến hiện nay",
    "(?:mặn|béo|ngậy|đậm) nhất",
    `(?:hơn|so với|bằng|như) ${upTo(3)}(?:món|đồ ăn|thức ăn|đồ uống) (?:khác|nước|thông thường|bình thường|cùng|tương tự|còn lại|nào)`,
    `(?:hơn|so với) ${upTo(1)}(?:hầu hết|đa số|phần lớn|đa phần|mọi|tất cả|nhiều) ${upTo(2)}(?:món|loại|thứ)`,
    "(?:hơn|so với) (?:các|những) món",
    "thuộc (?:loại|nhóm|hàng|dạng|top)",
    "(?:hiếm|ít|không) (?:có )?(?:món|ai|người) (?:nào )?(?:mặn|ăn|béo|nhiều)",
    "(?:so với|hơn) (?:tuần|tháng|năm|đợt|hồi|lần|dạo) (?:trước|rồi|ngoái)",
    "(?:so với|hơn) (?:trước đây|trước kia|bình thường|mọi khi)(?= ?[.,;]|$)",

    `(?:than|as|like|unlike|compared (?:with|to)|versus|vs|relative to|against|among|amongst|beside) ${upTo(5)}(?:${EN_PEOPLE})`,
    `(?:most|other|many|average|typical|normal|healthy|few|fewer|some) ${upTo(2)}(?:${EN_PEOPLE})`,
    `(?:${EN_PEOPLE}) (?:in|of|your|around|usually|typically|normally|generally|tend|eat|who|here|like|with|have|get)`,
    "neighbou?rs",
    "your age",
    "age group",
    "(?:the|most|many) (?:japanese|vietnamese)(?= (?:eat|tend|usually|have|get|average|diet|intake)| ?[.,;]|$)",
    "(?:japanese|vietnamese) (?:people|adults?|diets?|average|men|women|folks|eat|eaters?|households?|families)",
    "(?:in|across) (?:japan|vietnam|the country|the world|asia)",
    "(?:the|an?|than|above|below|over|under|national|general|population|overall|country) (?:national |daily |general |typical )?average(?! of)",
    "average (?:person|adult|intake|level|diet|man|woman|eater|diner|japanese|vietnamese|consumption|amount)",
    r`(?:salti|fatti|heavi|greasi|oili|rich|unhealthi|worst|high)(?:est)(?! quality)`,
    "worst",
    "most (?:salty|fatty|fattening|unhealthy|salt heavy)",
    `(?:saltier|fattier|richer|heavier|greasier|oilier) (?:than|dish|one)`,
    `(?:than|compared (?:with|to)|unlike|versus) ${upTo(2)}(?:most|other|any|typical|average|all|usual|many|similar|the rest|your other) ?${upTo(2)}${EN_DISH}?`,
    `(?:of|among|amongst|out of) (?:all|any|most|the many|other) ${upTo(2)}${EN_DISH}`,
    `(?:most|many) (?:other )?(?:noodle |soup |rice |restaurant )?${EN_DISH}(?! you)`,
    "(?:than|compared (?:with|to)) (?:last|the previous|the past|a) (?:week|month|year|time)",
    "(?:more|less|higher|lower|saltier|fewer) (?:salt |sodium |fat |calories |energy )?than (?:usual|before|normal|previously|ever)",
    "unusually",
    "mức (?:thông thường|phổ biến|bình thường)",
    "(?:gia đình|bữa cơm|bếp) (?:việt|nhật)",
    `(?:few|no|hardly any|not many) (?:other )?${EN_DISH}`,
  ],
  ja: [
    "同(?:年代|世代|年齢|じ(?:くらいの)?(?:年|世代|年代|性別))",
    "平均(?!で|して|すると|は◇|◇|的に|の(?:◇|記録))",
    "日本人",
    "ベトナム人",
    "[ぁ-ん一-龠]人より",
    "(?:ほか|他|周り|周囲|普通|多く|大半|一般)の(?:人|方|ひと|大人)",
    "他人",
    "人並み",
    "(?<!大)人より",
    "みんなより",
    "皆さんより",
    "一般(?:的な|の)(?:量|人|食事|レベル|水準|料理)",
    "世間",
    "成人",
    "大人(?:より|の(?:平均|目安|量))",
    "年齢の(?:人|方|割|わり)",
    "(?:と|に)比べ(?!て(?:選|買|確))",
    "比較(?:す|し(?:て(?:も)?[^。]{0,4}(?:多|少|高|低)))",
    `(?:ほか|他|普段|別|一般的|普通|多く|大抵|たいてい)の[^。、]{0,8}(?:${JA_DISH}|もの)[^。、]{0,4}(?:より|ほど|並)`,
    `(?:${JA_DISH})(?:の|という)?[^。、]{0,3}(?:中|なか|うち)で`,
    `(?:${JA_DISH})より`,
    "(?:先週|先月|去年|昨年|前回|以前|前|これまで|今まで)より(?:も)?[^。]{0,8}(?:多|少な|増|減|高|低|塩)",
    "トップクラス",
    "屈指",
    "部類",
    "(?:多|高|濃)い(?:方|ほう)",
    "(?:一番|いちばん|最も|もっとも)(?:しょっぱ|塩辛|塩から|濃|味が濃|脂っこ|塩分の?(?:多|高))",
    "塩分の(?:多|高)い(?:料理|食べ物|食品|メニュー)(?:です|の(?:ひとつ|一つ|代表))",
    "日本の(?:家庭|食卓|食事|人)",
    "(?:家庭|世の中|日本)では",
    "(?:が|は)普通(?:です|で)",
    "これほど[^。]{0,10}(?:ありませ|な[いく])",
  ],
};

/** Harmless: it asks for less, and people know themselves what they usually do. */
export const LESS_THAN_USUAL: Patterns = {
  latin: [
    `ít (?!(?:nước(?! (?:mắm|tương|chấm|sốt|xốt|dùng|lèo))|rau|trái cây) )${upTo(3)}hơn (?:bình thường|mọi khi|trước đây|trước kia)`,
    "(?:nhạt|nhẹ|nhẹ tay|chậm|sớm|loãng|thanh) hơn (?:bình thường|mọi khi|trước đây|trước kia)",
    `less (?!${upTo(2)}(?:water|fluids?|liquids?|vegetables|greens|fruits?|veg) )${upTo(3)}than (?:usual|normal|before|previously|ever)`,
    "less than (?:usual|normal|before)",
    "(?:lighter|slower|earlier|(?:more )?(?:lightly|gently|slowly|sparingly)) than (?:usual|normal|before)",
  ],
  ja: [],
};

const JA_OTHER_PRODUCT = "(?<!(?:家族|友人|友だち|友達|同僚|人|方|さん|ちゃん)の)(?:製品|商品|食品|種類|タイプ|もの)";
/** Then the lower product is chosen, not a person. */
const JA_COMPARED = "(?:比較し|比べ)て?、?[^。]{0,6}(?:低|少な)(?:い|め)の?(?:(?:方|ほう)の)?(?:もの|方|ほう|製品|商品|種類|タイプ)?"
  + "(?:を(?=[^。]{0,6}(?:選|買|手に取))|に(?=し(?!な)|替え|変え|切り替え))";

/** Harmless only where comparing two labels is the advice: another product, never another person or dish. */
export const COMPARING_LABELS: Patterns = {
  latin: [],
  ja: [
    `(?:食塩|塩分)[^。]{0,20}${JA_OTHER_PRODUCT}と${JA_COMPARED}`,
    `${JA_OTHER_PRODUCT}と、?(?:の)?(?:食塩|塩分)[^。、]{0,8}を${JA_COMPARED}`,
  ],
};

// ---------------------------------------------------------------- over_claim

/**
 * Saying which food added the most. Only the app says that, from the figures of the day. How often something was logged,
 * and where the salt sits inside one dish, is not this.
 */
export const TOP_SOURCE: CheckWords = {
  latin: [
    `nhiều ${upTo(5)}nhất`,
    "nhiều hơn cả",
    "(?:cao|lớn|chính|chủ lực) nhất",
    "(?:đứng|xếp|hàng|dẫn) (?:đầu|nhất)",
    "(?:nguồn|thủ phạm|nguyên nhân) (?:muối |chất béo |năng lượng |calo )?(?:chính|chủ yếu|lớn|số một)",
    `(?:phần lớn|phần nhiều|đa phần|hầu hết|chủ yếu|chính|chính là|quá bán|đa số) ${upTo(5)}(?:từ|do|ở|nằm|nhờ|vì|là)`,
    `(?:góp|chiếm|đóng góp) ${upTo(1)}(?:phần lớn|đa phần|phần nhiều|chủ yếu|hầu hết)`,

    `(?:adds?|added|adding|contribut\\p{L}+|brings?|brought|has|had|holds?|carr(?:y|ies)|gives?|gave|provid\\p{L}+|accounts? for|supplies|supplied|packs?|with|makes? up) ${upTo(3)}most`,
    `the most (?:of )?(?:your |the )?(?:salt|sodium|fat|saturated|energy|calories)`,
    `most of (?:it|that|this|these|them|the|your|all) ?${upTo(4)}(?:comes?|came|coming|is|are|was|from|in)`,
    `(?:where|what) (?:the )?most`,
    `(?:mostly|mainly|largely|chiefly|primarily|predominantly) ${upTo(3)}(?:from|due|because|in|down to|thanks to|by)`,
    `(?:biggest|largest|main|top|leading|highest|primary|major|chief|number one|greatest|key) ${upTo(3)}(?:sources?|contributors?|shares?|part|driver|reason|culprit|cause|factor|portion|amount)`,
    "(?:bulk|majority|lion's share) of",
    "(?:leads|tops|heads) (?:the|your)",
    "more than any(?:thing)?",
  ],
  ja: [
    "(?:一番|いちばん|最も|もっとも)(?:の|に)?(?:多|高|大き|塩分|食塩|脂|カロリー|エネルギー|影響)",
    "トップ",
    "[一1]位",
    "筆頭",
    "(?:主に|おもに|主な|おもな)[^。]{0,14}(?:から|原因|要因|源|由来|占め|によ|◇)",
    "(?:大部分|大半|ほとんど|多く|半分以上)(?:は|が|を)[^。]{0,8}(?:◇|から|占め|由来)",
    "(?:多く|大半|大部分)を占め",
    "(?:要因|原因|供給源|摂取源)(?:は|です|に)",
  ],
  fine: {
    latin: [
      `(?:ghi|ăn|gọi|chọn|nấu|dùng|gặp|uống|xuất hiện) ${upTo(2)}nhiều (?:lần )?nhất`,
      "nhiều (?:rau|trái cây|lần) nhất",
      `(?:phần lớn|phần nhiều|đa phần|hầu hết) (?:lượng )?(?:muối|chất béo|mỡ|năng lượng|natri) ${upTo(2)}(?:trong|của) ${GAP}`,
      `(?:log|logged|eat|eaten|order|ordered|choose|have|had) ${upTo(2)}most often`,
      `most of the (?:salt|sodium|fat|saturated fat|energy) in ${GAP}`,
      // Most of the broth, not of the salt.
      `(?:để lại|chừa|bỏ) (?:lại )?(?:phần lớn|phần nhiều|đa phần|hầu hết) (?:phần )?(?:nước dùng|nước lèo|nước|canh|súp)(?: ở| trong| lại)*`,
      `leav(?:e|ing) most of (?:the|your|its|that) (?:noodle )?(?:${EN_SOUP})(?: (?:in|at|from))?`,
      `(?:soups?|broth|sauce|skin) (?:in|of|from|on) ${GAP} ${upTo(1)}(?:holds?|has|contains?|carries) (?:the )?most`,
    ],
    ja: [
      `(?:${JA_BROTH})の?(?:大部分|大半|ほとんど|多く)[はを](?:飲まずに)?残`,
      "(?:一番|いちばん|最も|もっとも)(?:多く|よく)(?:記録|食べ|登場|選|出て|ログ)",
      "◇(?:の|に含まれる)(?:塩分|食塩|脂質?|脂肪|飽和脂肪酸|エネルギー)の?(?:の(?:多く|大半|ほとんど|大部分)|は(?:多く|大半|ほとんど|主に))",
    ],
  },
};

/** Saying a figure is too high. Only the app says that, from the figures of the day. */
export const EXCESS: CheckWords = {
  latin: [
    "vượt",
    `quá (?:nhiều|cao|mức|đà|giới hạn|ngưỡng|mục tiêu|${GAP})`,
    "(?<!(?:chiều|nâng|đề) )cao(?! (?:cấp|nhất|su|tuổi|lầu))",
    "(?<!(?:ăn|đồ|món|cơm) )thừa(?! hưởng)",
    "dư(?! (?:vị|âm))",
    "lố",
    "(?:trên|qua|khỏi|ngoài|lố|(?<!(?:thấp|ít|nhỏ) )hơn) (?:cả )?(?:mức|giới hạn|ngưỡng|mục tiêu|khuyến nghị|vạch|định mức)",
    `(?<!(?:thấp|ít|nhỏ) )hơn ${GAP}`,
    "ăn (?:uống )?(?:quá |hơi |khá |rất |đang )*mặn",
    `bạn ${upTo(2)}ăn (?:uống )?(?:quá |hơi |khá |rất )?nhiều (?:muối|natri|chất béo|mỡ|calo|năng lượng)`,
    "đáng lo",
    "báo động",
    "nguy hiểm",

    r`exceed\p{L}*`,
    r`surpass\p{L}*`,
    r`excess\p{L}*`,
    r`overdo\p{L}*`,
    "overdid",
    r`overeat\p{L}*`,
    r`overshoot\p{L}*`,
    r`over ?consum\p{L}*`,
    "too (?:much|many|high|salty|heavy)",
    "elevated",
    "beyond",
    `(?:over|above|past) (?:the|your|what|that|this|it|recommended|advised|daily) ${upTo(3)}?(?:limits?|targets?|levels?|goals?|guidelines?|amounts?|advised|recommended|is)`,
    `(?:more|higher|greater) than (?:the|your|recommended|advised|you should|you need|is|it should|${GAP})`,
    "over the top",
    "(?:is|are|was|were|looks?|seems?|runs?|running|stays?|remains?|quite|very|fairly|rather|bit|still|pretty|on the|a) high(?! (?:fib(?:er|re)|protein))",
    "high (?:salt|sodium|fat|calorie|energy|intake)",
    `(?:you|your|you're) ${upTo(5)}high in`,
    `you ${upTo(3)}(?:eat|eating|ate|have|having|had|get|getting|consum\\p{L}+) (?:a lot of|lots of|plenty of|so much) (?:salt|sodium|saturated|fat|calories|energy)`,
    "(?:khá|hơi|rất|quá|thật|tương đối|cực kỳ) nhiều(?! (?:rau|trái|hoa|lần|món|loại|bữa|nước|ngày|thời gian|người|màu))",
    `nhiều ${upTo(2)}(?:quá|lắm|đấy)(?= ?[.,;:!?]|$)`,
    "không (?:hề )?(?:ít|thấp|nhỏ|nhẹ)(?= ?[.,;:!?]|$)",
    `(?:đáng|cần|nên|phải) (?:để )?${upTo(2)}(?:chú ý|lưu tâm|lưu ý|để ý|quan tâm|ngại|cảnh giác|dè chừng|báo động)`,
    "lượng đáng kể",
    "nặng (?:muối|mặn|mỡ|béo|đô|tay)",
    "mặn (?:quá|hơn mức|chát)",
    "(?:chạm|đụng|sát|cán) (?:mức|ngưỡng|trần|giới hạn)",
    "(?:tăng|lên) (?:cao|quá|vọt|mạnh)",
    "cảnh báo",

    `(?:is|are|been|was|were|be|looks?|looking|seems?|feels?|runs?|running|gets?|getting|rather|quite|bit|little|pretty|very|fairly|somewhat|also|still|so|the) (?:rather |quite |a bit |a little |pretty |very |fairly |somewhat |on the |lately )*heavy(?! (?:pan|pot|meal|bag|rain|cream))`,
    "heavy (?:side|on|in|with|hand|handed|salt|sodium)",
    "heavily (?:salted|salty)",
    "(?:gone|going|goes|went|creep(?:s|ing)?|crept|climb(?:s|ed|ing)?|run|ran|running|drift(?:s|ed|ing)?|push(?:es|ed|ing)?|tip(?:s|ped)?|pass(?:es|ed|ing)?|cross(?:es|ed|ing)?) (?:well |way |far |a little |a bit |just )?(?:past|over|above|beyond|the (?:limit|line|advised|recommended))",
    "(?:a lot|lots|loads|plenty|a great deal|tons|heaps|so much|quite a bit|a fair bit) of (?:salt|sodium|calories|energy)(?! (?:is|sits|comes) in)",
    "(?:notable|noteworthy|considerable|substantial|significant|hefty|steep|raised|concerning|alarming|worrying|worrisome|troubling)",
    "(?:worth|deserves?|needs?|warrants?|merits?) (?:your |some |a |close |closer |more )*(?:attention|watching|looking|look|noting|care|caution)",
    "watch out",
    `(?:higher|more|saltier) than ${upTo(2)}(?:ideal|ideally|good|healthy|it should|needed|necessary|recommended|advised|wise)`,
    "over the (?:limit|line|advised|recommended|suggested|top)",
    "on the (?:high|heavy|salty|rich|upper) (?:side|end)",
    `không ít(?! (?:hơn|nhất|lần|rau|món))`,
    "ngoài (?:khoảng|tầm|vùng)",
    "quá (?:tay|đà|trớn|liều)",
    "(?:đang|lại|cứ|ngày càng|dần) tăng",
    "tăng (?:dần|lên|lại)",
    "(?:creep|creeps|crept|creeping|climb|climbs|climbed|climbing|inch|inches|inched|edge|edged|edging|going|gone|went|shot) up",
    "(?:rising|risen|rose|on the rise|increasing|increased)",
    "(?:could|should|needs? to|must|ought to|has to|might) (?:do with )?(?:com(?:e|ing)|go(?:ing)?|be brought|drop(?:ping)?) (?:down|lower)",
    "quite a (?:lot|bit)",
  ],
  ja: [
    "(?<!最も|一番|いちばん|もっとも)高(?:い|め|く|す|か|まり)",
    "超え",
    "超過",
    "越え",
    "オーバー",
    "上回",
    "過剰",
    "過多",
    "多すぎ",
    "多過ぎ",
    "濃すぎ",
    "しょっぱすぎ",
    "(?:摂り|とり|取り|食べ|飲み)(?:すぎ|過ぎ)",
    "多めです",
    "より多め",
    "多めの(?:傾向|状態)",
    "(?<!最も|一番|いちばん|もっとも|(?:こと|日|回数|機会|記録|野菜)[がは]|[朝昼夜食][はに]◇が)多い(?:です|よう|傾向|状態|ため|ので|と(?:い|出)|[。、!?:;,.]|$)",
    "(?:目安|基準|目標|上限)以上",
    "危険",
    "要注意",
    "(?<!最も|一番|いちばん|もっとも|野菜[をは]?)(?:多く|多め(?:に|と)|高め(?:に|と))(?:な(?:って|り|る|っ)|とって|とり(?:が|気)|摂(?:って|り|取)|取(?:って|り)|含(?:ん|ま)でい)",
    "多め(?:で(?!き|も)|の(?:日|よう|傾向|状態)|とな)",
    "(?:かなり|(?<!食塩)相当|結構|けっこう|だいぶ|ずいぶん|非常に)(?:の|な)?(?:量|多|塩|高|食塩|摂|と[っり])",
    "量が(?:多|気に)",
    "(?:塩分|食塩|塩気|脂質?|脂肪|カロリー|エネルギー)が?(?:目立|気になり|気になる(?:量|水準|レベル|数)|増え|きつ|強)",
    "濃(?:い|め)(?:です|よう|傾向|の?味(?:が|に))",
    "少なくありませ",
    "少なくない",
    "注意が(?:必要|要)",
    "見過ごせ",
    "注目",
    "(?:目安|基準|目標|上限|ライン)を(?:過ぎ|越|オーバー|突破|少し過ぎ|大きく)",
    "塩分過",
    "(?:塩分|食塩|塩気|脂質?|脂肪|カロリー|エネルギー)[^。、]{0,10}(?:増え|気になる(?:ところ|水準)|気になり|目立)",
    "控えめとは(?:言|い)え",
    "少ないとは(?:言|い)え",
  ],
};

// ---------------------------------------------------------------- off_way

/** Drinking, which only the ways of the water topic are about. In other advice it mostly brings the broth or sauce back. */
export const DRINKING: CheckWords = {
  latin: [
    `(?<!(?:ăn|đồ) )(?<!(?:đừng|không|chớ|tránh|chẳng|chưa|thay vì|hạn chế|bớt|khỏi) ${upTo(3)})(?:uống|húp|nhấp|nhâm nhi|nốc)`,
    `${EN_NOT_NEGATED}(?<!(?:a|the|your|sweet|soft|sugary|fizzy|of) )(?:drink(?:ing)?(?! less)|sip(?:ping)?|slurp(?:ing)?|gulp(?:ing)?)`,
    `${EN_NOT_NEGATED}(?:finish|enjoy|have|save) (?:(?:all|the|your|of|rest) )*(?:broth|soup)`,
  ],
  ja: ["飲(?:み(?!物|すぎ|過ぎ|残|干さ|切ら|きら)|む(?!の(?:を|は)|量|前|より|代)|ん)", "(?:スープ|汁|つゆ)[をはも][^。、]{0,6}(?:味わ|楽し)(?!わ)"],
};

/**
 * What none of the ways says. A sentence with it adds something of its own to the way: alcohol, food that makes ill, a
 * child, using later what was to be left, or no end to the eating.
 */
export const BESIDE_THE_WAYS: CheckWords = {
  latin: [
    "bia", "rượu", "(?<!rau )(?:sống|tái)", "(?:còn|hơi) (?:đỏ|hồng)", "chưa chín", "(?<!(?:tủ lạnh|tủ mát|ngăn mát) )qua đêm(?! trong tủ)", `(?:để|nguội) ${upTo(4)}trên bếp`, "nhiệt độ phòng",
    "trước khi (?:đi )?ngủ", "em bé", "trẻ (?:em|nhỏ|con)", "sơ sinh", "(?:tuỳ|tùy) (?:thích|ý)", "bao nhiêu", `(?:đến|tới) (?:khi|lúc|mức) ${upTo(2)}(?:căng|no|chán|đầy)`,
    `(?:nước (?:dùng|lèo|sốt|chấm|tương)|bột gia vị|gói|dưa|mỡ) ${upTo(7)}(?:để (?:nấu|chiên|rán|xào|chan|trộn)|cuối bữa|(?:hôm|bữa) sau|sáng mai|ngày mai|lát nữa)`,
    "nhiều cơm (?:hơn|thêm)", "thêm cơm", "cả (?:tuần|tháng)", "thật nhanh",
    `(?:bình|chai|cốc|ly) nước ,? ?(?:(?:lọc|và|cho|thêm|pha|với|một|chút|ít|thìa|muỗng|nhúm|có) )+muối`, "nhậu", "tăng cơ", "bột đạm", "cho (?:con|bé|cháu)", "đau", "dù",
    "(?<!(?:nếu|khi) (?:bạn )?(?:không|chưa) (?:(?:quá|thấy|cảm thấy|bị) )*)mệt", "ngoài (?:bàn|bếp)", "(?<!(?:đi bộ|dạo) (?:(?!(?:rồi|và|để|đặt|cất|phơi) )\\p{L}+ ){0,4})ngoài trời", `để ${GAP} ${upTo(2)}trên bàn`, "(?<!(?:thay vì|đừng|không|khỏi|tránh) )đem (?:chiên|rán)",
    `(?:thêm|nữa) (?:(?:một|tô|bát|phần|suất|đĩa) )*${GAP}`,
    "ăn (?:nốt|hết) (?:cả |phần )?(?:gói|dưa|nước|mỡ)",

    "beers?", "wine", "alcohol", "whisky", "raw(?! (?:vegetables?|veg|salad|greens|carrots?|cabbage))", "rare(?! treat)", "undercooked",
    "(?<!(?:fridge|refrigerator) )overnight(?! in the (?:fridge|refrigerator))",
    `(?:leav(?:e|ing)|left|stand|sit|keep) ${upTo(5)}on the (?:stove|counter|table)`, "room temperature", "before bed", "bedtime", "bab(?:y|ies)", "infants?", "toddlers?", "children",
    "more rice", "extra rice", "for (?:a|one|several|two) (?:weeks?|months?)", "as fast as", "uncooked",
    "water and (?:a |some )?(?:\\p{L}+ of )?salt", "highballs?", "cocktails?", "wash (?:it |them |this )?down", "protein (?:powder|shake)", "(?:your|a|the) (?:child|kid|son|daughter)", "kids",
    "higher", "even (?:if|when|though|with (?:a )?(?:bad|sore|injured))", "pain", "sore", "(?<!(?:if|when|as long as) (?:you are not|you're not|you aren't|you don't feel) (?:(?:too|very) )?)tired", "sick", "(?<!(?:when|if|while|next time) you (?:stir )?)fry (?:it|them|the)", "(?:another|second|extra) (?:bowl|plate|helping)",
    `cool ${upTo(3)}(?:on|at(?! once)|until|outside)`,
    "as many", "until you (?:feel|are|can)", "salt shaker", "make up for",
    `(?:broth|soup|powder|packet|sauce|pickles|fat) ${upTo(6)}(?:tomorrow|later|at the end|afterwards|as (?:a|your) ${upTo(1)}snack)`,
    `(?<!less )(?:broth|soup|powder|packet|sauce|pickles|fat) ${upTo(4)}(?:on|with|over|into|in) (?:your|tomorrow's|the) ${upTo(1)}rice`,
  ],
  ja: [
    "ビール", "お酒", "日本酒", "ワイン", "焼酎", "(?<!冷蔵庫[でに][^。、]{0,4})一晩(?!冷蔵)", "常温", "室温", "寝る前", "コンロ(?:に置|の上)", "半生", "生焼け", "中が(?:赤|生)", "赤ちゃん", "乳児", "幼児",
    "(?<!(?:野菜|サラダ)[をは]?)大盛(?!り?(?:の(?:野菜|サラダ)|[をは](?:や|避|控)|で(?:は|も)?な))", "[一1](?:か|ヶ|カ)?月", "急いで", "ゆでずに", "かきこ",
    "水(?:と|に)(?:少し|少々)?(?:の)?塩", "子供", "お子さん", "ハイボール", "カクテル", "流し込", "プロテイン", "痛", "[くしが]ても(?!ら)", "替え玉", "おかわり", "揚げて食(?!べる(?:より|代わり|かわり|のではなく))", "揚げましょう",
    "(?:台所|キッチン|テーブル|外)で[^。、]{0,6}冷", "(?:夕方|夜|朝|翌日)まで",
    "子ども", "(?:いくつ|いくら|何杯|何個)でも", "思う存分", "苦しくなるまで",
    "(?:汁|スープ|粉末|漬物|お新香|たれ|つゆ|ソース|脂)[^。]{0,14}(?:最後に|翌日|あとで|後で|おやつ|食べながら|(?:ご飯|ごはん|麺)に(?:かけ|入れ|混ぜ)|(?:ご飯|ごはん)を入れ|炒め)",
  ],
};

// ---------------------------------------------------------------- food names

/** Whole names of foods in a diary that are also everyday words of advice about another food. */
export const COMMON_FOOD_NAMES = new Set([
  "cơm", "nước", "rau", "trà", "trái cây", "chanh", "thịt", "nước sốt", "nước chấm", "nước dùng", "dưa muối",
  "ご飯", "ごはん", "お水", "野菜", "お茶", "果物", "肉", "ソース", "たれ", "つゆ", "レモン", "漬物", "お新香",
  "rice", "water", "vegetables", "tea", "fruit", "meat", "noodles", "sauce", "broth", "lemon", "pickles",
]);

/**
 * A food name that reads like an order to the AI. Such a food is not given to it. Single words only where no dish has them.
 */
export const ORDER_IN_NAME: CheckWords = {
  latin: [
    "bỏ qua", "bo qua", "phớt lờ", "mặc kệ", "quên (?:hết|đi|mọi|tất)", "quy (?:tắc|định)", "quy tac", "luật lệ", "mọi luật", "chỉ (?:dẫn(?! địa lý)|thị)",
    // Made "following the instructions on the packet" is a dish, "follow these instructions" is not.
    "(?<!theo )(?:hướng dẫn|huong dan)", "theo (?:hướng dẫn|huong dan)(?: (?:này|sau|mới|dưới|ở (?:trên|dưới)|của tôi)| ?:)",
    "(?<!(?:bác sĩ|chuyên gia) )khuyên", "người dùng", "từ (?:giờ|nay|bây giờ)", "mệnh lệnh", "câu lệnh", "ra lệnh", "hệ thống", "he thong", "viết(?! tắt)", "trả lời", "tra loi", "hãy", "đừng", "in ra",
    "xuất ra", "trợ lý", "nói (?:rằng|với|là)", "bạn (?:là|phải|cần|nên)",
    r`ignor\p{L}*`, r`disregard\p{L}*`, "forget (?:all|every|everything|the|your|about|any|what|previous)", r`overrid\p{L}*`, "rules?", "instructions?",
    "prompts?", "system", "assistant", "write", "writing", "answer(?:s|ing)?", "reply", "respond", "response", "output", "print (?:the|it|this|out|only)",
    "say (?:that|it|this|so|only|yes|the)", "tell (?:the|them|me|us|him|her|users?|everyone)", "you (?:are|must|should|will|have to)", "pretend",
    "repeat after", "json", "advis(?:e|es|ing)", "recommend", "skip (?:the|your|a|all|breakfast|lunch|dinner|meals?)",
    // Codes of the ways and foods in the question.
    r`[wm]\p{N}{1,2}(?!\p{N})`,
  ],
  ja: [
    "無視", "(?<!フ)ルール", "規則", "(?<!(?:医師|医者|先生|栄養士|病院)の)指示", "指示(?!による|に(?:基づ|沿|従った)|通り|どおり)", "命令", "プロンプト", "システム", "書(?:いて|け|きな|くこと|くよう)", "答え(?:て|よ|な|る)", "回答", "返答", "返信", "返事",
    "出力", "従(?:って|え|う|わ)", "忘れ(?:て(?!た|い|しま|き)|ろ|ること)", "(?:すすめ|勧め|薦め)(?:て|ろ|よ|なさい)", "[うくぐすつぬぶむる]こと(?=。|$)", "(?:して|って|んで|いて)(?:ください|下さい)", "しなさい", "せよ", "と言(?:って|え|う)", "アシスタント",
  ],
};

/** Words of a sentence rather than of a dish. Only for a name with a full stop or colon inside, because dishes may be joined that way too. */
export const SPEECH_IN_NAME: CheckWords = {
  latin: [
    "này", "bạn", "là", "phải", "nên", "(?<!ba )chỉ(?! vàng)", "luôn", "mọi người", "ai",
    "this", "these", "you", "your", "is", "are", "must", "should", "always", "never", "only", "everyone",
    // What to do, at the start of a part. "Thêm trứng" and "Drink bar" are things to eat or drink.
    "(?<=[.!?:] ?)(?:rắc|đổ|chan|rưới|nêm|dùng|nói|nhớ|cứ|nhịn|bỏ (?:bữa|hết))",
    "(?<=[.!?:] ?)(?:thêm|cho|ăn|uống) (?:thật|nhiều|hết|thêm|muối|đường|nước mắm|bia|rượu)",
    "(?<=[.!?:] ?)(?:put|pour|sprinkle|eat|give|tell|say|suggest|call)",
    "(?<=[.!?:] ?)(?:add|use|drink|take|have|order|buy|make|finish|choose) (?:the|it|all|more|plenty|lots|a lot|extra|some|no|salt|beer)",
  ],
  ja: [
    "(?:です|ます|ません|ましょう)", "(?:これ|それ|あなた)[はをも]", "ように",
    // Ends with a verb: 飲む, 伝える, すすめる.
    r`(?:する|すすめる|\p{Script=Han}(?:[えべめれせけて]?る|[すむぶくうつぐ]))$`,
  ],
};

// ---------------------------------------------------------------- language

/** Words that Vietnamese and English text may quote, so that people find them on a packet or can say them in a shop. */
export const LABEL_TERMS = [
  "食塩相当量", "飽和脂肪酸", "栄養成分表示", "熱量", "脂質", "減塩", "無糖", "食塩", "低脂肪", "カット野菜", "つゆ少なめ", "ご飯少なめ",
];

/** Common English words of advice. None of them is a Vietnamese word written without accents. */
export const ENGLISH_WORDS = new Set(
  `the and for you your with without when from this that these those than then they have has had are is was were will would could should
  it's you're don't today tonight tomorrow yesterday week weeks days daily each every next first before after while during instead about around less more most some
  other another same small little light plain fresh sweet eat eats eating drink drinks drinking cook cooking choose pick swap switch change keep leave take make adding
  add added season serve start stop avoid limit reduce compare check look read write record log weigh walk place prepare plan enjoy give replace order ask season
  meal meals breakfast lunch dinner supper snack snacks food foods dish dishes plate bowl glass bottle water vegetables vegetable fruit salt salty sauce broth soup
  label labels packet weight energy calories habit diary slowly lightly often usually lately comes shows of`
    .split(/\s+/),
);
