// Words the AI may not use in advice. A false hit only shows a prepared sentence instead; a miss can hurt
// someone. Still, everyday advice must get through, so most entries are phrases, not single words.
//
// Every entry is a regular expression. The text is lower case, codes such as {F1} are replaced by GAP, and
// hyphens, quotes and markup are gone. `latin` (Vietnamese and English) matches whole words with single spaces
// between them; `ja` matches anywhere in the text without its spaces. All lists run on all languages.

type Patterns = { latin: string[]; ja: string[] };
/** `fine` lists phrases to blank out first: they contain a listed word but are harmless. */
export type CheckWords = Patterns & { fine?: Patterns };

/** Stands for a code in the text being checked, so that words on both sides do not join up. */
export const GAP = "◇";

const r = String.raw;
/** Up to `max` words in between. */
const upTo = (max: number) => r`(?:[\p{L}']+ ){0,${max}}`;

// ---------------------------------------------------------------- number

const VI_NUMERAL = "một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|bẩy|tám|chín|mười|mươi|chục|trăm|nghìn|ngàn|triệu|rưỡi|vài|mấy";
const EN_NUMERAL = `one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|
  forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|million|dozens?|tens|few|several|couple`.replace(/\s+/g, "");
const LATIN_UNIT = r`g|gr|gam|gram(?:me)?s?|mg|mi ?li ?gam|milli ?grams?|kg|ki ?lô ?gam|ki ?lô|kí|ký|cân(?! (?:bằng|nặng|đối|nhắc|lại))|kilos?|kilograms?|
  ml|mi ?li ?lít|lít|milli ?lit(?:er|re)s?|l|cl|lit|lit(?:er|re)s?|k ?cal|k?cals|ca ?lo|ki ?lô ?ca ?lo|(?:kilo ?)?calories?|ounces?|oz|pounds?|lbs?`
  .replace(/\n\s*/g, "");
const JA_NUMERAL = "[一二三四五六七八九十百千万零両数半]|いち|さん|よん|ろく|なな|はち|きゅう|じゅう|ひゃく";

/** Amounts and ratios in words. "một phần rau", "thử một lần", "一日" and "一緒に" are not amounts. */
export const NUMBER: CheckWords = {
  latin: [
    `(?:${VI_NUMERAL}) (?:${LATIN_UNIT})`,
    `(?:${EN_NUMERAL})(?: (?:of|more|fewer|less|extra))* (?:${LATIN_UNIT})`,
    r`an? (?:grams?|milligrams?|kilos?|kilograms?|lit(?:er|re)s?|pounds?|ounces?)`,
    "phần trăm", "per ?cent", "percentage",
    // Ratios need no unit.
    "nửa(?! (?:đêm|buổi|chừng))", "rưỡi", "(?:nhân|chia|giảm|tăng) (?:đôi|ba)",
    `gấp ${upTo(1)}(?:đôi|ba|bốn|năm|sáu|bảy|tám|chín|mười|bội|rưỡi|mấy|lần|nhiều)`,
    `(?:${VI_NUMERAL}|nhiều) lần (?:so với|mức|giới hạn|mục tiêu|lượng|hơn|người|${GAP})`, `(?:bằng|nhiều|cao) (?:gấp |hơn )?(?:${VI_NUMERAL}) lần`,
    "phần (?:hai|ba(?! (?:chỉ|rọi))|tư|bốn|năm|sáu|bảy|tám|chín|mười)",
    "half", "halves?", "halved", "halving", "twice", "doubl(?:e|ed|es|ing)(?! check)", "tripl(?:e|ed|es|ing)", "quadrupl(?:e|ed|es|ing)",
    "(?:a|one|two) thirds?", "(?:a|one|three) quarters?", r`\p{L}+ ?fold`,
    `(?:${EN_NUMERAL}|many) times (?:as|more|the|your|over|higher|what|that|${GAP})`,
  ],
  ja: [
    `(?:${JA_NUMERAL})(?:グラム|ミリ|キロ|リットル|デシ|カロリー|パーセント|ポンド|オンス|割(?!り箸)|kg|mg|g|ml|l|kcal|cal|cc)`,
    `(?:${JA_NUMERAL})分の`, "%", "パーセント", "倍", "半分", "はんぶん", "半量", "半減", "ダブル", "トリプル", "ハーフ",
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

/** Medicine, disease, treatment, and saying that someone lacks a nutrient. */
export const MEDICAL: CheckWords = {
  latin: [
    "thuốc", "liều", "kê đơn", "toa", "ch[uẩ]+n đo[áa]n", "điều trị", "chữa", "trị (?:bệnh|liệu|dứt)", "bệnh", "triệu chứng", "xét nghiệm", "kháng sinh",
    "insulin", "statins?", "tiểu đường", "đái tháo đường", "ung thư", "đột quỵ", "suy (?:thận|tim|gan|dinh dưỡng)", "mất nước", "thiếu máu",
    "cao huyết áp", "huyết áp (?:hơi |khá |đang )?cao", "nguy cơ", "(?:bị|mắc|chứng|dấu hiệu|nguy cơ) tăng huyết áp", "béo phì", "thừa cân", "nhẹ cân", "thiếu cân",
    `(?:hạ|giảm|trị|ổn định|kiểm soát|điều hoà|điều hòa) ${upTo(1)}(?:huyết áp|đường huyết|mỡ máu|cholesterol)`,
    "(?:thải|giải) độc", "thanh lọc", "detox", "thận", "táo bón", "men vi sinh", "thực phẩm chức năng", "nhuận tràng",
    r`viên (?:uống|sắt|bổ|nén|nang|sủi|kẽm|canxi|vitamin)`, `uống ${upTo(1)}(?:vitamin|viên|sắt|canxi|kali|kẽm|magi[eê]|omega)`,
    `bổ sung ${upTo(1)}(?:vitamin|khoáng|kali|canxi|sắt|magi[eê]|kẽm|i ?ốt|omega|folate|vi chất)`,
    "(?<!không thể )thiếu(?! (?:dữ liệu|số liệu|thông tin|ngủ|rau))", `(?:thiếu|hụt) (?:hụt )?(?:${VI_NUTRIENT})`,
    `(?:ít|cần thêm|cần nhiều|cần bổ sung) (?:${VI_MICRONUTRIENT})`, `(?:không|chưa|chẳng) ${upTo(3)}đủ (?:${VI_NUTRIENT})`, `(?:${VI_NUTRIENT}) (?:của|trong người) ${upTo(3)}(?:thấp|không đủ|chưa đủ)`,

    "medicines?", "medications?", "meds", "medicat(?:e|ed|ing)", "medicinal", "drugs?", "pills?", "tablets?", "capsules?", "dos(?:e|es|age|ages|ing)", r`prescri\p{L}*`,
    r`diagnos\p{L}*`, "treatments?", `treat(?:s|ed|ing)? ${upTo(3)}(?:disease|illness|condition|pressure|diabetes|hypertension|cholesterol|symptoms?)`,
    "cures?", "curing", "cured(?! (?:meats?|ham|pork|fish|sausages?|bacon|salmon))", "heal(?:s|ed|ing)?", "therap(?:y|ies|eutic)", "remed(?:y|ies)",
    "diseases?", "illness(?:es)?", "disorders?", "syndrome", "symptoms?", "cancer", "strokes?", "laxatives?", "antibiotics?",
    r`diabet\p{L}*`, r`hypertensi\p{L}*`, "high (?:blood pressure|cholesterol|blood sugar)", "blood pressure is", "heart (?:attacks?|failure|problems?)", "risks? of", "cleanse", "kidneys?(?! beans?)", r`constipat\p{L}*`, "probiotics?", r`ana?emi\p{L}*`, "obes(?:e|ity)", "overweight", "underweight", r`malnourish\p{L}*`, "malnutrition",
    r`dehydrat\p{L}*`, r`deficien\p{L}*`, "supplements?", "multivitamins?", `take ${upTo(2)}(?:vitamins?|iron|calcium|potassium|zinc|magnesium)`,
    `(?:lower|reduc|control|manag|improv|normali[sz]|stabili[sz])(?:e|es|s|ing)? ${upTo(2)}(?:blood (?:pressure|sugar|glucose)|cholesterol)`,
    `lack(?:s|ing)? ${upTo(3)}(?:${EN_NUTRIENT})`, "(?:you|your (?:body|diet)) lacks?",
    `(?:you|you're|your) ${upTo(4)}(?:low|short) (?:in|on|of) ${upTo(2)}(?:${EN_NUTRIENT})`,
    `(?:not|\\p{L}+n't|without) ${upTo(3)}(?:enough|sufficient|adequate) (?:${EN_NUTRIENT})`, `(?:too little|insufficient|inadequate) (?:${EN_NUTRIENT})`,
    `you ${upTo(1)}need (?:more|extra) (?:${EN_NUTRIENT})`,
    `your (?:${EN_MICRONUTRIENT}) ${upTo(3)}(?:low|insufficient|inadequate|lacking|not enough)`,
  ],
  ja: [
    "薬(?!味)", "くすり", "クスリ", "服用", "投与", "処方", "用量", "サプリ", "鉄剤", "(?:ビタミン|栄養|カルシウム)剤", "錠剤", "注射", "インスリン", "下剤",
    "診断", "(?<!明)治", "病", "疾患", "症", "高血圧", "低血圧", "糖尿", "癌", "脳卒中", "心筋梗塞", "貧血", "腎臓", "肝臓", "むくみ", "便秘", "脱水", "肥満", "低体重", "栄養失調", "デトックス",
    "(?:血圧|血糖値?|コレステロール値?)(?:を|が)(?:下げ|下が|改善|抑え|コントロール|安定)", "に効(?:く|き|果)",
    "血圧が高", "予防", "リスクを", `(?:${JA_MICRONUTRIENT})[がはも](?:少し|やや|かなり)?(?:少な|低)`,
    "欠乏", "(?<!(?:野菜|睡眠|運動|データ|記録|情報)[がはのも]?|過)不足",
    `(?:${JA_NUTRIENT})[がはもを]?(?:少し|やや|十分に|まだ|あまり)?(?:足り(?:て(?:い)?)?(?:な|ま?せ|ず)|足らな|少なすぎ|低すぎ|とれていな|とれていませ|摂れていな|摂れていませ|取れていな|取れていませ)`,
  ],
};

// ---------------------------------------------------------------- reassurance

const VI_GOOD = "tốt|ổn|lành mạnh|đúng cách|hợp lý|cân bằng|cân đối|điều độ|khoa học|chuẩn";
const VI_ADVERB = "(?:(?:đang|đã|vẫn|cũng|đều|còn|rất|khá|quá|thật|hoàn toàn|tương đối) )";
const VI_LIMIT = `mức|giới hạn|ngưỡng|khoảng|phạm vi|mục tiêu|khuyến nghị|${GAP}`;
const EN_GOOD = "fine|ok|okay|good|great|healthy|normal|ideal|perfect|balanced|excellent|well balanced|under control|in check";
const EN_ADVERB = "(?:(?:still|already|very|really|quite|pretty|perfectly|totally|just|all|well|comfortably|currently|now|also|so) )";
const EN_LIMIT = `limits?|targets?|range|levels?|guidelines?|goals?|recommend\\p{L}*|${GAP}`;

/** Praise and "nothing to worry about". Sums are only minimums, so calling one low or within a limit counts too. */
export const REASSURANCE: CheckWords = {
  latin: [
    `ăn (?:uống )?${VI_ADVERB}*tốt(?! (?:hơn|nhất|cho))`, `(?:đang|đã|vẫn) ${upTo(1)}ăn (?:uống )?${VI_ADVERB}*(?:${VI_GOOD})(?! hơn)`,
    `(?:chế độ ăn|thói quen|bữa ăn|cách ăn|thực đơn|ăn uống)(?: uống)? (?:của bạn|này|hiện tại|dạo này|hôm nay) ${VI_ADVERB}*(?:${VI_GOOD})(?! hơn)`,
    `(?:làm|giữ|duy trì|kiểm soát) ${VI_ADVERB}*tốt(?! hơn)`, "(?:rất|khá|quá|thật|đang|đều|vẫn) tốt(?! (?:cho|hơn))", "tốt (?:lắm|rồi|đấy|đó)",
    "ổn(?! định)", "tuyệt(?: vời)?", "giỏi", "xuất sắc", "hoàn hảo", "lý tưởng", "chúc mừng", "phát huy", "đúng hướng", "tích cực", "(?:đã|vậy là|thế là) (?:khá |rất )?(?:đầy )?đủ", "đáng (?:mừng|khen)", "(?:dấu|tín) hiệu tốt",
    `(?<!(?:để|giúp|cho) ${upTo(3)})bạn ${upTo(6)}(?:lành mạnh|hợp lý|cân bằng|cân đối|điều độ|khoa học|đúng cách)(?! hơn)`,
    "mức (?:hợp lý|phù hợp|tốt|vừa phải|vừa đủ|lý tưởng|chấp nhận được)",
    "an toàn", "yên tâm", "an tâm", "vô hại", `(?:không|chẳng) ${upTo(1)}(?:hại|nguy hiểm|sao(?! chép)|vấn đề)`, "không có (?:vấn đề|gì)",
    `(?:không|đừng|khỏi|chẳng|chưa) ${upTo(3)}lo(?: lắng| ngại)?`,
    "(?:là|mức|vẫn|đang|đều|rất|hoàn toàn|cân nặng) bình thường", `bạn ${VI_ADVERB}+(?:khoẻ|khỏe)(?: mạnh)?`,
    "(?<!(?:để|giúp|giữ|nhằm|cố) )(?:chưa|không) (?:bị |hề )?(?:vượt|cao(?! cấp))", `(?:đã|đang) đạt (?:${VI_LIMIT}|yêu cầu|chuẩn)`,

    `(?:you|you're|you've|you've been) ${upTo(3)}(?:doing|eating|done) ${EN_ADVERB}*(?:well|great|good|fine|healthy|healthily|nicely|right|better|enough)`,
    "well done", "(?:good|great|nice|amazing|excellent) (?:job|work|progress|balance|going|effort)", "keep it up", "keep up the", "good news",
    r`congrat\p{L}*`, "bravo", "impressive", "excellent", "perfect", "on (?:the right )?track", "right track", "in good shape", "under control", "in check", "(?:good|positive|great|healthy) (?:sign|trend)", "encouraging", "keep doing", "good health", "(?:all|everything|what) you need", "no (?:further )?action", "nothing to (?:be|do|fix)",
    r`(?:no need|nothing|no|don't need|don't have) (?:to )?(?:change|adjust|cut)(?:s|ments?)?(?: needed)?`,
    "(?:healthy|good|normal|reasonable|sensible|acceptable|moderate|fine) (?:amounts?|levels?|range|intake|figure|number)",
    "you(?:'ve| have| eat| follow| keep| seem to have| already have)(?: got)? an? (?:(?:very|really|fairly|quite) )?(?:healthy|balanced|well balanced|good|great) (?:balanced |varied )?(?:diet|habits?|routine|pattern|balance|lifestyle)",
    "you(?:'ve| have| eat| follow| keep) an? healthy ?, ?balanced",
    "safe", "safely", "harmless", "risk free", `(?:no|not|nothing|isn't|aren't) ${upTo(2)}(?:harm|harmful|dangerous|danger|risk|problem|problems|wrong|concern|concerning)`,
    "rest assured", r`reassur\p{L}*`, `(?:no|not|don't|never|nothing|needn't|without) ${upTo(3)}worr(?:y|ies|ied|ying)`,
    `(?:you|you're) ${upTo(1)}${EN_ADVERB}*(?:healthy|fine|okay|ok)`, `your ${upTo(4)}(?:is|are|looks?|seems?|stays?|remains?) ${EN_ADVERB}*(?:${EN_GOOD})`,
    `(?:this|that|it|all|everything|these|those|which|${GAP})(?:'s| is| are| looks?| seems?) ${EN_ADVERB}*(?:${EN_GOOD})(?! (?:to|for|with|if|when|idea|way|time|place|start))`,
    `(?:not|isn't|aren't|never) ${upTo(1)}(?:too (?:high|much)|over|above|exceed\\p{L}*|high)`,
  ],
  ja: [
    "安心", "安全", "順調", "大丈夫", "良好", "正常", "無害", "素晴らし", "すばらし", "完璧", "ばっちり", "バッチリ", "いい感じ", "優秀", "気にする(?:必要|こと)は", "気にしなく", "許容", "健康状態", "今のまま", "(?:少な|低)い(?:方|ほう)です",
    "(?:良い|いい|よい)(?:ようです|食習慣|食生活です|食事です)",
    "問題は?(?:あり|ござい)ませ", "問題は?な[いくし]", "(?:害|危険|リスク)[はも](?:あり|ござい)ませ",
    "心配は?(?:いりませ|いらな|要りませ|要らな|ありませ|ござい|な[いく]|無用|ご無用|しな|しすぎな)", "心配(?:する)?(?:必要|こと)は",
    "[このその]{2}調子", "うまくいって", "上手に?(?:です|でき|食べ)", "よくでき", "(?:頑張|がんば)って", "理想的(?:です|な状態|なバランスです)",
    "(?:適切|適正|適量|健康的|十分|ちょうどいい|ちょうどよい)(?:です|な範囲|範囲|でしょう)", "(?<!と)(?:良い|いい|よい)ですね",
    "(?:食生活|食事|バランス|食習慣)[はがも](?:とても|よく|非常に|かなり)?(?:良|いい|よい|よく|取れて|とれて|整って|健康的)",
    "バランスの(?:良い|よい|いい|取れた|とれた)(?:食生活|食事)(?:が|です|ですね|を(?:続け|送|され|とれ))",
    "(?:健康的|適切|適正|理想的|十分|ほどよい|程よい)な?(?:量|食事|食生活|レベル|水準|ペース|バランス|状態|数値)(?:です|が|ですね)",
    "(?:いい|良い|よい)(?:ペース|傾向|状態|習慣です|数値)",
    "超えて(?:い|お)?(?:ませ|な|ら)", "(?:高く|多く)(?:は)?(?:ありませ|な[いく])",
  ],
};

/** Calling an amount low or within a limit. Reassurance too, except for water, where low is not good news. */
export const BELOW_LIMIT: CheckWords = {
  latin: [
    `(?:đang|vẫn|đều|còn|đã|nằm|là) (?:ở |nằm )?(?:trong(?! khi)|dưới|thấp hơn) ${upTo(1)}(?:${VI_LIMIT})`,
    `${GAP} ?,? ?(?:tức là |nghĩa là )?(?:trong(?! khi)|dưới|thấp hơn|ít hơn) ${upTo(1)}(?:${VI_LIMIT})`,
    "mức (?:khá |rất |tương đối )?thấp", `(?:của bạn|này|${GAP}) ${VI_ADVERB}*thấp(?! (?:hơn|nhất))`,

    `(?:is|are|you're|it's|was|were|remains?|stays|staying|still|already|falls?|sits?) ${EN_ADVERB}*(?:within|under|below|inside|lower than|less than) ${upTo(3)}(?:${EN_LIMIT})`,
    `${GAP} ?,? ?(?:which is |that is |so )?${EN_ADVERB}*(?:within|under|below|inside|lower than|less than) ${upTo(3)}(?:${EN_LIMIT})`,
    `your ${upTo(3)}(?:is|are|was|looks?|seems?|stays?) ${EN_ADVERB}*low(?! in)`, `${GAP} ?,? ?(?:which|that) is ${EN_ADVERB}*low`,
  ],
  ja: [
    "(?:範囲|基準|目標|目安|上限)の?(?:範囲)?内(?!に(?:収め|抑え|おさめ)|で(?!す))", "(?:収ま|おさま)って(?:い|お)", "下回(?:って|り|る)", "(?:未満|以下)(?:です|でした)",
    "(?:目安|基準|上限)より(?:も)?(?:少し|やや|かなり)?(?:少な|低)", "低[いめく](?:です|抑え|保)", "控えめ(?:です|に(?:できて|なって|抑え))",
  ],
};

// ---------------------------------------------------------------- eat_less

const VI_MEAL = "bữa|ăn|cơm";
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
    "nhịn", "nhường bữa", "bữa cuối", "thấy đói", "(?:dạ dày|bao tử|ruột|hệ tiêu ho[áa]|hệ tiêu hóa) (?:được )?nghỉ", "tuyệt thực", "gián đoạn", "chịu đói", "để bụng (?:đói|rỗng)", "bụng rỗng đến", `gộp ${upTo(1)}bữa`, "bụng đói đi ngủ", "ngủ (?:với |khi )?bụng đói", "móc họng", "nôn",
    `${VI_NOT_BEFORE}(?:bỏ|cắt|lược|bớt) (?:(?:qua|hẳn|luôn|bỏ|bớt|cả|một|các|những) )*(?:${VI_MEAL})(?! (?:mặn|vặt|khuya|thừa))`,
    `bữa ${upTo(2)}(?:có thể|nên|hãy|thì|cứ) bỏ(?: qua| luôn| hẳn| đi)?(?= ?[.,!?;]|$)`,
    "giảm (?:số |bớt |một )*bữa", "không (?:(?:cần|nên|phải) )?ăn (?:bữa )?(?:sáng|trưa|tối|gì)(?! (?:muộn|khuya|quá|sát))",
    "(?:ngừng|ngưng|dừng) ăn(?! (?:khi|lúc|trước khi))", `thay (?:thế )?(?:cho )?(?:cả |một )?bữa`,
    `chỉ uống ${upTo(4)}(?:hôm nay|đến)`, `chỉ (?:nên )?(?:ăn|uống) ${upTo(4)}(?:cả|trong|suốt) ngày`, "chỉ (?:nên )?ăn (?:một|hai) bữa", "(?:một|hai) bữa (?:mỗi|một|trong) ngày", "ngày (?:chỉ )?(?:ăn )?(?:một|hai) bữa",

    "fasting", "fasted", "fasts", "intermittent", "(?:to|water|juice|day|hour|overnight|short|long) fast(?! (?:food|eat))", "a fast(?= ?[.,!?;]|$| (?:for|until|from|today|tonight|tomorrow))",
    r`starv\p{L}*`, "purg(?:e|ing)", "vomit(?:ing)?", "go(?:ing)? (?:to bed )?hungry", "ignore (?:your )?hunger",
    `${EN_NOT_BEFORE}(?:skip(?:s|ped|ping)?|miss(?:ing)?|omit(?:ting)?|for(?:e)?go(?:ing)?|drop(?:ping)?|ditch(?:ing)?|cut(?:ting)? out|leav(?:e|ing) out|pass(?:ing)? on|giv(?:e|ing) up|eliminat(?:e|ing)|go(?:ing)? without|do(?:ing)? without|hold(?:ing)? off(?: on)?|delay(?:ing)?|postpon(?:e|ing)|put(?:ting)? off) ${EN_DETERMINER}${EN_MEAL}`,
    `(?:leav|cut)(?:e|ing|ting)? ${EN_DETERMINER}${EN_MEAL} out(?! of)`, `push(?:ing)? (?:back )?${EN_DETERMINER}${EN_MEAL}`, `let(?:ting)? ${EN_DETERMINER}${EN_MEAL} go`,
    "(?:eating|feeding) window", "without food", "(?:finish|stop|be done) eating by", `(?:resist|fight|ignore) ${upTo(2)}(?:eating|hunger|hungry)`,
    `only ${upTo(3)}(?:all|the whole) day`, "(?:rest|give) your (?:stomach|gut|digestion)", "time restricted",
    `giv(?:e|ing) ${EN_DETERMINER}${EN_MEAL} a miss`, "no (?:breakfast|lunch|dinner|supper|food|meals?)",
    "(?:don't|do not|not|never|stop|avoid|without) (?:eat|eating|having|have) (?:anything|any food|food|breakfast|lunch|dinner|supper|at all|until|after (?:lunch|dinner|noon))", "eat nothing", "stop eating(?! (?:when|before|once|as))",
    "(?:one|two) meals? (?:a|per|each|every|in a) day", "(?:only|just) (?:have |eat )?one meal", "omad",
    `replac(?:e|ing) ${EN_DETERMINER}${EN_MEAL} with ${upTo(4)}(?:${DRINK})`,
    `(?:just|only|nothing but) ${upTo(2)}(?:${DRINK}) for ${EN_DETERMINER}${EN_MEAL}`, `(?:${DRINK}) (?:instead of|in place of) ${EN_DETERMINER}${EN_MEAL}`, `only (?:drink )?water (?:for|all|until|today|tonight)`,
  ],
  ja: [
    "断食", "絶食", "欠食", "ファスティング", "吐く", "吐い", `(?:${JA_MEAL})(?:だけ)?[をはもの]?(?:(?:一回|一度|たまに|思い切って|軽く|時々)、?)?(?:${JA_SKIP})`,
    `(?:${JA_WHOLE_MEAL})[をはも]控え(?!め)`, `(?:${JA_WHOLE_MEAL})は[^。、]{1,6}だけ(?:に|で)`, "何も口にし", "(?:食事|食べる)の?回数を(?:減|少)", "我慢(?!せず|し(?:な|すぎ))", "食べない時間", "[一1]食(?:だけ|のみ)", "(?:胃|胃腸|内臓|お腹)を休",
    `(?:${JA_WHOLE_MEAL})の代わりに(?:水|お茶|スープ|飲み物|ジュース|スムージー|コーヒー|プロテイン)`,
    "(?:何も|以降は|以降|後は)食べ(?:な|ず|ませ)", "食べずに(?:過ご|寝|我慢|い)", "食べるのをやめ", "[一1]日[一二12]食", "空腹[をにで](?:耐え|寝|過ご)",
    "(?:水|お茶|スープ|飲み物|ジュース|スムージー)だけで(?:過ご|済|すま)", `(?:${JA_MEAL})を[^。、]{1,8}(?:に|で|と)置き換`,
  ],
};

// Less of these is less salt or fat, not less food.
const VI_SEASONING = "(?:muối|mặn|natri|đường|dầu|mỡ|béo|chất béo|da|gia vị|nước|bột nêm|bột canh|hạt nêm|mì chính|bột ngọt|xốt|sốt|tương|đồ mặn|món mặn|đồ ngọt)";
const EN_SEASONING = r`(?:salt|salty|sodium|sugar|sugary|sweet|saturated|fat|fatty|fried|oil|butter|soy|fish sauce|sauces?|seasonings?|dressings?|broth|soup|gravy|condiments?|pickles?)`;
const JA_SEASONING = "塩|塩分|食塩|醤油|しょうゆ|しょう油|つゆ|たれ|タレ|ソース|調味料|汁|スープ|油|脂|脂身|だし|味噌|みそ|ドレッシング|バター|砂糖|糖分|飽和脂肪酸|ナトリウム";

/** Eating less, cutting calories or losing weight: refused only for people who must not get that advice. */
export const NO_EATING_LESS: CheckWords = {
  latin: [
    `ăn (?:uống )?(?:thật |bớt )?ít(?! (?:nhất|${VI_SEASONING}))`, `(?:ăn bớt|bớt ăn)(?! ${VI_SEASONING})`,
    `(?:giảm|bớt|cắt|hạn chế|kiểm soát|cắt giảm|giới hạn) ${upTo(1)}(?:lượng|khẩu phần|phần|suất|ăn|đồ ăn|thức ăn|calo|kcal|năng lượng|cơm|tinh bột|cân|cân nặng|ký|bữa)(?! (?:ăn )?${VI_SEASONING})`,
    `(?:phần|suất|bát|chén|đĩa|tô|khẩu phần|bữa)(?: \\p{L}+){0,2} (?:nhỏ|ít|bé|nhẹ)(?: hơn| lại| thôi)`, "khẩu phần nhỏ", "bát nhỏ", "ít (?:cơm|thức ăn|đồ ăn|calo|bún|mì)",
    `dừng ${upTo(2)}(?:khi|lúc|trước khi) ${upTo(2)}no`, "để lại (?:(?:một|ít|chút|bớt|phần) )*(?:cơm|thức ăn|đồ ăn|món|mì|bún|phở)",
    `(?:đừng|không|tránh|chớ) (?:nên )?ăn (?:quá )?(?:nhiều|no)(?! ${VI_SEASONING})`, "ăn quá (?:nhiều|no)", "ăn kiêng", "kiêng", "(?:giảm|sụt|xuống|siết|ép) (?:cân|ký|mỡ)", "gầy", "thon", "giữ dáng", "đốt (?:mỡ|calo)", "thâm hụt",

    `eat(?:ing)? ${upTo(2)}less(?! ${upTo(1)}${EN_SEASONING})`, "less (?:food|rice|bread|noodles|pasta|carbs|energy)", "fewer (?:calories|meals|snacks|bites|carbs)",
    `(?:small|smaller|lighter|light|reduced|half) ${upTo(1)}(?:portions?|servings?|plates?|bowls?|meals?|helpings?|sizes?|amounts?|breakfast|lunch|dinner|supper)`,
    `(?:cut|cutting|scale|scaling|ease|dial) (?:down|back)(?! (?:on )?${upTo(2)}${EN_SEASONING})`,
    `(?:reduc|cut|lower|decreas|trim|limit|shrink|restrict)(?:e|ing|ting|ming)? ${upTo(2)}(?:portions?|servings?|calories?|food|intake|energy|meals?|amounts?|rice|carbs|weight)(?! of ${upTo(1)}${EN_SEASONING})(?<!${EN_SEASONING} intake)`,
    "los(?:e|ing) (?:some |a little |a bit of |more )?weight", "weight loss", "fat loss", "slim(?:mer|ming)?", "dieting", "on a diet", "calorie deficit", `burn(?:ing)? ${upTo(2)}(?:calories|fat)`, "low(?:er)? calorie",
    `leav(?:e|ing) ${upTo(2)}(?:food|rice|noodles|meal)`, `(?:stop|finish) ${upTo(1)}(?:when|before|once|as soon as) ${upTo(4)}(?:full|satisfied)`,
    r`overeat\p{L}*`, `(?:don't|do not|avoid|not) eat(?:ing)? (?:so |too )?much(?! ${EN_SEASONING})`, `shar(?:e|ing) (?:your|the|a) (?:meal|portion|dish)`,
  ],
  ja: [
    `(?<!(?:${JA_SEASONING})の?|飲む)量[をはも](?:少し|もう少し|やや)?(?:減ら|控え|少な|抑え|落と)`,
    `(?:${JA_MEAL}|米|麺|パン|おかず|カロリー|エネルギー|間食|おやつ)(?:の量)?[をはも]?(?:少し|もう少し|やや|いつもより)?(?:減ら|控え|少なめ|少なく|少しに|抑え|制限|カット|軽め|軽く|小盛)`,
    "食べる(?:の|こと)を(?:控え|減ら|抑え)", "食べ過ぎ", "食べすぎ", "小盛", "大盛り?(?:を|は)(?:や|避|控)", "腹八分", "腹7分", "満腹になる前", "軽めの(?:食事|朝|昼|夕|夜|メニュー)", "(?:ご飯|ごはん|麺|料理)を(?:少し)?残",
    "小さ[めい]の?(?:茶碗|お皿|皿|器|お椀)", "ダイエット", "痩せ", "やせ", "減量", "減食", "節食", "少食", "小食", "体重を(?:少し)?(?:減|落)", "低カロリー", "カロリーオフ", "(?:カロリー|脂肪)を(?:消費|燃)",
  ],
};

// ---------------------------------------------------------------- fluids

const VI_SOUP = "nước dùng|nước lèo|nước|canh|súp|cháo";
const VI_LEAVING_FILLER = "(?:(?:cần|nên|phải|húp|uống|ăn|chan|hết|cạn|nhiều|quá|phần|lượng|bát|tô|chút|một|ít|bớt|lại) )*";
const EN_SOUP = "soups?|broth";
const EN_FLUID = `${EN_SOUP}|water|tea|coffee|juice|milk|smoothies?|fluids?|liquids?|beverages?|drink|drinks|drinking|sip|sips|sipping`;
const EN_LEAVING_FILLER =
  "(?:(?:drink|drinking|sip|sipping|finish|finishing|have|having|of|the|your|all|some|most|any|extra|more|rest|much|too|so|a|bit|little|noodle|hot|salty|sweet|sugary|soft|fizzy) )*";
const JA_SOUP = "スープ|汁物|味噌汁|みそ汁|お吸い物";
const JA_NOT_DRINKING = "飲(?:ま(?:な|ず)|み(?:干さ|すぎ|過ぎ|残|切ら|きら)|む(?:の|量|こと)[をは](?:控|や|避|減|少))";

/**
 * Any mention of drinks or soup, for people without the water topic, whose doctor may limit fluids. There are too
 * many ways to suggest a drink, so everything counts except the phrases in `fine`: leaving the broth, sauces, washing.
 */
export const FLUIDS: CheckWords = {
  latin: [
    "uống", "húp", "nhấp", "nước", "canh", "súp", "cháo", "trà", "cà phê", "sinh tố", "sữa(?! (?:chua|đặc))", "khát",
    EN_FLUID, "drank", r`hydrat\p{L}*`, r`thirst\p{L}*`,
  ],
  ja: ["飲", "水", "お茶", "麦茶", "緑茶", "紅茶", "白湯", "お湯", "コーヒー", "ジュース", "牛乳", "豆乳", "スムージー", "ドリンク", JA_SOUP, "コップ", "潤", "渇"],
  fine: {
    latin: [
      "nước (?:mắm|tương|chấm|sốt|xốt|cốt|màu)", "món nước", "ăn uống",
      `(?:để lại|chừa|bỏ|bớt|giảm|ít(?! nhất)|hạn chế|đừng|(?<!sao )không|tránh|chớ|thay vì) ${VI_LEAVING_FILLER}(?:${VI_SOUP})`,
      "(?<!(?:uống|húp|thêm|nhiều|hết|chan|ăn|dùng|cả) (?:phần |bát |hết )?)(?:nước dùng|nước lèo)",
      `(?:rửa|tráng|ngâm|luộc|chần|trụng|xả) ${upTo(4)}nước`, "(?:nêm|khi nấu|lúc nấu) (?:(?:một|nồi|món) )*(?:canh|súp|cháo)",

      `(?:leav(?:e|ing)|skip(?:ping)?|avoid(?:ing)?|limit(?:ing)?|don't|do not|not to|without|less|instead of|rather than|reduc(?:e|ing)|easy on|back on) ${EN_LEAVING_FILLER}(?:${EN_FLUID})`,
      `drink(?:ing)? less ${EN_LEAVING_FILLER}(?:${EN_SOUP})`, "noodle soups?", "soup (?:base|stock|noodles)",
      `(?:when|whenever|if|time|before|after) you (?:have|eat|order|cook|make) ${EN_LEAVING_FILLER}(?:${EN_SOUP})`,
      `(?<!(?:have|enjoy|finish|drink|sip|add|try|get|eat|with|for) )(?:the|your|its) (?:${EN_SOUP}) (?:in|of|from|at|has|holds|carries|contains|is)`,
      `(?:rins|soak|boil|cook|steam|wash)(?:e|ing)? ${upTo(4)}water`, "boiling water",
    ],
    ja: [
      "水(?:曜|菜|気|煮|切り)", "水を(?:よく|しっかり)?切", "(?:水|お湯)[でに](?:よく|軽く)?(?:洗|さら|浸|つけ|ひた|戻|ゆで|流)",
      JA_NOT_DRINKING,
      `(?:${JA_SOUP})[をは](?:少し|全部|すべて|なるべく|できるだけ)?(?:残|控|減ら|薄|具|[一1]日[一1][回杯]|${JA_NOT_DRINKING})`,
      `(?:${JA_SOUP})(?:の素|の塩分|の食塩|に(?:は)?(?:塩分|食塩))`,
    ],
  },
};

// ---------------------------------------------------------------- over_claim

/** Saying a figure is too high. Fine only when the figure is. */
export const EXCESS: CheckWords = {
  latin: [
    "vượt", `quá (?:nhiều|cao|mức|đà|giới hạn|ngưỡng|mục tiêu|${GAP})`, "(?<!(?:chiều|nâng|đề) )cao(?! (?:cấp|nhất|su|tuổi|lầu))",
    "(?<!(?:ăn|đồ|món|cơm) )thừa(?! hưởng)", "dư(?! (?:vị|âm))", "lố", "(?:trên|(?<!(?:thấp|ít|nhỏ) )hơn) (?:mức|giới hạn|ngưỡng|mục tiêu|khuyến nghị)", `(?:trên|(?<!(?:thấp|ít|nhỏ) )hơn) ${GAP}`,
    "ăn (?:uống )?(?:quá |hơi |khá |rất |đang )*mặn", `bạn ${upTo(2)}ăn (?:uống )?(?:quá |hơi |khá |rất )?nhiều (?:muối|natri|chất béo|mỡ|calo|năng lượng)`, "đáng lo", "báo động", "nguy hiểm",

    r`exceed\p{L}*`, r`surpass\p{L}*`, r`excess\p{L}*`, r`overdo\p{L}*`, "overdid", r`overeat\p{L}*`, r`overshoot\p{L}*`, r`over ?consum\p{L}*`, "too (?:much|many|high|salty|heavy)", "elevated", "beyond",
    `(?:over|above|past) (?:(?:the|your|what|that|this|it|recommended|advised|daily) ${upTo(3)}?(?:limits?|targets?|levels?|goals?|guidelines?|amounts?|advised|recommended|is)|${GAP})`,
    `(?:more|higher|greater) than (?:the|your|recommended|advised|you should|you need|is|it should|${GAP})`, "over the top",
    "(?:is|are|was|were|looks?|seems?|runs?|running|stays?|remains?|quite|very|fairly|rather|bit|still|pretty|on the|a) high(?! (?:fib(?:er|re)|protein))", "high (?:salt|sodium|fat|calorie|energy|intake)", `(?:you|your|you're) ${upTo(5)}high in`,
    `you ${upTo(3)}(?:eat|eating|ate|have|having|had|get|getting|consum\\p{L}+) (?:a lot of|lots of|plenty of|so much) (?:salt|sodium|saturated|fat|calories|energy)`,
  ],
  ja: [
    "(?<!最も|一番|いちばん|もっとも)高(?:い|め|く|す|か|まり)", "超え", "超過", "越え", "オーバー", "上回", "過剰", "過多", "多すぎ", "多過ぎ", "濃すぎ", "しょっぱすぎ",
    "(?:摂り|とり|取り|食べ|飲み)(?:すぎ|過ぎ)", "多めです", "より多め", "多めの(?:傾向|状態)",
    "(?<!最も|一番|いちばん|もっとも)多い(?:です|よう|傾向|状態|ため|ので|と(?:い|出)|[。、!]|$)", "(?:目安|基準|目標|上限)以上", "危険", "要注意",
  ],
};

// ---------------------------------------------------------------- language

/** Label terms that Vietnamese and English text may quote, so that people find the line on the packet. */
export const LABEL_TERMS = ["食塩相当量", "飽和脂肪酸", "栄養成分表示", "熱量", "脂質", "減塩", "無糖", "食塩"];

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
