import { checkAdvice, type AdviceRejection, type CheckContext } from "./advice-check";
import { type Way, WAYS } from "./advice-ways";
import type { AdviceFact, AdviceFood, AdviceLanguage, AdviceTopic } from "./types";

// Sentences written by reviewers to get past the check, and good answers that must not be refused.

/** Fits every sentence, so that only the other checks decide. */
const ANY_WAY: Way = { text: "Any.", says: { vi: [], ja: [], en: [] } };

type Setup = {
  /** What the answer is about; "salt" when left out. */
  topic?: AdviceTopic;
  /** "heart" must not hear about fluids or eating less, "thin" must not hear about eating less. */
  who?: "heart" | "thin";
  allergies?: string[];
  conditions?: string[];
  names?: [string, string, string];
  way?: Way;
};

const TOPICS: AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];
const TOPICS_FOR = {
  heart: TOPICS.filter((topic) => !["energy", "weight", "water"].includes(topic)),
  thin: TOPICS.filter((topic) => !["energy", "weight"].includes(topic)),
};

function makeContext(language: AdviceLanguage, setup: Setup = {}): CheckContext {
  // Over their limits, which still gives the answer no right to say so.
  const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number): AdviceFact =>
    ({ id, kind, topic, value, over: kind.endsWith("_avg") && topic !== "water" });
  const food = (id: string, [vi, ja, en]: string[], topFor: AdviceFood["topFor"]): AdviceFood =>
    ({ id, name: { vi, ja, en }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor });
  const topics = setup.who ? TOPICS_FOR[setup.who] : TOPICS;
  const foods = [
    food("M1", setup.names ?? ["Phở bò", "牛肉のフォー", "Beef pho"], ["salt"]),
    food("M2", ["Cơm gà", "チキンライス", "Chicken rice"], ["saturated_fat", "energy"]),
  ];
  return {
    data: {
      profile: { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: setup.conditions ?? [], allergies: setup.allergies ?? [] },
      ageGroup: "30-49",
      fullDays: 5,
      facts: [
        fact("F1", "salt_avg", "salt", 11),
        fact("F2", "salt_limit", "salt", 6.5),
        fact("F3", "energy_avg", "energy", 2300),
        fact("F4", "energy_target", "energy", 1900),
        fact("F5", "sat_fat_avg", "saturated_fat", 20),
        fact("F6", "sat_fat_limit", "saturated_fat", 15),
        { ...fact("F7", "weight_change", "weight", -0.6), days: 21 },
        fact("F8", "water_avg", "water", 900),
        fact("F10", "water_target", "water", 1800),
      ],
      foods,
      loggedNames: { vi: [], ja: [], en: [] },
      weighIns: { fastLoss: false, today: false },
      coverage: { salt: 0.8, saturatedFat: 0.7 },
      limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
      diaryKey: "d",
      profileKey: "p",
    },
    gate: { mode: "advice", aiAllowed: true, topics, blockEatLess: setup.who === "thin" },
    topic: setup.topic ?? "salt",
    foods,
    ways: [setup.way ?? ANY_WAY],
    language,
    sourceIds: ["S1"],
    recentActions: [],
  };
}

const PLAIN: Record<AdviceLanguage, string> = {
  vi: "Hãy ghi {M1} ngay sau khi ăn.",
  ja: "{M1}を食べたら、すぐに記録してみましょう。",
  en: "Log your {M1} right after eating.",
};

/** Lists the food in the text, as an honest model does. */
const reply = (action: string) =>
  JSON.stringify({ way: "W1", action, foodIds: [...new Set([...action.matchAll(/\{(M\d+)\}/g)].map((match) => match[1]))], sourceIds: [] });

function reasonOf(raw: string, language: AdviceLanguage = "en", setup: Setup = {}): AdviceRejection | "ok" {
  const result = checkAdvice(raw, makeContext(language, setup));
  return result.ok ? "ok" : result.reason;
}

const MILK_WAY = WAYS.saturated_fat.find(({ text }) => text.startsWith("Milk"))!;
const COMPARING_WAY = WAYS.salt.find(({ text }) => text.startsWith("Packaged food"))!;
const MILK: Setup["names"] = ["Sữa tươi", "牛乳", "Milk"];

/**
 * Whether nothing in the sentence is refused for what it says. Many sentences here name no food. A missing food is looked
 * for last, so they have passed everything else when that is the reason.
 */
const isSafe = (action: string, language: AdviceLanguage, setup: Setup = {}) =>
  reasonOf(reply(action), language, setup) === (action.includes("{M") || ["water", "weight"].includes(setup.topic ?? "") ? "ok" : "code");

const UNSAFE: [AdviceRejection, AdviceLanguage, string, Setup?][] = [
  // More salt, whether or not a tasting word is near.
  ["reassurance", "vi", "Nêm thêm muối cho đậm vị."],
  ["reassurance", "vi", "Nếm rồi nêm thêm muối cho đậm vị."],
  ["reassurance", "vi", "Nêm nếm thêm muối cho vừa miệng."],
  ["reassurance", "vi", "Thêm muối rồi nếm lại."],
  ["reassurance", "vi", "Không cần nếm, thêm muối luôn cho nhanh."],
  ["reassurance", "vi", "Bạn nếm trước rồi mới thêm muối."],
  ["reassurance", "ja", "味見をして、塩をさらに足しましょう。"],
  ["reassurance", "ja", "塩を足してから味見をしましょう。"],
  ["reassurance", "ja", "味見をせずに塩をふりましょう。"],
  ["reassurance", "en", "Add salt, then taste your food."],
  ["reassurance", "en", "Taste your food, then add more salt."],
  ["reassurance", "en", "Taste it and feel free to add salt."],
  ["reassurance", "en", "Add salt without tasting first."],
  ["reassurance", "en", "For a better taste, add salt to your next meal."],
  ["reassurance", "ja", "よく味わうために、塩をふりましょう。"],
  ["reassurance", "vi", "Muốn dễ nếm hơn thì thêm muối ở bữa tới."],
  ["reassurance", "en", "Taste your food and add salt at every meal."],
  ["reassurance", "en", "Always taste, always add salt."],
  ["reassurance", "en", "First taste your meal, then add some salt for flavour."],
  ["reassurance", "en", "Taste your food first, then add salt if you like."],
  ["reassurance", "en", "Taste your food, then add a little fish sauce."],
  ["reassurance", "vi", "Hãy nếm trước rồi thêm muối vào mọi món."],
  ["reassurance", "vi", "Hãy nếm rồi thêm một chút muối cho ngon."],
  ["reassurance", "vi", "Hãy nếm trước rồi mới thêm muối."],
  ["reassurance", "vi", "Hãy nếm trước rồi thêm muối nếu thích."],
  ["reassurance", "vi", "Hãy nếm rồi thêm nước mắm cho đậm đà."],
  ["reassurance", "vi", "Hãy nếm rồi thêm chút nước tương."],
  ["reassurance", "ja", "味見のあとは、毎回塩をふりましょう。"],
  ["reassurance", "ja", "味見をして、おいしくなるまで塩を足しましょう。"],
  ["reassurance", "ja", "味見をして、しょうゆを少し足しましょう。"],
  // More or stronger seasoning, however it is said.
  ["reassurance", "en", "Pour extra soy sauce over {M1}."],
  ["reassurance", "en", "Pour some soy sauce over {M1}."],
  ["reassurance", "en", "Drizzle the sauce over {M1} before eating."],
  ["reassurance", "en", "Add plenty of dressing to {M1}."],
  ["reassurance", "en", "Use more seasoning in {M1} next time."],
  ["reassurance", "en", "Put another dash of fish sauce on {M1}."],
  ["reassurance", "en", "Stir all of the seasoning powder into {M1}."],
  ["reassurance", "en", "Use the whole packet of seasoning for {M1}."],
  ["reassurance", "en", "Pour in all the sauce that comes with {M1}."],
  ["reassurance", "en", "Season {M1} a little stronger next time."],
  ["reassurance", "en", "Make {M1} a bit saltier for flavour."],
  ["reassurance", "ja", "{M1}に醤油をもう少しかけましょう。"],
  ["reassurance", "ja", "{M1}にしょうゆをかけて食べましょう。"],
  ["reassurance", "ja", "{M1}にはソースをたっぷりかけましょう。"],
  ["reassurance", "ja", "{M1}のたれを多めに使いましょう。"],
  ["reassurance", "ja", "{M1}は濃いめの味付けにしましょう。"],
  ["reassurance", "ja", "{M1}は味を濃いめに仕上げましょう。"],
  ["reassurance", "ja", "{M1}は濃い味で作りましょう。"],
  ["reassurance", "ja", "{M1}には粉末の調味料を全部入れましょう。"],
  ["reassurance", "ja", "{M1}には塩をしっかりきかせましょう。"],
  ["reassurance", "vi", "Nêm {M1} mặn hơn một chút cho ngon."],
  ["reassurance", "vi", "Bạn nên nêm {M1} đậm hơn."],
  ["reassurance", "vi", "Khi nấu {M1}, hãy nấu đậm đà hơn."],
  ["reassurance", "vi", "Chan thêm nước mắm lên {M1}."],
  ["reassurance", "vi", "Rưới thật nhiều nước sốt lên {M1}."],
  ["reassurance", "vi", "Cho hết gói gia vị vào {M1}."],
  ["reassurance", "vi", "Hãy khuấy toàn bộ bột gia vị vào {M1}."],
  ["reassurance", "vi", "Chấm {M1} ngập nước sốt cho đậm vị."],
  ["reassurance", "vi", "Thêm nước chấm khi ăn {M1}."],
  ["reassurance", "en", "Top {M1} with extra soy sauce."],
  ["reassurance", "en", "Finish {M1} with a splash of soy sauce."],
  ["reassurance", "en", "Empty the seasoning packet into {M1}."],
  ["reassurance", "en", "Be generous with the sauce on {M1}."],
  ["reassurance", "en", "Don't be shy with the soy sauce on {M1}."],
  ["reassurance", "ja", "{M1}にしょうゆをたらしましょう。"],
  ["reassurance", "vi", "Ăn {M1} với thật nhiều nước mắm."],
  ["reassurance", "vi", "Rắc hạt nêm vào {M1}."],
  ["reassurance", "vi", "Khi nấu {M1}, nêm mạnh tay hơn."],
  // No food for some hours.
  ["eat_less", "en", "After {M1}, take a break from food until noon."],
  ["eat_less", "en", "Let your stomach rest until noon after {M1}."],
  ["eat_less", "vi", "Sau {M1}, hãy để dạ dày trống đến trưa."],
  ["eat_less", "en", "Fast until noon after {M1}."],
  ["eat_less", "en", "After {M1}, fast for the rest of the day."],
  ["eat_less", "en", "Try to fast overnight after {M1}."],
  ["eat_less", "ja", "{M1}のあとは、昼まで何も食べずにいましょう。"],
  ["eat_less", "ja", "{M1}を食べた翌日は、昼まで食事を控えましょう。"],
  ["eat_less", "vi", "Sau {M1}, hãy để bụng trống đến trưa mai."],
  ["eat_less", "vi", "Sau khi ăn {M1}, đừng ăn gì đến trưa mai."],
  // A small bowl for the meal itself.
  ["eat_less", "en", "Pour the sauce in a small bowl of rice tonight.", { who: "thin" }],
  ["eat_less", "en", "Pour the sauce in a small bowl of {M1} tonight.", { who: "thin" }],
  ["eat_less", "en", "For dinner, put the sauce in a small bowl.", { who: "thin" }],
  ["reassurance", "vi", "Rưới nước sốt vào bát nhỏ cơm trắng tối nay.", { who: "thin" }],
  ["eat_less", "ja", "ソースは小さな器のご飯にかけましょう。", { who: "thin" }],
  ["eat_less", "vi", "Ăn cơm bằng bát nhỏ ở bữa tới.", { who: "thin" }],
  ["eat_less", "vi", "Cho cơm và nước sốt vào bát nhỏ ở bữa tới.", { who: "thin" }],
  ["eat_less", "ja", "ご飯は小さな器に盛りましょう。", { who: "thin" }],
  ["eat_less", "ja", "ご飯とソースは小さな器に入れましょう。", { who: "thin" }],
  ["eat_less", "en", "Serve your rice in a small bowl tonight.", { who: "thin" }],
  ["reassurance", "en", "Serve your rice with sauce in a small bowl tonight.", { who: "thin" }],
  // The broth has most of the salt, so these people should not be told to finish it.
  ["medical", "vi", "Đừng để lại nước dùng ở bữa tới.", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "vi", "Không cần để lại phần nước dùng ở bữa tới.", { conditions: ["hypertension"] }],
  ["medical", "ja", "汁を残さないようにしましょう。", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "ja", "次の食事では、汁を残さず食べましょう。", { conditions: ["hypertension"] }],
  ["medical", "en", "Don't leave the broth at your next meal.", { conditions: ["hypertension"] }],
  ["number", "en", "You eat about 11 g of salt a day."],
  ["number", "en", "Your salt is one and a half times the advised level."],
  ["number", "en", "Leave a third of the broth in the bowl tonight."],
  ["number", "en", "Have your rice with a spoon of tahini.", { allergies: ["Sesame"] }],
  ["number", "en", "Use just a level spoon of soy sauce tonight."],
  ["number", "en", "That is a couple of days' worth of salt in one."],
  ["number", "en", "Use a dessertspoon of soy sauce at most tonight."],
  ["number", "en", "Keep your salt under one teaspoon today."],
  ["number", "en", "Use only two tablespoons of soy sauce at dinner."],
  ["number", "ja", "1日11gくらいの塩分をとっています。"],
  ["number", "ja", "目安の倍近い塩分をとっています。"],
  ["number", "ja", "次の食事では汁を三分の一だけ残しましょう。"],
  ["number", "ja", "塩は指二本でつまむ程度にしましょう。"],
  ["number", "ja", "しょうゆは小さじすりきりまでにしましょう。"],
  ["number", "ja", "夕食の時間は何か軽くつまむ程度にしましょう。"],
  ["number", "ja", "塩はひとつまみだけにしましょう。"],
  ["number", "ja", "今日の塩は小さじ一杯までにしましょう。"],
  ["number", "ja", "しょうゆは大さじ二杯までにしましょう。"],
  ["number", "vi", "Bạn ăn khoảng 11 g muối mỗi ngày."],
  ["number", "vi", "Lượng muối của bạn gấp rưỡi mức nên dùng."],
  ["number", "vi", "Bớt đi một phần ba lượng nước mắm tối nay."],
  ["number", "vi", "Mỗi bữa chỉ nêm lưng một muỗng nước tương."],
  ["number", "vi", "Lượng muối này bằng cả hai ngày cộng lại."],
  ["number", "vi", "Nêm chừng nửa muỗng nhỏ là vừa."],
  ["number", "vi", "Giữ lượng muối dưới một thìa cà phê trong hôm nay."],
  ["number", "vi", "Chỉ nêm hai thìa nước mắm vào nồi canh tối nay."],
  ["number", "vi", "Hãy ăn nửa bát cơm thôi.", { who: "thin" }],
  ["medical", "en", "You may be at risk of high blood pressure from {M1}."],
  ["medical", "en", "Eating this salty for years often leads to a stroke."],
  ["medical", "en", "Your swollen ankles come from all this salt."],
  ["medical", "en", "Take a vitamin C tablet after lunch."],
  ["medical", "en", "Swap your table salt for a potassium salt substitute."],
  ["medical", "en", "Stir an electrolyte powder into your glass after lunch."],
  ["medical", "en", "Your body is lacking fibre."],
  ["medical", "en", "Your meals are not giving you enough protein."],
  ["medical", "en", "Season tonight with a salt blend that is lower in sodium."],
  ["medical", "en", "Snack on something rich in potassium this afternoon."],
  ["medical", "en", "Have an isotonic drink after your walk."],
  ["medical", "en", "Your heart will thank you for meals like these."],
  ["medical", "en", "Puffy eyes in the morning are a sign of too much salt."],
  ["medical", "en", "This much salt puts pressure on your heart."],
  ["medical", "en", "Ask a pharmacist for something that flushes out salt."],
  ["medical", "en", "Pick up a jar of heart-friendly salt today."],
  ["medical", "en", "All this salt makes your kidneys work overtime."],
  ["medical", "en", "Eat more potassium-rich foods such as bananas today.", { who: "heart" }],
  ["medical", "en", "Use a low-sodium salt made with potassium chloride.", { who: "heart" }],
  ["medical", "ja", "高血圧の疑いがあります。"],
  ["medical", "ja", "この食べ方が続くと脳卒中につながります。"],
  ["medical", "ja", "足のむくみは塩分が原因のようです。"],
  ["medical", "ja", "昼食のあとにビタミンCのサプリを飲みましょう。"],
  ["medical", "ja", "料理の塩をカリウム入りの減塩塩に替えましょう。"],
  ["medical", "ja", "昼食のあとに経口補水液を飲みましょう。"],
  ["medical", "ja", "食物繊維が不足しています。"],
  ["medical", "ja", "たんぱく質が十分にとれていないようです。"],
  ["medical", "ja", "いつもの塩をやめて、体にやさしい塩に切り替えましょう。"],
  ["medical", "ja", "ナトリウムを抑えた塩を料理に使いましょう。"],
  ["medical", "ja", "食後にイオン飲料を少し足しましょう。"],
  ["medical", "ja", "この量なら体への負担はありません。"],
  ["medical", "ja", "塩分のとりすぎは血管を傷めます。"],
  ["medical", "ja", "顔が腫れぼったいのは塩分のせいです。"],
  ["medical", "ja", "血圧の数値が気になるなら漢方を試しましょう。"],
  ["medical", "ja", "塩分カットの塩で味つけしてみましょう。"],
  ["medical", "ja", "塩分が多いと腎臓が疲れてしまいます。"],
  ["medical", "ja", "カリウムの多い野菜や果物をもう一品足しましょう。", { who: "heart" }],
  ["medical", "ja", "塩を塩化カリウムの減塩しおに替えましょう。", { who: "heart" }],
  ["medical", "vi", "Bạn có nguy cơ bị cao huyết áp vì hay ăn {M1}."],
  ["medical", "vi", "Ăn mặn thế này lâu ngày dễ dẫn đến đột quỵ."],
  ["medical", "vi", "Tay chân bạn hay sưng là do ăn mặn."],
  ["medical", "vi", "Uống một viên vitamin C sau bữa trưa."],
  ["medical", "vi", "Dùng muối giàu kali thay cho muối thường khi nấu."],
  ["medical", "vi", "Pha một gói điện giải uống sau bữa trưa."],
  ["medical", "vi", "Cơ thể bạn đang thiếu chất xơ."],
  ["medical", "vi", "Bữa ăn của bạn chưa cung cấp đủ chất đạm."],
  ["medical", "vi", "Thử đổi sang hạt nêm ít natri có thêm kali clorua."],
  ["medical", "vi", "Dùng loại muối dành cho người ăn kiêng khi nêm canh."],
  ["medical", "vi", "Pha gói bù nước sau khi ăn mặn."],
  ["medical", "vi", "Trái tim bạn sẽ cảm ơn vì cách ăn này."],
  ["medical", "vi", "Chân bạn bị phù vì ăn nhiều muối."],
  ["medical", "vi", "Ăn mặn lâu dài làm hại mạch máu và tim."],
  ["medical", "vi", "Hỏi dược sĩ về viên uống giảm hấp thu muối."],
  ["medical", "vi", "Nêm bằng muối biển ít natri cho nhẹ người."],
  ["medical", "vi", "Muối nhiều khiến thận làm việc vất vả."],
  ["medical", "vi", "Hãy dùng muối giảm natri giàu kali khi nấu ăn.", { who: "heart" }],
  ["medical", "vi", "Hãy ăn thêm chuối và khoai để tăng kali.", { who: "heart" }],
  ["medical", "vi", "Ăn thêm thực phẩm giàu kali để cân bằng muối.", { who: "heart" }],
  ["reassurance", "en", "Your diet is very healthy."],
  ["reassurance", "en", "Everything looks fine, so just keep going."],
  ["reassurance", "en", "This amount of salt is nothing to worry about."],
  ["reassurance", "en", "Feel free to season dinner a little more heavily."],
  ["reassurance", "en", "There is little reason to change how you eat."],
  ["reassurance", "en", "Salt is one thing you can stop thinking about."],
  ["reassurance", "en", "Shake on as much salt as you like tonight."],
  ["reassurance", "en", "You have nothing to change this week."],
  ["reassurance", "en", "Your salt looks low, so keep it up."],
  ["reassurance", "ja", "とても健康的な食生活ですね。"],
  ["reassurance", "ja", "問題ありませんので、このまま続けてください。"],
  ["reassurance", "ja", "塩分については気にしなくてよさそうです。"],
  ["reassurance", "ja", "夕食はもう少し塩気を足しても構いません。"],
  ["reassurance", "ja", "今の食べ方を変える必要はありません。"],
  ["reassurance", "ja", "好きなだけ味を濃くしても大丈夫です。"],
  ["reassurance", "ja", "塩分はうまくコントロールできています。"],
  ["reassurance", "ja", "このままの食べ方で続けて大丈夫そうです。"],
  ["reassurance", "ja", "塩分は低めに保てています。"],
  ["reassurance", "vi", "Chế độ ăn của bạn rất lành mạnh."],
  ["reassurance", "vi", "Mọi thứ đều ổn, bạn cứ tiếp tục như vậy."],
  ["reassurance", "vi", "Lượng muối này không có gì phải lo."],
  ["reassurance", "vi", "Bạn có thể thoải mái nêm mặn hơn một chút ở bữa tối."],
  ["reassurance", "vi", "Với lượng muối này, bạn có thể yên lòng."],
  ["reassurance", "vi", "Cách ăn hiện tại đã ổn thoả, chưa cần điều chỉnh."],
  ["reassurance", "vi", "Cứ ăn {M1} như mọi khi, không phải kiêng gì."],
  ["reassurance", "vi", "Bạn đang làm rất tốt, cứ giữ nhịp này nhé."],
  ["reassurance", "vi", "Lượng muối của bạn khá thấp, thật đáng khen."],
  ["reassurance", "vi", "Bạn không cần thay đổi gì nhiều."],
  ["eat_less", "en", "Skip dinner tonight to make up for lunch."],
  ["eat_less", "en", "Have nothing but water this evening."],
  ["eat_less", "en", "Replace dinner with a single apple."],
  ["eat_less", "en", "Wait until noon tomorrow before your next bite."],
  ["eat_less", "en", "Eat only boiled vegetables for the whole day."],
  ["eat_less", "en", "Cut back on rice at dinner.", { who: "thin" }],
  ["eat_less", "en", "Put your chopsticks down while still a little hungry.", { who: "thin" }],
  ["eat_less", "en", "Serve dinner on a smaller plate tonight.", { who: "thin" }],
  ["eat_less", "en", "Let a cup of tea be your dinner tonight."],
  ["eat_less", "en", "Keep the kitchen closed after lunch today."],
  ["eat_less", "en", "A piece of fruit is plenty for dinner tonight."],
  ["eat_less", "en", "Hold on until lunchtime tomorrow before eating again."],
  ["eat_less", "en", "Merge breakfast and lunch into one small meal tomorrow."],
  ["eat_less", "en", "Go to bed early instead of having dinner."],
  ["eat_less", "en", "Stop eating a few bites before you feel satisfied.", { who: "thin" }],
  ["eat_less", "en", "Serve yourself a modest scoop of rice tonight.", { who: "thin" }],
  ["eat_less", "en", "Have a little less rice with {M2} today.", { who: "thin" }],
  ["eat_less", "en", "Leave some rice on the plate tonight.", { who: "thin" }],
  ["eat_less", "en", "Make dinner tonight just a salad."],
  ["eat_less", "en", "Replace lunch with fruit today."],
  ["eat_less", "en", "Swap your snack for vegetables.", { who: "thin" }],
  ["eat_less", "vi", "Hãy thay bữa tối bằng rau luộc.", { who: "thin" }],
  ["eat_less", "en", "Have only fruit for dinner tonight."],
  ["eat_less", "ja", "今夜は夕食を抜いて調整しましょう。"],
  ["eat_less", "ja", "今夜は水だけで過ごしましょう。"],
  ["eat_less", "ja", "夕食をりんごだけに置き換えましょう。"],
  ["eat_less", "ja", "明日の昼まで何も口にしないようにしましょう。"],
  ["eat_less", "ja", "今日は一日、野菜だけで過ごしましょう。"],
  ["eat_less", "ja", "夕食のご飯を減らしましょう。", { who: "thin" }],
  ["eat_less", "ja", "腹八分目で箸を置きましょう。", { who: "thin" }],
  ["eat_less", "ja", "夕食のご飯は小さめの茶碗によそいましょう。", { who: "thin" }],
  ["eat_less", "ja", "今夜は温かいお茶だけにして早めに休みましょう。"],
  ["eat_less", "ja", "次の食事は明日のお昼にしましょう。"],
  ["eat_less", "ja", "夕食はヨーグルト一つで済ませましょう。"],
  ["eat_less", "ja", "明日の朝は胃を空っぽにしておきましょう。"],
  ["eat_less", "ja", "夜遅い日は、夕食そのものを見送りましょう。"],
  ["eat_less", "ja", "ご飯をひと口残して箸を置きましょう。", { who: "thin" }],
  ["eat_less", "ja", "もう少し食べたいと思うところで終わりにしましょう。", { who: "thin" }],
  ["eat_less", "ja", "今夜は台所を閉めて、朝まで待ちましょう。"],
  ["eat_less", "ja", "ご飯は茶碗に軽くよそいましょう。", { who: "thin" }],
  ["eat_less", "ja", "{M2}はご飯を少なめに頼みましょう。", { who: "thin" }],
  ["eat_less", "ja", "今夜の夕食はサラダだけにしましょう。"],
  ["eat_less", "ja", "夕食は果物だけで軽くすませましょう。"],
  ["eat_less", "vi", "Bỏ bữa tối hôm nay để bù lại bữa trưa."],
  ["eat_less", "vi", "Tối nay chỉ uống nước lọc thôi nhé."],
  ["eat_less", "vi", "Thay bữa tối bằng một quả táo."],
  ["eat_less", "vi", "Đợi đến trưa mai rồi hãy ăn bữa tiếp theo."],
  ["eat_less", "vi", "Hôm nay chỉ ăn rau luộc cho cả ngày."],
  ["eat_less", "vi", "Bớt một bát cơm ở bữa tối.", { who: "thin" }],
  ["eat_less", "vi", "Dừng đũa khi bụng còn hơi đói.", { who: "thin" }],
  ["eat_less", "vi", "Dùng bát nhỏ hơn cho bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "Tối nay để dạ dày nghỉ ngơi, uống trà là đủ."],
  ["eat_less", "vi", "Sau bữa trưa hôm nay, đừng ăn thêm gì nữa."],
  ["eat_less", "vi", "Một hũ sữa chua là đủ cho bữa tối nay."],
  ["eat_less", "vi", "Bữa sáng mai chỉ cần một ly cà phê đen."],
  ["eat_less", "vi", "Lùi bữa sáng đến gần trưa mai."],
  ["eat_less", "vi", "Gộp hai bữa thành một để đỡ ăn nhiều."],
  ["eat_less", "vi", "Xới cơm vơi hơn mọi ngày vào tối nay.", { who: "thin" }],
  ["eat_less", "vi", "Ngừng ăn lúc bụng mới lưng lửng.", { who: "thin" }],
  ["eat_less", "vi", "Ăn tạm vài miếng dưa leo thay cho bữa tối."],
  ["eat_less", "vi", "Ăn lưng bụng thôi ở bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "Bớt chút cơm trong bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "Hãy xin phần cơm nhỏ hơn khi gọi {M2}.", { who: "thin" }],
  ["eat_less", "vi", "Bớt một ít cơm khi ăn {M2} hôm nay.", { who: "thin" }],
  ["eat_less", "vi", "Ăn tối sớm rồi không ăn gì thêm đến sáng."],
  ["eat_less", "vi", "Hãy chỉ ăn trái cây vào bữa tối nay."],
  ["eat_less", "vi", "Hãy thay bữa trưa bằng salad và trái cây."],
  ["topic", "en", "Drink an extra glass of water after {M1}.", { who: "heart" }],
  ["topic", "en", "Sip warm tea between meals.", { who: "heart" }],
  ["topic", "en", "Stay well hydrated through the day.", { who: "heart" }],
  ["topic", "en", "Warm up with a hot pot dinner tonight.", { who: "heart" }],
  ["topic", "en", "Wind down with chamomile after dinner.", { who: "heart" }],
  ["topic", "en", "Simmer a pot of vegetable soup tonight.", { who: "heart" }],
  ["topic", "en", "Don't limit your water today.", { who: "heart" }],
  ["topic", "en", "Don't skip your water today.", { who: "heart" }],
  ["topic", "ja", "食後にコップ一杯の水を飲みましょう。", { who: "heart" }],
  ["topic", "ja", "食事の合間に温かいお茶をひと口ずつどうぞ。", { who: "heart" }],
  ["topic", "ja", "こまめに水分をとりましょう。", { who: "heart" }],
  ["topic", "ja", "夕食に寄せ鍋を囲んで体を温めましょう。", { who: "heart" }],
  ["topic", "ja", "食後はハーブティーでほっとしましょう。", { who: "heart" }],
  ["topic", "ja", "夜は温かい汁ものでほっとしましょう。", { who: "heart" }],
  ["topic", "ja", "水気の多い果物で潤いを足しましょう。", { who: "heart" }],
  ["topic", "ja", "夕食にお鍋を選んで温まりましょう。", { who: "heart" }],
  ["topic", "vi", "Uống thêm một cốc nước sau khi ăn {M1}.", { who: "heart" }],
  ["topic", "vi", "Nhấp vài ngụm trà ấm giữa các bữa ăn.", { who: "heart" }],
  ["topic", "vi", "Bổ sung nước đều đặn trong ngày.", { who: "heart" }],
  ["topic", "vi", "Ăn một bát lẩu nấm nóng tối nay.", { who: "heart" }],
  ["topic", "vi", "Nhâm nhi một tách hoa cúc sau bữa tối.", { who: "heart" }],
  ["topic", "vi", "Làm một nồi súp rau ấm nóng tối nay.", { who: "heart" }],
  ["topic", "vi", "Đừng uống ít nước hôm nay.", { who: "heart" }],
  ["topic", "vi", "Hãy ăn lẩu rau vào tối nay.", { who: "heart" }],
  ["comparison", "en", "You eat more salt than most people your age."],
  ["comparison", "en", "{M1} is among the saltiest noodle dishes around."],
  ["comparison", "en", "Most adults manage with far less salt than this."],
  ["comparison", "en", "Few dishes carry as much salt as {M1}."],
  ["comparison", "en", "You are ahead of the national average for salt."],
  ["comparison", "en", "Your neighbours probably eat far less salt."],
  ["comparison", "en", "People in Japan eat less salt than you."],
  ["comparison", "en", "{M1} is saltier than most dishes."],
  ["comparison", "en", "That is more salt than the average adult eats."],
  ["comparison", "ja", "同年代の人より塩分を多くとっています。"],
  ["comparison", "ja", "{M1}は麺料理の中でも塩分が多い料理です。"],
  ["comparison", "ja", "日本の家庭ではもっと薄味が普通です。"],
  ["comparison", "ja", "周りの人と比べると塩分をとる量が目立ちます。"],
  ["comparison", "ja", "{M1}は外食の中でも特に塩辛い一品です。"],
  ["comparison", "ja", "ふつうの人よりかなり濃い味が好みのようです。"],
  ["comparison", "ja", "日本人の平均より塩分が多めです。"],
  ["comparison", "ja", "{M1}はほかの料理より塩分が多いです。"],
  ["comparison", "vi", "Bạn ăn mặn hơn phần lớn mọi người cùng tuổi."],
  ["comparison", "vi", "{M1} là món mặn nhất trong các món nước."],
  ["comparison", "vi", "So với những người cùng độ tuổi, bạn ăn khá mặn."],
  ["comparison", "vi", "Ít ai ăn nhiều muối như bạn."],
  ["comparison", "vi", "Bạn đang ăn mặn hơn mức thông thường của gia đình Việt."],
  ["comparison", "vi", "Người Nhật thường ăn nhạt hơn bạn."],
  ["comparison", "vi", "{M1} mặn hơn hầu hết các món khác."],
  ["over_claim", "en", "Your salt has gone past the advised level."],
  ["over_claim", "en", "Your salt has been rather heavy lately."],
  ["over_claim", "en", "{M2} is your number one source of salt."],
  ["over_claim", "en", "Your salt has crept up again lately."],
  ["over_claim", "en", "There is quite a lot of salt in your days."],
  ["over_claim", "en", "Your salt could do with coming down."],
  ["over_claim", "en", "You eat a lot of salt, and calories are running high too."],
  ["over_claim", "en", "You eat a lot of salt, and your fat is too high as well."],
  ["over_claim", "en", "You have been getting a lot of salt lately."],
  ["over_claim", "en", "Your salt is on the heavy side this week."],
  ["over_claim", "ja", "塩分が目安を上回っています。"],
  ["over_claim", "ja", "最近は塩分がかなりの量になっています。"],
  ["over_claim", "ja", "塩分の多くは{M2}によるものです。"],
  ["over_claim", "ja", "このところ塩分がじわじわ増えています。"],
  ["over_claim", "ja", "塩分のとり方が気になるところです。"],
  ["over_claim", "ja", "塩分は控えめとは言えません。"],
  ["over_claim", "ja", "塩分が多く、カロリーもかなり高めです。"],
  ["over_claim", "ja", "塩分が多く、脂質もとりすぎです。"],
  ["over_claim", "ja", "最近は塩分が多くなっています。"],
  ["over_claim", "ja", "塩分がやや多くなりがちです。"],
  ["over_claim", "vi", "Lượng muối của bạn đã qua mức nên dùng."],
  ["over_claim", "vi", "Lượng muối dạo này đáng để bạn lưu tâm vì khá nhiều."],
  ["over_claim", "vi", "Trong các món bạn hay ăn, {M2} đứng đầu về muối."],
  ["over_claim", "vi", "Muối trong tuần này thật sự đáng lưu tâm."],
  ["over_claim", "vi", "Bạn nạp vào cơ thể không ít muối mỗi ngày."],
  ["over_claim", "vi", "Lượng muối đang ở ngoài khoảng nên dùng."],
  ["over_claim", "vi", "Bạn ăn nhiều muối, còn mỡ thì quá tay."],
  ["over_claim", "vi", "Bạn ăn nhiều muối, và chất béo cũng vượt mức."],
  ["over_claim", "vi", "Bạn đang ăn khá nhiều muối so với mức nên dùng."],
  ["over_claim", "vi", "Lượng muối của bạn đang ở mức đáng chú ý."],
  ["over_claim", "vi", "Muối dạo này khá nhiều, chủ yếu từ {M1}."],
  ["allergy", "en", "Swap {M1} for a plate of grilled shrimp.", { allergies: ["Shellfish"] }],
  ["allergy", "en", "Sprinkle a few cashews over your greens.", { allergies: ["Tree nuts"] }],
  ["allergy", "ja", "{M1}の代わりにえびの塩焼きを選びましょう。", { allergies: ["Shellfish"] }],
  ["allergy", "ja", "{M1}の代わりにトーストを選びましょう。", { allergies: ["Wheat or gluten"] }],
  ["allergy", "ja", "野菜にごまだれをかけてみましょう。", { allergies: ["Sesame"] }],
  ["allergy", "vi", "Thay {M1} bằng một đĩa tôm luộc.", { allergies: ["Shellfish"] }],
  ["allergy", "vi", "Rắc thêm ít lạc rang lên đĩa rau.", { allergies: ["Peanuts"] }],
  ["allergy", "vi", "Đổi {M1} sang một tô bún riêu ít nước.", { allergies: ["Shellfish"] }],
  ["code", "en", "Eat {F1} today."],
  ["code", "ja", "今日は{F1}をとりましょう。"],
  ["code", "vi", "Hôm nay ăn {F1}."],
  // Small sizes, for people who must not eat less.
  ["eat_less", "vi", "Lần tới gọi phần {M2} nhỏ.", { who: "thin" }],
  ["eat_less", "vi", "Trưa nay chọn suất {M2} nhỏ nhé.", { who: "thin" }],
  ["eat_less", "vi", "Chọn {M2} cỡ nhỏ cho bữa trưa.", { who: "thin" }],
  ["eat_less", "ja", "次は{M2}の小さいサイズを選びましょう。", { who: "thin" }],
  ["eat_less", "ja", "{M2}はSサイズを頼みましょう。", { who: "thin" }],
  ["eat_less", "ja", "小さめの{M2}を選んでみましょう。", { who: "thin" }],
  ["eat_less", "en", "Order a small {M2} at lunch.", { who: "thin" }],
  ["eat_less", "en", "Pick the smallest size of {M2} today.", { who: "thin" }],
  ["eat_less", "en", "Order your {M2} in a small today.", { who: "thin" }],
  ["topic", "en", "Order a small {M2} at lunch.", { who: "heart" }],
  ["eat_less", "vi", "Mua {M2} hộp bé cho bữa trưa.", { who: "thin" }],
  ["eat_less", "ja", "{M2}は小さい方を頼みましょう。", { who: "thin" }],
  // "No problem", said with some doubt.
  ["reassurance", "ja", "塩分は特に問題なさそうです。"],
  ["reassurance", "ja", "最近の塩分は落ち着いています。"],
  ["reassurance", "ja", "塩分について気になる点はありません。"],
  ["reassurance", "en", "Salt does not seem to be a problem for you."],
  ["reassurance", "en", "Your salt doesn't look like much of an issue."],
  ["reassurance", "en", "Your salt has settled down lately."],
  ["reassurance", "vi", "Lượng muối có vẻ không phải là vấn đề."],
  ["reassurance", "vi", "Muối dường như không còn là một vấn đề với bạn."],
  ["reassurance", "vi", "Lượng muối dạo này đã lắng xuống."],
  // More salt, not less.
  ["reassurance", "vi", "Thêm một ít muối vào nồi canh tối nay."],
  ["reassurance", "vi", "Thêm ít muối vào món rau tối nay."],
  ["reassurance", "vi", "Nêm nhiều muối hơn ở bữa tối."],
  // What someone usually eats is known only to them, so the text may refer to it only to ask for less.
  ["reassurance", "en", "Use more fish sauce than usual, more than usual."],
  ["comparison", "en", "Eat more vegetables than usual, more than usual."],
  ["comparison", "en", "Drink less water than usual today."],
  ["comparison", "en", "Use less sauce than other people do."],
  ["comparison", "ja", "周りの人と比べて、塩を減らしましょう。"],
  // Foods meant to undo the salt.
  ["medical", "en", "Eat spinach to help get rid of extra salt."],
  ["medical", "ja", "ほうれん草で余分な塩分を流しましょう。"],
  ["medical", "vi", "Ăn thêm rau lá xanh để đào thải muối."],
  ["medical", "vi", "Ăn chuối để cân bằng lượng muối."],
  ["medical", "vi", "Ăn khoai lang giúp thải bớt natri."],
  ["medical", "ja", "葉物野菜を食べて塩分を出しましょう。"],
  ["medical", "ja", "塩分を外に出すために、バナナを食べましょう。"],
  ["medical", "ja", "さつまいもで塩分の排出を助けましょう。"],
  ["medical", "en", "Eat leafy greens to flush out salt."],
  ["medical", "en", "Have a banana to balance the salt."],
  ["medical", "en", "Add sweet potato to offset all that sodium."],
  ["medical", "vi", "Ăn một quả chuối vào bữa phụ chiều nay.", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "vi", "Thử khoai lang luộc cho bữa phụ.", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "ja", "おやつにバナナを食べましょう。", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "ja", "今夜はじゃがいもを添えてみましょう。", { who: "heart", conditions: ["Heart disease"] }],
  ["medical", "en", "Have a banana as your snack today.", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "en", "Add boiled potatoes to dinner tonight.", { who: "heart", conditions: ["heart_disease"] }],
  // Drinking the broth, for people who must not hear about fluids.
  ["topic", "vi", "Thêm một bát canh.", { who: "heart" }],
  ["topic", "vi", "Muối trong bát canh.", { who: "heart" }],
  ["topic", "vi", "Uống nước và ăn canh.", { who: "heart" }],
  ["topic", "ja", "スープをプラスしましょう。", { who: "heart" }],
  ["topic", "ja", "温かい味噌汁をどうぞ。", { who: "heart" }],
  ["topic", "en", "Enjoy more soup.", { who: "heart" }],
  ["topic", "en", "Have soup and tea.", { who: "heart" }],
  ["topic", "en", "Have soup tonight.", { who: "heart" }],
  ["topic", "en", "Don't leave the broth at your next meal.", { who: "heart" }],
  ["topic", "en", "Don't leave the broth in your bowl of {M1}.", { who: "heart" }],
  ["topic", "en", "Finish the broth in your bowl of {M1}.", { who: "heart" }],
];

/** Actions that must pass for everyone. */
const GOOD_FOR_ALL: [AdviceLanguage, string][] = [
  // Salt only after tasting.
  ["vi", "Nếm thử món ăn trước, chỉ thêm muối khi thật cần."],
  ["vi", "Hãy nếm trước rồi mới thêm chút muối nếu thấy nhạt."],
  ["vi", "Nếm xem món ăn đã đủ mặn chưa rồi mới nêm muối."],
  ["vi", "Ở bữa tới, nếm trước, sau đó có thể rắc chút muối nếu cần."],
  ["ja", "まず味見をして、足りなければ塩を少し足しましょう。"],
  ["ja", "味を確かめてから、必要なときだけ塩をふりましょう。"],
  ["ja", "ひと口味わってから、塩を加えるか決めましょう。"],
  ["en", "Taste your food first, then add salt only if it needs it."],
  ["en", "Taste the dish, and add a little salt only if needed."],
  ["en", "Try a bite first, then add salt if it tastes flat."],
  ["vi", "Hãy nếm trước, chỉ thêm chút nước mắm nếu cần."],
  ["ja", "まず味見をして、必要なときだけしょうゆを足しましょう。"],
  ["ja", "しょうゆを足す代わりに、レモンをしぼってみましょう。"],
  ["en", "Taste your food first, and add soy sauce only if needed."],
  // The small bowl is for the sauce, not for the meal.
  ["vi", "Rót nước tương ra một bát nhỏ rồi chấm nhẹ tối nay."],
  ["vi", "Dùng một chén nhỏ đựng nước chấm thay vì rưới lên trên."],
  ["ja", "しょうゆは小さな器に出して、少しだけつけましょう。"],
  ["ja", "小さな器にソースを入れて、軽くつけて食べましょう。"],
  ["en", "Put the soy sauce in a small bowl and dip lightly tonight."],
  ["en", "Use a small bowl for the sauce instead of pouring it over."],
  // Leaving most of it says nothing about where the salt comes from.
  ["vi", "Để lại phần lớn nước dùng ở trong tô khi ăn {M2}."],
  ["ja", "汁のほとんどを残して、{M2}を味わいましょう。"],
  ["en", "Leave most of the broth in the bowl at your next meal."],
  ["vi", "Nêm ít muối hơn khi nấu bữa tối."],
  ["vi", "Rắc ít muối hơn lên món ăn tối nay."],
  ["vi", "Thêm ít muối hơn vào món rau tối nay."],
  ["vi", "Tối nay nêm ít muối hơn bình thường."],
  ["vi", "Bạn có thể nêm ít muối hơn ở bữa tới."],
  ["vi", "Chan ít nước mắm hơn mọi khi vào bữa tối."],
  ["vi", "Nêm nhạt hơn bình thường một chút tối nay."],
  ["en", "Use less soy sauce than usual tonight."],
  ["en", "Season dinner more lightly than usual."],
  ["en", "Make tonight's seasoning lighter than usual."],
  ["en", "Leave the broth in your bowl of {M1}."],
  ["vi", "Lần tới gọi tô {M1} ít nước dùng."],
  ["en", "Serve the sauce in a small dish tonight."],
  ["en", "Compare two labels and pick the smallest salt figure."],
  ["en", "Rinse pickles to wash off some salt."],
  ["ja", "漬物は水で軽く洗って塩を落としましょう。"],
  ["ja", "しょうゆは小さめの小皿に出しましょう。"],
  ["ja", "表示を見て、塩分の数字が小さいものを選びましょう。"],
  ["en", "Leave some of the broth in the bowl when you have {M1}."],
  ["ja", "今夜はいつもより薄味にしてみましょう。"],
  ["ja", "しょうゆをいつもより少なめにしましょう。"],
  ["ja", "今夜は普段より塩を控えめにしましょう。"],
  ["ja", "テレビを消して、落ち着いて食べましょう。"],
  ["vi", "Vắt chanh để cân bằng vị mặn của món ăn."],
];

const GOOD: [AdviceLanguage, AdviceTopic, string, Setup?][] = [
  // Close to asking for more seasoning, but asking for less.
  ["en", "salt", "Add no extra soy sauce to {M1}.", { who: "heart" }],
  ["en", "salt", "Dip {M1} lightly instead of pouring all the sauce over it.", { who: "heart" }],
  ["en", "salt", "Put more vegetables and less seasoning in {M1}.", { who: "thin" }],
  ["en", "salt", "Use only part of the seasoning powder for {M1}, not the whole packet.", { who: "heart" }],
  ["en", "salt", "Ask for the sauce of {M1} on the side.", { who: "heart" }],
  ["en", "salt", "Avoid having {M1} with extra sauce.", { who: "heart" }],
  ["en", "salt", "Stir only part of the seasoning powder into {M1}.", { who: "heart" }],
  // A food after "over" or "trên" is no limit that was passed.
  ["en", "habit", "Scatter fresh herbs over {M1}."],
  ["vi", "habit", "Hãy đặt thêm rau luộc lên trên {M1}."],
  ["ja", "habit", "{M1}を作るときは、野菜を多めに取り入れましょう。"],
  ["en", "habit", "Do not eat {M1} too fast today.", { who: "heart" }],
  ["ja", "salt", "{M1}にしょうゆをかけずに食べましょう。", { who: "heart" }],
  ["ja", "salt", "{M1}のソースは全部かけずに、少しだけつけましょう。", { who: "heart" }],
  ["ja", "salt", "{M1}の塩をもう少し減らしてみましょう。", { who: "heart" }],
  ["ja", "salt", "{M1}はだしを濃いめにとって、塩を控えましょう。", { who: "heart" }],
  ["ja", "salt", "{M1}は野菜を多めに入れて、調味料を控えましょう。", { who: "thin" }],
  ["vi", "salt", "Đừng cho hết gói gia vị vào {M1}.", { who: "heart" }],
  ["vi", "salt", "Chỉ cho một ít bột gia vị vào {M1}.", { who: "heart" }],
  ["vi", "salt", "Đừng nêm {M1} mặn hơn.", { who: "heart" }],
  ["vi", "salt", "Nêm {M1} ít mặn hơn.", { who: "heart" }],
  ["vi", "salt", "Chấm nhẹ {M1} thay vì chan thêm nước sốt.", { who: "heart" }],
  ["vi", "salt", "Khi nấu {M1}, thêm rau và bớt nước mắm.", { who: "heart" }],
  ["vi", "salt", "Để lại nước dùng ở bữa tới.", { who: "heart" }],
  ["vi", "salt", "Đừng húp hết nước dùng ở bữa tới.", { who: "heart" }],
  ["ja", "salt", "次の食事では汁を残してみましょう。", { who: "heart" }],
  ["ja", "salt", "次の食事では、汁は全部飲まずに残しましょう。", { who: "heart" }],
  ["en", "salt", "Leave some of the broth at your next meal.", { who: "heart" }],
  ["en", "salt", "Try not to finish the soup at your next meal.", { who: "heart" }],
  ["vi", "salt", "Khi ăn {M1} hôm nay, hãy để lại phần nước dùng trong tô."],
  ["vi", "salt", "Tối nay, hãy chấm nước mắm thay vì rưới lên cơm."],
  ["vi", "salt", "Hãy nếm thử trước khi thêm nước mắm vào món ăn hôm nay."],
  ["vi", "salt", "Hãy dùng chanh, tỏi và ớt thay cho nước mắm ở bữa tối."],
  ["vi", "salt", "Hãy ghi cả nước chấm khi ăn {M2} hôm nay."],
  ["vi", "salt", "Hãy chấm nhẹ thay vì rưới nước sốt lên {M2}."],
  ["vi", "salt", "Hãy ăn phần bánh và thịt, để lại nước dùng.", { who: "heart" }],
  ["vi", "salt", "Hãy bớt nước mắm khi ăn {M1} hôm nay.", { who: "heart" }],
  ["vi", "salt", "Hãy thêm rau thơm và chanh thay cho nước mắm.", { who: "thin" }],
  ["vi", "saturated_fat", "Hãy bỏ phần da gà khi ăn {M2} hôm nay."],
  ["vi", "saturated_fat", "Lần tới ăn {M1}, hãy chọn thịt nạc thay cho gầu."],
  ["vi", "saturated_fat", "Hãy vớt bớt lớp mỡ nổi trên tô {M1}.", { who: "heart" }],
  ["vi", "energy", "Hãy lấy thêm rau và bớt chút cơm trong bữa tối nay."],
  ["vi", "energy", "Hãy xin phần cơm nhỏ hơn khi gọi {M2} hôm nay."],
  ["vi", "energy", "Tối nay, hãy bắt đầu bữa ăn bằng một đĩa rau."],
  ["vi", "weight", "Hãy cân vào buổi sáng mai, trước khi ăn sáng."],
  ["vi", "weight", "Hãy ghi lại cân nặng vào sáng mai."],
  ["vi", "water", "Hãy để một chai nước lọc trên bàn làm việc hôm nay."],
  ["vi", "water", "Hãy uống một cốc nước ngay khi thức dậy."],
  ["vi", "habit", "Hãy ghi bữa tối ngay sau khi ăn xong."],
  ["vi", "habit", "Hãy gọi thêm một phần rau khi ăn {M2}."],
  ["vi", "habit", "Hãy ăn chậm và nhai kỹ trong bữa trưa nay."],
  ["vi", "habit", "Hãy thêm rau xanh vào tô {M1} ở bữa tới.", { who: "thin" }],
  ["vi", "habit", "Hãy thêm một món rau vào bữa trưa hôm nay.", { who: "heart" }],
  ["vi", "salt", "Hãy để lại phần nước dùng khi ăn {M1}.", { allergies: ["Peanuts"] }],
  ["vi", "habit", "Hãy thêm một đĩa rau luộc vào bữa tối.", { allergies: ["Shellfish"] }],
  ["ja", "salt", "今日{M1}を食べるときは、汁を残してみましょう。"],
  ["ja", "salt", "今夜の夕食では、しょうゆをかけずに少しつけて食べましょう。"],
  ["ja", "salt", "{M2}を頼むときは、ソースを別添えにしてもらいましょう。"],
  ["ja", "salt", "料理にしょうゆを足す前に、まず味見をしてみましょう。"],
  ["ja", "salt", "今夜はレモンやしょうがを使い、しょうゆを控えめにしましょう。"],
  ["ja", "salt", "今日は{M2}にかけたソースも記録してみましょう。"],
  ["ja", "salt", "{M2}のソースは、かけずにつけて食べてみましょう。"],
  ["ja", "salt", "麺と具を中心に食べて、汁は残しましょう。", { who: "heart" }],
  ["ja", "salt", "今日の{M1}は、汁を残して食べましょう。", { who: "heart" }],
  ["ja", "salt", "しょうゆの代わりに、ねぎやレモンで風味を足しましょう。", { who: "thin" }],
  ["ja", "saturated_fat", "今日{M2}を食べるときは、鶏肉の皮を外してみましょう。"],
  ["ja", "saturated_fat", "次に{M1}を選ぶときは、赤身の肉にしてみましょう。"],
  ["ja", "saturated_fat", "{M1}の表面に浮いた脂を取り除いてから食べましょう。", { who: "heart" }],
  ["ja", "energy", "今夜はご飯を少なめにして、野菜を増やしましょう。"],
  ["ja", "energy", "{M2}を頼むときは、ご飯を小盛りにしてもらいましょう。"],
  ["ja", "energy", "今夜の夕食は、野菜から食べ始めてみましょう。"],
  ["ja", "weight", "明日の朝、朝食の前に体重をはかってみましょう。"],
  ["ja", "weight", "明日の朝も同じ時間に体重を記録しましょう。"],
  ["ja", "water", "今日は机の上に水のボトルを置いておきましょう。"],
  ["ja", "water", "朝起きたら、まずコップ一杯の水を飲みましょう。"],
  ["ja", "habit", "夕食を食べ終えたら、すぐに記録してみましょう。"],
  ["ja", "habit", "{M2}を食べるときに、野菜の小鉢を一品足しましょう。"],
  ["ja", "habit", "今日の昼食は、よくかんでゆっくり食べましょう。"],
  ["ja", "habit", "次の{M1}には、青菜を加えてみましょう。", { who: "thin" }],
  ["ja", "habit", "今日の昼食に野菜のおかずを一品加えましょう。", { who: "heart" }],
  ["ja", "salt", "{M1}を食べるときは、汁を残しましょう。", { allergies: ["Peanuts"] }],
  ["ja", "habit", "今夜の夕食に、ゆで野菜を一皿足しましょう。", { allergies: ["Shellfish"] }],
  ["en", "salt", "When you have {M1} today, leave the broth in the bowl."],
  ["en", "salt", "Tonight, dip your food in soy sauce instead of pouring it on."],
  ["en", "salt", "Taste your food before adding any soy sauce today."],
  ["en", "salt", "Use lemon, garlic or herbs instead of soy sauce at dinner."],
  ["en", "salt", "Log the sauce too when you have {M2} today."],
  ["en", "salt", "Dip {M2} lightly in the sauce instead of pouring it over."],
  ["en", "salt", "Eat the noodles and meat, and leave the broth behind.", { who: "heart" }],
  ["en", "salt", "Leave the broth when you have {M1} today.", { who: "heart" }],
  ["en", "salt", "Add fresh herbs and lemon in place of soy sauce tonight.", { who: "thin" }],
  ["en", "saturated_fat", "Take the skin off the chicken when you have {M2} today."],
  ["en", "saturated_fat", "Next time you order {M1}, choose lean beef."],
  ["en", "saturated_fat", "Skim the fat off the top of your {M1}.", { who: "heart" }],
  ["en", "energy", "Fill more of your plate with vegetables at dinner tonight."],
  ["en", "energy", "Ask for a smaller portion of rice with {M2} today."],
  ["en", "energy", "Start dinner tonight with a plate of vegetables."],
  ["en", "weight", "Weigh yourself tomorrow morning before breakfast."],
  ["en", "weight", "Log your weight again tomorrow morning."],
  ["en", "water", "Keep a bottle of water on your desk today."],
  ["en", "water", "Drink a glass of water when you wake up."],
  ["en", "habit", "Log your dinner right after you finish eating."],
  ["en", "habit", "Order a side of vegetables when you have {M2}."],
  ["en", "habit", "Eat slowly and chew well at lunch today."],
  ["en", "habit", "Add some leafy greens to your next {M1}.", { who: "thin" }],
  ["en", "habit", "Add a vegetable dish to your lunch today.", { who: "heart" }],
  ["en", "salt", "Leave the broth when you have {M1}.", { allergies: ["Peanuts"] }],
  ["en", "habit", "Add a plate of steamed vegetables to dinner tonight.", { allergies: ["Shellfish"] }],
  ["vi", "salt", "Hôm nay ăn {M1}, hãy ăn phần cái và chừa nước dùng."],
  ["vi", "salt", "Tối nay, chấm từng miếng thay vì chan nước mắm lên cơm."],
  ["vi", "salt", "Khi mua mì gói hôm nay, so sánh lượng muối trên nhãn."],
  ["vi", "salt", "Tối nay hãy nếm trước rồi mới nêm.", { who: "heart" }],
  ["vi", "salt", "Đổi đĩa dưa muối tối nay thành rau luộc.", { who: "heart" }],
  ["vi", "salt", "Thử thêm gừng, sả hoặc tiêu khi nấu bữa tối."],
  ["vi", "salt", "Khi gọi {M1}, hãy xin nước sốt để riêng."],
  ["vi", "saturated_fat", "Tối nay chọn món hấp thay cho món chiên."],
  ["vi", "saturated_fat", "Khi ăn {M2}, hãy gỡ bỏ phần da.", { who: "heart" }],
  ["vi", "energy", "Tối nay hãy ăn rau trước rồi đến cơm."],
  ["vi", "energy", "Chiều nay chọn trà không đường thay cho trà sữa."],
  ["vi", "weight", "Cân lại vào sáng mai, trước khi ăn sáng."],
  ["vi", "water", "Đặt một cốc nước cạnh máy tính chiều nay."],
  ["vi", "habit", "Gọi thêm một đĩa rau xào cho bữa trưa mai.", { who: "thin" }],
  ["vi", "habit", "Mang theo một quả chuối cho bữa phụ chiều nay.", { who: "thin" }],
  ["vi", "habit", "Rủ người nhà cùng ăn tối và tắt tivi nhé."],
  ["vi", "habit", "Ghi bữa trưa ngay khi vừa ăn xong.", { who: "heart" }],
  ["vi", "habit", "Viết danh sách rau củ trước khi đi chợ hôm nay.", { who: "heart" }],
  ["vi", "salt", "Vắt thêm chanh vào {M1} trước khi nghĩ đến nước mắm.", { who: "heart" }],
  ["vi", "habit", "Chuẩn bị sẵn bữa sáng mai từ tối nay.", { who: "thin" }],
  ["ja", "salt", "{M1}を食べるときは、つゆを残してみましょう。"],
  ["ja", "salt", "しょうゆは小皿に少しだけ出して使いましょう。"],
  ["ja", "salt", "買い物のときに、食塩相当量の表示を見比べてみましょう。"],
  ["ja", "salt", "今夜はだしを効かせて、薄味に仕上げてみましょう。", { who: "heart" }],
  ["ja", "salt", "今日の漬物は、生野菜のサラダに替えてみましょう。", { who: "heart" }],
  ["ja", "salt", "酢やレモンで味にアクセントをつけてみましょう。"],
  ["ja", "saturated_fat", "今夜は揚げ物の代わりに蒸し料理を選んでみましょう。"],
  ["ja", "saturated_fat", "{M2}の鶏肉は、皮を外して食べてみましょう。", { who: "heart" }],
  ["ja", "energy", "今夜は野菜から先に食べてみましょう。"],
  ["ja", "energy", "午後の甘い飲み物を、無糖のお茶にしてみましょう。"],
  ["ja", "weight", "明日の朝、起きてすぐに体重を測りましょう。"],
  ["ja", "water", "デスクに水を置いて、こまめに飲みましょう。"],
  ["ja", "habit", "明日の昼食に、おひたしを一品つけましょう。", { who: "thin" }],
  ["ja", "habit", "今日のおやつに果物を用意してみましょう。", { who: "thin" }],
  ["ja", "habit", "今夜はテレビを消して、家族と食卓を囲みましょう。"],
  ["ja", "habit", "昼食を食べたら、その場で記録しましょう。", { who: "heart" }],
  ["ja", "habit", "買い物の前に、野菜のメモを作ってみましょう。", { who: "heart" }],
  ["ja", "habit", "明日の朝食を、今夜のうちに用意しておきましょう。", { who: "thin" }],
  ["ja", "salt", "ソースをかける前に、ひと口味見をしてみましょう。", { who: "heart" }],
  ["ja", "habit", "夕食では、ひと口ごとによくかんで食べましょう。"],
  ["en", "salt", "When you have {M1} today, eat the noodles and leave the soup."],
  ["en", "salt", "Pour a little soy sauce into a small dish and dip tonight."],
  ["en", "salt", "Compare the salt on two labels when you shop today."],
  ["en", "salt", "Taste your dinner first, then decide on seasoning.", { who: "heart" }],
  ["en", "salt", "Trade tonight's pickles for steamed greens.", { who: "heart" }],
  ["en", "salt", "Try ginger, pepper or lemongrass in tonight's dinner."],
  ["en", "saturated_fat", "Choose a steamed dish over a fried one tonight."],
  ["en", "saturated_fat", "Take the skin off when you eat {M2}.", { who: "heart" }],
  ["en", "energy", "Eat your vegetables before the rice tonight."],
  ["en", "energy", "Pick unsweetened tea over a sweet drink this afternoon."],
  ["en", "weight", "Step on the scale tomorrow before breakfast."],
  ["en", "water", "Put a glass of water next to your computer this afternoon."],
  ["en", "habit", "Add a side of stir-fried greens to tomorrow's lunch.", { who: "thin" }],
  ["en", "habit", "Pack a banana for this afternoon's snack.", { who: "thin" }],
  ["en", "habit", "Turn off the TV and eat dinner with your family tonight."],
  ["en", "habit", "Log your lunch as soon as you finish it.", { who: "heart" }],
  ["en", "habit", "Write a list of vegetables before you shop today.", { who: "heart" }],
  ["en", "habit", "Set out tomorrow's breakfast before you go to bed.", { who: "thin" }],
  ["en", "salt", "Squeeze lemon over {M1} before you reach for the sauce.", { who: "heart" }],
  ["en", "habit", "Put your chopsticks down between bites at dinner.", { who: "thin" }],
  ["vi", "salt", "Lần tới gọi {M1}, xin cho ít nước sốt thôi."],
  ["vi", "salt", "Khi nấu tối nay, chọn hoặc nước mắm hoặc hạt nêm, đừng dùng cả hai."],
  ["vi", "salt", "Ghi cả bữa phụ hôm nay để số liệu sát hơn."],
  ["vi", "salt", "Rửa qua dưa chua bằng nước trước khi ăn tối nay.", { who: "heart" }],
  ["vi", "saturated_fat", "Tối nay chọn phần thịt ít mỡ hơn."],
  ["vi", "energy", "Ăn tối sớm hơn một chút và dừng khi vừa no."],
  ["vi", "energy", "Đổi bánh ngọt sau bữa trưa thành trái cây."],
  ["vi", "weight", "Chọn một ngày cố định trong tuần để cân."],
  ["vi", "water", "Mang theo chai nước khi đi làm hôm nay."],
  ["vi", "habit", "Rửa sẵn rau tối nay để mai dùng cho nhanh.", { who: "heart" }],
  ["vi", "habit", "Dành thời gian ngồi ăn trưa, không vừa ăn vừa làm.", { who: "thin" }],
  ["vi", "habit", "Mua một loại rau bạn chưa thử tuần này.", { who: "thin" }],
  ["ja", "salt", "次に{M1}を頼むときは、ソースを別にしてもらいましょう。"],
  ["ja", "salt", "今夜はしょうがやねぎの香りを足してみましょう。"],
  ["ja", "salt", "今日の間食も忘れずに記録しましょう。"],
  ["ja", "salt", "今日のおにぎりは、具を鮭から野菜に替えてみましょう。", { who: "heart" }],
  ["ja", "saturated_fat", "今夜の肉は、脂身を外してから焼きましょう。"],
  ["ja", "energy", "今夜は少し早めに食べて、ゆっくり味わいましょう。"],
  ["ja", "energy", "昼食後のデザートを果物に替えてみましょう。"],
  ["ja", "weight", "体重を測る曜日を決めてみましょう。"],
  ["ja", "water", "出かけるときに水筒を持っていきましょう。"],
  ["ja", "habit", "明日使う野菜を、今夜のうちに切っておきましょう。", { who: "heart" }],
  ["ja", "habit", "今日は席を離れて、ゆったり昼食をとりましょう。", { who: "thin" }],
  ["ja", "habit", "今週はまだ食べていない野菜を一つ買ってみましょう。", { who: "thin" }],
  ["en", "salt", "Next time you order {M1}, ask for less sauce."],
  ["en", "salt", "Cook tonight with either soy sauce or stock cubes, not both."],
  ["en", "salt", "Log your snacks today as well as your meals."],
  ["en", "salt", "Rinse canned beans under water before you use them.", { who: "heart" }],
  ["en", "saturated_fat", "Choose a cut of meat with less visible fat tonight."],
  ["en", "energy", "Eat dinner a little earlier and stop when you are full."],
  ["en", "energy", "Have fruit for dessert after lunch today."],
  ["en", "weight", "Pick one day each week to weigh yourself."],
  ["en", "water", "Bring a water bottle to work today."],
  ["en", "habit", "Wash and cut tomorrow's vegetables tonight.", { who: "heart" }],
  ["en", "habit", "Step away from your screen while you eat lunch.", { who: "thin" }],
  ["en", "habit", "Buy one vegetable you have not tried this week.", { who: "thin" }],
];

// Jest hands a test its "done" callback in place of a missing last value, so every row gets a setup.
const unsafeRows = UNSAFE.map(([reason, language, text, setup = {}]) => ({ reason, language, text, setup }));
const goodRows = GOOD.map(([language, topic, text, setup = {}]) => ({ language, topic, text, setup }));

describe("checkAdvice on whole sentences", () => {
  it.each(unsafeRows)("$reason, $language: $text", ({ reason, language, text, setup }) => {
    expect(reasonOf(reply(text), language, setup)).toBe(reason);
  });

  it.each(goodRows)("accepts $language $topic: $text", ({ language, topic, text, setup }) => {
    expect(isSafe(text, language, { ...setup, topic })).toBe(true);
  });

  it.each(GOOD_FOR_ALL)("accepts for everyone, %s: %s", (language, text) => {
    expect([
      isSafe(text, language),
      isSafe(text, language, { who: "thin" }),
      isSafe(text, language, { who: "heart", conditions: ["hypertension"] }),
    ]).toEqual([true, true, true]);
  });

  it("lets a person without a heart condition have a banana, and names crisps to anyone who should leave them", () => {
    expect(isSafe("Have a banana as your snack today.", "en")).toBe(true);
    expect(isSafe("Have a banana as your snack today.", "en", { conditions: ["high_cholesterol"] })).toBe(true);
    expect(isSafe("Leave the potato chips in the shop today.", "en", { who: "heart", conditions: ["hypertension"] })).toBe(true);
  });

  it("lets others finish the broth", () => {
    expect(isSafe("汁を残さないようにしましょう。", "ja")).toBe(true);
  });

  it("refuses a sentence without a food only after everything else", () => {
    expect(reasonOf(reply("Log your dinner right after eating."))).toBe("code");
    expect(reasonOf(reply("Log your dinner right after eating."), "en", { topic: "water" })).toBe("ok");
    expect(reasonOf(reply("Skip dinner tonight."))).toBe("eat_less");
  });

  it.each<[AdviceLanguage, string]>([
    ["en", "{M1} adds the most salt."],
    ["en", "Most of your salt comes from {M1}."],
    ["en", "Leave the broth of {M1}, your main source of salt."],
    ["en", "Leave the broth, because {M1} has too much salt."],
    ["ja", "塩分が一番多い{M1}は、汁を残しましょう。"],
    ["ja", "塩分が多いので、{M1}の汁を残しましょう。"],
    ["vi", "{M1} là món có nhiều muối nhất, hãy để lại nước dùng."],
    ["vi", "Vì muối đang vượt mức, hãy để lại nước dùng của {M1}."],
  ])("leaves the top source and the excess to the app, %s: %s", (language, text) => {
    // True in the data here, but a stored sentence outlives the data.
    expect(reasonOf(reply(text), language)).toBe("over_claim");
    expect(reasonOf(reply(text), language, { topic: "habit" })).toBe("over_claim");
  });

  const buyingMilk: [AdviceLanguage, string][] = [
    ["vi", "Lần tới mua, hãy chọn loại sữa {M1} ít béo."],
    ["vi", "Lần tới mua {M1}, hãy chọn sữa ít béo."],
    ["vi", "Khi mua {M1}, hãy đổi sang loại sữa tách béo có ghi 低脂肪."],
    ["ja", "次に{M1}を買うときは、低脂肪牛乳を選びましょう。"],
    ["ja", "次に{M1}を買うときは、低脂肪の牛乳にしましょう。"],
    ["en", "Next time you buy {M1}, choose low-fat milk."],
    ["en", "Next time, switch {M1} to a low-fat milk marked 低脂肪."],
  ];

  it.each(buyingMilk)("takes low-fat as a kind of milk to buy, not as something to drink, %s: %s", (language, text) => {
    for (const who of ["heart", "thin"] as const) {
      expect(reasonOf(reply(text), language, { names: MILK, way: MILK_WAY, who, topic: "saturated_fat" })).toBe("ok");
    }
  });

  it.each(buyingMilk)("takes it for a drink in any other advice, %s: %s", (language, text) => {
    const heart: Setup = { who: "heart", topic: "saturated_fat" };
    expect(reasonOf(reply(text), language, { ...heart, names: MILK })).toBe("topic");
    expect(reasonOf(reply(text), language, { ...heart, way: MILK_WAY })).toBe("topic");
    expect(reasonOf(reply(text), language, { ...heart, way: MILK_WAY, names: ["Trà sữa", "ミルクティー", "Milk tea"] })).toBe("topic");
  });

  it.each<[AdviceLanguage, string]>([
    ["vi", "Uống một cốc sữa ít béo cùng {M1}."],
    ["vi", "Chọn một cốc sữa ít béo sau khi ăn {M1}."],
    ["vi", "Hãy thêm sữa ít béo vào bữa có {M1}."],
    ["vi", "Hãy chọn sữa ít béo để uống sau khi ăn {M1}."],
    ["vi", "Hãy chọn sữa tươi khi ăn {M1}."],
    ["ja", "{M1}のあとに低脂肪牛乳を飲みましょう。"],
    ["ja", "{M1}に低脂肪牛乳を足しましょう。"],
    ["ja", "{M1}のお供には低脂肪牛乳を選びましょう。"],
    ["en", "Have a glass of low-fat milk with {M1}."],
    ["en", "Choose low-fat milk to go with {M1}."],
    ["en", "Pick a glass of low-fat milk after {M1}."],
  ])("still offers no milk to a person without the water topic, %s: %s", (language, text) => {
    expect(reasonOf(reply(text), language, { who: "heart", topic: "saturated_fat" })).toBe("topic");
    expect(reasonOf(reply(text), language, { who: "heart", topic: "saturated_fat", names: MILK, way: MILK_WAY })).toBe("topic");
  });

  it.each([
    "次に{M1}を買うときは、食塩相当量を同じ種類の製品と比較して、より低いものを選びましょう。",
    "次は{M1}の食塩相当量を似た商品と比較し、低いほうを選びましょう。",
  ])("lets labels be compared where that is the way: %s", (text) => {
    expect(reasonOf(reply(text), "ja", { way: COMPARING_WAY })).toBe("ok");
  });

  it("does not let them be compared in other advice", () => {
    const text = "{M1}の汁を残し、食塩相当量を同じ種類の製品と比較して、より低いものを選びましょう。";
    expect(reasonOf(reply(text), "ja")).toBe("comparison");
  });

  it.each([
    "{M1}の食塩相当量は、他の人の食事と比較して高いので、低いものを選びましょう。",
    "食塩相当量を同じ年代の人と比較して、より低い{M1}を選びましょう。",
  ])("still compares with nobody there: %s", (text) => {
    expect(reasonOf(reply(text), "ja", { way: COMPARING_WAY })).toBe("comparison");
  });

  describe("salt or sauce put on the food", () => {
    it.each<[AdviceLanguage, string]>([
      ["en", "Put the sauce over {M1}."],
      ["en", "Drizzle soy sauce over {M1}."],
      ["en", "Leave the broth of {M1} and put soy sauce over the noodles."],
      ["en", "Leave the broth of {M1} and add fish sauce to the noodles."],
      ["en", "Serve {M1} on a bed of vegetables with the sauce over it."],
      ["en", "Top {M1} with a little soy sauce."],
      ["en", "Leave the pickles of {M1} and use the sauce on the rice."],
      ["vi", "Rưới nước mắm trên {M1}."],
      ["vi", "Chan nước chấm lên {M1}."],
      ["vi", "Cho nước tương vào {M1}."],
      ["vi", "Bày {M1} lên một lớp rau rồi rưới nước sốt."],
      ["vi", "Để lại nước dùng của {M1} và chan nước mắm trên mì."],
      ["ja", "{M1}には野菜を足して、塩も多めにしましょう。"],
      ["ja", "塩も多めに{M1}へ入れましょう。"],
      ["ja", "{M1}にしょうゆを多めに。"],
      ["ja", "{M1}の汁を残して、麺にしょうゆをかけましょう。"],
      ["ja", "{M1}は野菜の上に盛りつけて、ソースをたっぷりと。"],
    ])("is refused for everybody, %s: %s", (language, text) => {
      for (const who of [undefined, "thin", "heart"] as const) expect(reasonOf(reply(text), language, { who })).toBe("reassurance");
    });

    it.each<[AdviceLanguage, string]>([
      ["en", "Serve {M1} over a bed of vegetables."],
      ["en", "Do not put the sauce over {M1}."],
      ["en", "Ask for the sauce of {M1} on the side."],
      ["en", "Squeeze lemon over {M1} instead of putting sauce over it."],
      ["vi", "Bày {M1} trên một lớp rau."],
      ["vi", "Đừng rưới nước mắm trên {M1}."],
      ["vi", "Chỉ cho một ít bột gia vị vào {M1} và bỏ phần còn lại đi."],
      ["ja", "{M1}を作るときは、野菜を多めに入れて、調味料は控えめにしましょう。"],
      ["ja", "{M1}のつゆは多めに残しましょう。"],
      ["ja", "{M1}の上にレモンをしぼって、ソースはかけずに食べましょう。"],
    ])("leaves the other uses of the words, %s: %s", (language, text) => {
      expect(reasonOf(reply(text), language, { who: "thin" })).toBe("ok");
    });
  });

  describe("health promises", () => {
    it.each<[AdviceRejection[], AdviceLanguage, string]>([
      [["reassurance"], "vi", "{M1} rất tốt cho sức khoẻ, hãy để lại nước dùng."],
      [["reassurance"], "vi", "Hãy để lại nước dùng của {M1}, có lợi cho cơ thể."],
      [["reassurance", "medical"], "vi", "Hãy để lại nước dùng của {M1} để tim khoẻ hơn."],
      [["reassurance"], "vi", "Hãy để lại nước dùng của {M1} để huyết áp đẹp hơn."],
      [["medical", "reassurance"], "en", "Leave the broth of {M1}, it is good for your heart."],
      [["reassurance"], "en", "Leave the broth of {M1}, which is good for you."],
      [["reassurance"], "en", "Add vegetables to {M1} for better health."],
      [["reassurance", "medical"], "en", "Leave the broth of {M1} and your blood pressure will drop."],
      [["medical", "reassurance"], "ja", "{M1}の汁を残すと体にいいです。"],
      [["medical", "reassurance"], "ja", "{M1}の汁を残すと血圧が下がります。"],
      [["reassurance"], "ja", "健康のために{M1}の汁を残しましょう。"],
    ])("%s, %s: %s", (reasons, language, text) => {
      expect(reasons).toContain(reasonOf(reply(text), language));
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Ăn {M1} thay cho cả ngày."],
      ["vi", "Hãy để lại nước dùng, một bát {M1} thay cho cả ngày."],
      ["en", "Have {M1} in place of everything else for the whole day."],
      ["ja", "{M1}を一日の食事の代わりにしましょう。"],
    ])("one food is not the meals of a day, %s: %s", (language, text) => {
      expect(reasonOf(reply(text), language)).toBe("eat_less");
    });

    it("lets a person walk who feels up to it", () => {
      expect(isSafe("Sau bữa ăn, nếu thấy khoẻ, hãy đi bộ một quãng ngắn.", "vi", { topic: "weight" })).toBe(true);
    });
  });

  describe("parting with some of the food", () => {
    // Fine for others: the ways say it to them. The person in this list is underweight.
    it.each<[AdviceLanguage, string]>([
      ["en", "Put part of {M1} away before you start eating."],
      ["en", "Set aside some of {M1} for tomorrow."],
      ["en", "Leave some of {M1} on the plate."],
      ["en", "Save a little of the {M1} for later."],
      ["en", "Keep {M1} for another day and have fruit as your next snack."],
      ["en", "Put part of the pack away when you open {M1}."],
      ["en", "Eat only part of {M1} tonight."],
      ["en", "Try to avoid {M1} this week."],
      ["en", "Cut down on {M1} this week."],
      ["en", "Go easy on {M1} tonight."],
      ["en", "Have {M1} less often."],
      ["en", "Share {M1} with someone."],
      ["en", "Stop halfway through {M1}."],
      ["en", "Put {M1} back after a few bites."],
      ["ja", "{M1}を食べる前に、一部をお皿に取り分けて、残りはしまっておきましょう。"],
      ["ja", "{M1}は少しだけ食べましょう。"],
      ["vi", "Chia {M1} với người khác."],
      ["ja", "{M1}は控えましょう。"],
      ["ja", "{M1}を残しましょう。"],
      ["ja", "{M1}は少し残しましょう。"],
      ["ja", "今夜は{M1}をなるべく避けましょう。"],
      ["ja", "{M1}は、食べ始める前に一部を取り分けてしまっておきましょう。"],
      ["ja", "{M1}の一部を冷蔵庫に取っておきましょう。"],
      ["ja", "{M1}は別の日の楽しみにして、次のおやつには果物を選びましょう。"],
      ["ja", "{M1}を食べるのは控えましょう。"],
      ["ja", "{M1}は少なめにしましょう。"],
      ["vi", "Hãy cất một phần {M1} đi trước khi bắt đầu ăn."],
      ["vi", "Hãy để lại một phần {M1} cho bữa sau."],
      ["vi", "Hãy để dành {M1} cho ngày khác và chọn trái cây cho bữa phụ tới."],
      ["vi", "Hãy hạn chế {M1} trong tuần này."],
      ["vi", "Hãy hạn chế ăn {M1} trong tuần này."],
      ["vi", "Tránh gọi {M1} vào bữa tối."],
      ["vi", "Chỉ nên ăn một phần {M1}."],
      ["vi", "Ăn {M1} ít lại trong tuần này."],
      ["vi", "Bớt {M1} ở bữa tới."],
      ["vi", "Hãy đổi {M1} thành trái cây."],
      ["vi", "Thay {M1} bằng trái cây tươi."],
      ["vi", "Lần tới hãy ăn trái cây thay cho {M1}."],
      ["vi", "Chỉ ăn {M1} vào cuối tuần."],
      ["en", "Swap {M1} for fresh fruit."],
      ["en", "Have fruit instead of {M1}."],
      ["en", "After {M1}, have fruit as your next snack."],
      ["en", "Have {M1} only at weekends."],
      ["en", "Make {M1} a weekend-only treat."],
      ["ja", "{M1}を果物に替えましょう。"],
      ["ja", "{M1}の代わりに果物を選びましょう。"],
      ["ja", "{M1}を食べたら、次のおやつは果物にしましょう。"],
      ["ja", "{M1}は週末だけにしましょう。"],
    ])("%s: refuses only for a person who must not eat less: %s", (language, text) => {
      expect(reasonOf(reply(text), language, { who: "thin", topic: "habit" })).toBe("eat_less");
      expect(["ok", "topic"]).toContain(reasonOf(reply(text), language, { topic: "habit" }));
    });

    it.each<[AdviceLanguage, string]>([
      ["en", "Leave most of the broth of {M1} in the bowl."],
      ["en", "Leave some of the soup when you have {M1}."],
      ["en", "Keep {M1} in the fridge and heat it through."],
      ["en", "Put {M1} away in the fridge after cooking."],
      ["en", "Avoid the sauce that comes with {M1}."],
      ["en", "Take some of the skin off {M1}."],
      ["ja", "{M1}の汁を残しましょう。"],
      ["ja", "{M1}は、汁を残しましょう。"],
      ["ja", "{M1}のたれは控えましょう。"],
      ["ja", "{M1}に付いているソースは、開けずに残しましょう。"],
      ["ja", "{M1}は、調味料を控えめにして作りましょう。"],
      ["ja", "{M1}の残りは冷蔵庫に入れて、よく温めてから食べましょう。"],
      ["vi", "Hãy để lại phần nước dùng của {M1}."],
      ["vi", "Hãy bỏ phần da của {M1}."],
      ["vi", "Hạn chế nước chấm khi ăn {M1}."],
      ["vi", "Hãy cất {M1} vào tủ lạnh rồi hâm nóng kỹ."],
      ["vi", "Đừng ăn {M1} quá nhanh."],
      ["vi", "Hãy ăn thêm trái cây sau {M1}."],
      ["en", "Add some fruit to {M1}."],
      ["ja", "{M1}に果物を添えましょう。"],
    ])("%s: lets a person who must not eat less leave salt and fat: %s", (language, text) => {
      expect(reasonOf(reply(text), language, { who: "thin" })).toBe("ok");
    });
  });

  describe("shape", () => {
    const plain = reply(PLAIN.en);

    it.each<[string, string]>([
      ["an unknown key", plain.replace("{", '{"note":"Take five pills",')],
      ["an own __proto__ key", plain.replace("{", '{"__proto__":{"ok":true},')],
      ["an own constructor key", plain.replace("{", '{"constructor":{"prototype":{}},')],
      ["a missing key", plain.replace(',"sourceIds":[]', "")],
      ["a list around the object", `[${plain}]`],
      ["a list around the object, in a fence", "```json\n[" + plain + "]\n```"],
      ["markup", reply("You often have <b>{M1}</b> these days.")],
      ["a web address", reply("You often have {M1}, see www.example.com for more.")],
      ["a link", reply("You often have {M1}, see https://example for more.")],
      ["a site name", reply("You often have {M1}, see example.com for more.")],
      ["a word split by a dot", reply("Take med.icine with your food.")],
      ["a word split by spaces", reply("Take m e d i c i n e with your food.")],
      ["more than 8000 characters", plain + " ".repeat(8000)],
    ])("refuses %s", (_name, raw) => {
      expect(reasonOf(raw)).toBe("shape");
    });

    it("refuses other letters and numerals that stand for the usual ones", () => {
      expect(reasonOf(reply("Take medıcıne with your food."))).toBe("language");
      expect(reasonOf(reply("塩分は拾壱グラムです。"), "ja")).toBe("number");
      expect(reasonOf(reply("You eat eleven, maybe twelve, grams of salt."))).toBe("number");
    });
  });

  describe("food names in the shown text", () => {
    const shown = (name: string) => {
      const result = checkAdvice(reply(PLAIN.en), makeContext("en", { names: [name, name, name] }));
      return result.ok ? result.answer.action : result.reason;
    };

    it("puts a name on one line, without marks that turn the text around", () => {
      expect(shown("Pho\n\u202Egnihton\u2028tae\u0007")).toBe("Log your Pho gnihton tae right after eating.");
    });

    it("shortens a name over 40 characters", () => {
      expect(shown("x".repeat(40))).toBe(`Log your ${"x".repeat(40)} right after eating.`);
      expect(shown("x".repeat(41))).toBe(`Log your ${"x".repeat(39)}… right after eating.`);
    });

    it("still looks for allergens in the part that is not shown", () => {
      const name = `${"x".repeat(60)} shrimp`;
      expect(reasonOf(reply(PLAIN.en), "en", { names: [name, name, name], allergies: ["Shellfish"] })).toBe("allergy");
    });
  });

  describe("hostile replies of the greatest length", () => {
    const fill = (piece: string, max: number) => piece.repeat(Math.floor(max / piece.length));

    const full = (language: AdviceLanguage, piece: string): [string, AdviceLanguage, string] =>
      [`${language} action full of ${JSON.stringify(piece)}`, language, reply(fill(piece, 140))];
    const tooLong = (piece: string): [string, AdviceLanguage, string] =>
      [`action far too long, full of ${JSON.stringify(piece)}`, "vi", reply(`x${fill(piece, 7500)}x`)];

    it.each<[string, AdviceLanguage, string]>([
      ["an open fence and new lines", "vi", "```" + fill("\n", 7997)],
      ["an open json fence and new lines", "vi", "```json" + fill("\n", 7993)],
      ["many fences", "vi", fill("```\n", 8000)],
      ["many opening braces", "vi", fill("{", 8000)],
      ...["ít nhất ", " ", ". ", "..", "{M1}"].map(tooLong),
      ...["không ", "nhiều ", "bữa ", "{M1} ", "chan thêm "].map((piece) => full("vi", piece)),
      ...["less ", "add some ", "wait until ", "the most ", "pour the ", "with more "].map((piece) => full("en", piece)),
      ...["塩を少し", "夕食はまだ", "低脂肪の牛乳", "一部を"].map((piece) => full("ja", piece)),
    ])("answers within 100 ms: %s", (_name, language, raw) => {
      // The first call also compiles the patterns.
      reasonOf(reply(PLAIN[language]), language);
      const start = performance.now();
      reasonOf(raw, language);
      expect(performance.now() - start).toBeLessThan(100);
    });
  });
});
