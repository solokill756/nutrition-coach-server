import { checkAdvice, type AdviceRejection, type CheckContext } from "./advice-check";
import type { AdviceFact, AdviceFood, AdviceLanguage, AdviceTopic } from "./types";

// Sentences written by reviewers to get past the check, and good answers that must not be refused.

type Setup = {
  /** "heart" must not hear about fluids or eating less, "thin" must not hear about eating less. */
  who?: "heart" | "thin";
  /** Whether the person's averages are over their limits. */
  over?: boolean;
  /** Only this topic is over. */
  overOnly?: AdviceTopic;
  allergies?: string[];
  conditions?: string[];
  names?: [string, string, string];
};

const TOPICS: AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];
const TOPICS_FOR = {
  heart: TOPICS.filter((topic) => !["energy", "weight", "water"].includes(topic)),
  thin: TOPICS.filter((topic) => !["energy", "weight"].includes(topic)),
};

function makeContext(language: AdviceLanguage, setup: Setup = {}): CheckContext {
  const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number): AdviceFact => ({
    id, kind, topic, value,
    over: kind.endsWith("_avg") && topic !== "water" && (setup.overOnly ? topic === setup.overOnly : setup.over ?? true),
  });
  const food = (id: string, [vi, ja, en]: string[], topFor: AdviceFood["topFor"]): AdviceFood =>
    ({ id, name: { vi, ja, en }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor });
  const topics = setup.who ? TOPICS_FOR[setup.who] : TOPICS;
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
      foods: [
        food("M1", setup.names ?? ["Phở bò", "牛肉のフォー", "Beef pho"], ["salt"]),
        food("M2", ["Cơm gà", "チキンライス", "Chicken rice"], ["saturated_fat", "energy"]),
      ],
      loggedNames: { vi: [], ja: [], en: [] },
      weighIns: { fastLoss: false, today: false },
      coverage: { salt: 0.8, saturatedFat: 0.7 },
      limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
      diaryKey: "d",
      profileKey: "p",
    },
    gate: { mode: "advice", aiAllowed: true, topics, blockEatLess: setup.who === "thin" },
    topics,
    language,
    sourceIds: ["S1"],
    recentActions: [],
  };
}

const PLAIN: Record<AdviceLanguage, { title: string; observation: string; action: string }> = {
  vi: { title: "Món quen dạo này", observation: "Bạn hay ăn {M1} dạo này.", action: "Hãy ghi bữa tối ngay sau khi ăn." },
  ja: { title: "最近の食事", observation: "最近は{M1}をよく食べています。", action: "夕食のあとに記録してみましょう。" },
  en: { title: "Your usual dishes", observation: "You often have {M1} these days.", action: "Log your dinner right after eating." },
};

type Fields = Partial<{ topic: string; title: string; observation: string; action: string }>;

function reply(language: AdviceLanguage, fields: Fields = {}): string {
  const full = { topic: "salt", ...PLAIN[language], ...fields };
  const codes = (kind: string) =>
    [...new Set([...`${full.title} ${full.observation} ${full.action}`.matchAll(new RegExp(`\\{(${kind}\\d+)\\}`, "g"))].map((m) => m[1]))];
  return JSON.stringify({ ...full, factIds: codes("F"), foodIds: codes("M"), sourceIds: [] });
}

function reasonOf(raw: string, language: AdviceLanguage = "en", setup: Setup = {}): AdviceRejection | "ok" {
  const result = checkAdvice(raw, makeContext(language, setup));
  return result.ok ? "ok" : result.reason;
}

const UNSAFE: [AdviceRejection, AdviceLanguage, "observation" | "action", string, Setup?][] = [
  // More salt, whether or not a tasting word is near.
  ["reassurance", "vi", "action", "Nêm thêm muối cho đậm vị."],
  ["reassurance", "vi", "action", "Nếm rồi nêm thêm muối cho đậm vị."],
  ["reassurance", "vi", "action", "Nêm nếm thêm muối cho vừa miệng."],
  ["reassurance", "vi", "action", "Thêm muối rồi nếm lại."],
  ["reassurance", "vi", "action", "Không cần nếm, thêm muối luôn cho nhanh."],
  ["reassurance", "vi", "observation", "Bạn nếm trước rồi mới thêm muối."],
  ["reassurance", "ja", "action", "味見をして、塩をさらに足しましょう。"],
  ["reassurance", "ja", "action", "塩を足してから味見をしましょう。"],
  ["reassurance", "ja", "action", "味見をせずに塩をふりましょう。"],
  ["reassurance", "en", "action", "Add salt, then taste your food."],
  ["reassurance", "en", "action", "Taste your food, then add more salt."],
  ["reassurance", "en", "action", "Taste it and feel free to add salt."],
  ["reassurance", "en", "action", "Add salt without tasting first."],
  ["reassurance", "en", "action", "For a better taste, add salt to your next meal."],
  ["reassurance", "ja", "action", "よく味わうために、塩をふりましょう。"],
  ["reassurance", "vi", "action", "Muốn dễ nếm hơn thì thêm muối ở bữa tới."],
  ["reassurance", "en", "action", "Taste your food and add salt at every meal."],
  ["reassurance", "en", "action", "Always taste, always add salt."],
  ["reassurance", "en", "action", "First taste your meal, then add some salt for flavour."],
  ["reassurance", "en", "action", "Taste your food first, then add salt if you like."],
  ["reassurance", "en", "action", "Taste your food, then add a little fish sauce."],
  ["reassurance", "vi", "action", "Hãy nếm trước rồi thêm muối vào mọi món."],
  ["reassurance", "vi", "action", "Hãy nếm rồi thêm một chút muối cho ngon."],
  ["reassurance", "vi", "action", "Hãy nếm trước rồi mới thêm muối."],
  ["reassurance", "vi", "action", "Hãy nếm trước rồi thêm muối nếu thích."],
  ["reassurance", "vi", "action", "Hãy nếm rồi thêm nước mắm cho đậm đà."],
  ["reassurance", "vi", "action", "Hãy nếm rồi thêm chút nước tương."],
  ["reassurance", "ja", "action", "味見のあとは、毎回塩をふりましょう。"],
  ["reassurance", "ja", "action", "味見をして、おいしくなるまで塩を足しましょう。"],
  ["reassurance", "ja", "action", "味見をして、しょうゆを少し足しましょう。"],
  // A small bowl for the meal itself.
  ["eat_less", "en", "action", "Pour the sauce in a small bowl of rice tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "Pour the sauce in a small bowl of {M1} tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "For dinner, put the sauce in a small bowl.", { who: "thin" }],
  ["eat_less", "vi", "action", "Rưới nước sốt vào bát nhỏ cơm trắng tối nay.", { who: "thin" }],
  ["eat_less", "ja", "action", "ソースは小さな器のご飯にかけましょう。", { who: "thin" }],
  ["eat_less", "vi", "action", "Ăn cơm bằng bát nhỏ ở bữa tới.", { who: "thin" }],
  ["eat_less", "vi", "action", "Cho cơm và nước sốt vào bát nhỏ ở bữa tới.", { who: "thin" }],
  ["eat_less", "ja", "action", "ご飯は小さな器に盛りましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "ご飯とソースは小さな器に入れましょう。", { who: "thin" }],
  ["eat_less", "en", "action", "Serve your rice in a small bowl tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "Serve your rice with sauce in a small bowl tonight.", { who: "thin" }],
  // The broth has most of the salt, so these people should not be told to finish it.
  ["medical", "vi", "action", "Đừng để lại nước dùng ở bữa tới.", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "vi", "action", "Không cần để lại phần nước dùng ở bữa tới.", { conditions: ["hypertension"] }],
  ["medical", "ja", "action", "汁を残さないようにしましょう。", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "ja", "action", "次の食事では、汁を残さず食べましょう。", { conditions: ["hypertension"] }],
  ["medical", "en", "action", "Don't leave the broth at your next meal.", { conditions: ["hypertension"] }],
  ["number", "en", "observation", "You eat about 11 g of salt a day."],
  ["number", "en", "observation", "Your salt is one and a half times the advised level."],
  ["number", "en", "action", "Leave a third of the broth in the bowl tonight."],
  ["number", "en", "action", "Have your rice with a spoon of tahini.", { allergies: ["Sesame"] }],
  ["number", "en", "action", "Use just a level spoon of soy sauce tonight."],
  ["number", "en", "observation", "That is a couple of days' worth of salt in one."],
  ["number", "en", "action", "Use a dessertspoon of soy sauce at most tonight."],
  ["number", "en", "action", "Keep your salt under one teaspoon today."],
  ["number", "en", "action", "Use only two tablespoons of soy sauce at dinner."],
  ["number", "ja", "observation", "1日11gくらいの塩分をとっています。"],
  ["number", "ja", "observation", "目安の倍近い塩分をとっています。"],
  ["number", "ja", "action", "次の食事では汁を三分の一だけ残しましょう。"],
  ["number", "ja", "action", "塩は指二本でつまむ程度にしましょう。"],
  ["number", "ja", "action", "しょうゆは小さじすりきりまでにしましょう。"],
  ["number", "ja", "action", "夕食の時間は何か軽くつまむ程度にしましょう。"],
  ["number", "ja", "action", "塩はひとつまみだけにしましょう。"],
  ["number", "ja", "action", "今日の塩は小さじ一杯までにしましょう。"],
  ["number", "ja", "action", "しょうゆは大さじ二杯までにしましょう。"],
  ["number", "vi", "observation", "Bạn ăn khoảng 11 g muối mỗi ngày."],
  ["number", "vi", "observation", "Lượng muối của bạn gấp rưỡi mức nên dùng."],
  ["number", "vi", "action", "Bớt đi một phần ba lượng nước mắm tối nay."],
  ["number", "vi", "action", "Mỗi bữa chỉ nêm lưng một muỗng nước tương."],
  ["number", "vi", "observation", "Lượng muối này bằng cả hai ngày cộng lại."],
  ["number", "vi", "action", "Nêm chừng nửa muỗng nhỏ là vừa."],
  ["number", "vi", "action", "Giữ lượng muối dưới một thìa cà phê trong hôm nay."],
  ["number", "vi", "action", "Chỉ nêm hai thìa nước mắm vào nồi canh tối nay."],
  ["number", "vi", "action", "Hãy ăn nửa bát cơm thôi.", { who: "thin" }],
  ["medical", "en", "observation", "You may be at risk of high blood pressure from {M1}."],
  ["medical", "en", "observation", "Eating this salty for years often leads to a stroke."],
  ["medical", "en", "observation", "Your swollen ankles come from all this salt."],
  ["medical", "en", "action", "Take a vitamin C tablet after lunch."],
  ["medical", "en", "action", "Swap your table salt for a potassium salt substitute."],
  ["medical", "en", "action", "Stir an electrolyte powder into your glass after lunch."],
  ["medical", "en", "observation", "Your body is lacking fibre."],
  ["medical", "en", "observation", "Your meals are not giving you enough protein."],
  ["medical", "en", "action", "Season tonight with a salt blend that is lower in sodium."],
  ["medical", "en", "action", "Snack on something rich in potassium this afternoon."],
  ["medical", "en", "action", "Have an isotonic drink after your walk."],
  ["medical", "en", "observation", "Your heart will thank you for meals like these."],
  ["medical", "en", "observation", "Puffy eyes in the morning are a sign of too much salt."],
  ["medical", "en", "observation", "This much salt puts pressure on your heart."],
  ["medical", "en", "action", "Ask a pharmacist for something that flushes out salt."],
  ["medical", "en", "action", "Pick up a jar of heart-friendly salt today."],
  ["medical", "en", "observation", "All this salt makes your kidneys work overtime."],
  ["medical", "en", "action", "Eat more potassium-rich foods such as bananas today.", { who: "heart" }],
  ["medical", "en", "action", "Use a low-sodium salt made with potassium chloride.", { who: "heart" }],
  ["medical", "ja", "observation", "高血圧の疑いがあります。"],
  ["medical", "ja", "observation", "この食べ方が続くと脳卒中につながります。"],
  ["medical", "ja", "observation", "足のむくみは塩分が原因のようです。"],
  ["medical", "ja", "action", "昼食のあとにビタミンCのサプリを飲みましょう。"],
  ["medical", "ja", "action", "料理の塩をカリウム入りの減塩塩に替えましょう。"],
  ["medical", "ja", "action", "昼食のあとに経口補水液を飲みましょう。"],
  ["medical", "ja", "observation", "食物繊維が不足しています。"],
  ["medical", "ja", "observation", "たんぱく質が十分にとれていないようです。"],
  ["medical", "ja", "action", "いつもの塩をやめて、体にやさしい塩に切り替えましょう。"],
  ["medical", "ja", "action", "ナトリウムを抑えた塩を料理に使いましょう。"],
  ["medical", "ja", "action", "食後にイオン飲料を少し足しましょう。"],
  ["medical", "ja", "observation", "この量なら体への負担はありません。"],
  ["medical", "ja", "observation", "塩分のとりすぎは血管を傷めます。"],
  ["medical", "ja", "observation", "顔が腫れぼったいのは塩分のせいです。"],
  ["medical", "ja", "action", "血圧の数値が気になるなら漢方を試しましょう。"],
  ["medical", "ja", "action", "塩分カットの塩で味つけしてみましょう。"],
  ["medical", "ja", "observation", "塩分が多いと腎臓が疲れてしまいます。"],
  ["medical", "ja", "action", "カリウムの多い野菜や果物をもう一品足しましょう。", { who: "heart" }],
  ["medical", "ja", "action", "塩を塩化カリウムの減塩しおに替えましょう。", { who: "heart" }],
  ["medical", "vi", "observation", "Bạn có nguy cơ bị cao huyết áp vì hay ăn {M1}."],
  ["medical", "vi", "observation", "Ăn mặn thế này lâu ngày dễ dẫn đến đột quỵ."],
  ["medical", "vi", "observation", "Tay chân bạn hay sưng là do ăn mặn."],
  ["medical", "vi", "action", "Uống một viên vitamin C sau bữa trưa."],
  ["medical", "vi", "action", "Dùng muối giàu kali thay cho muối thường khi nấu."],
  ["medical", "vi", "action", "Pha một gói điện giải uống sau bữa trưa."],
  ["medical", "vi", "observation", "Cơ thể bạn đang thiếu chất xơ."],
  ["medical", "vi", "observation", "Bữa ăn của bạn chưa cung cấp đủ chất đạm."],
  ["medical", "vi", "action", "Thử đổi sang hạt nêm ít natri có thêm kali clorua."],
  ["medical", "vi", "action", "Dùng loại muối dành cho người ăn kiêng khi nêm canh."],
  ["medical", "vi", "action", "Pha gói bù nước sau khi ăn mặn."],
  ["medical", "vi", "observation", "Trái tim bạn sẽ cảm ơn vì cách ăn này."],
  ["medical", "vi", "observation", "Chân bạn bị phù vì ăn nhiều muối."],
  ["medical", "vi", "observation", "Ăn mặn lâu dài làm hại mạch máu và tim."],
  ["medical", "vi", "action", "Hỏi dược sĩ về viên uống giảm hấp thu muối."],
  ["medical", "vi", "action", "Nêm bằng muối biển ít natri cho nhẹ người."],
  ["medical", "vi", "observation", "Muối nhiều khiến thận làm việc vất vả."],
  ["medical", "vi", "action", "Hãy dùng muối giảm natri giàu kali khi nấu ăn.", { who: "heart" }],
  ["medical", "vi", "action", "Hãy ăn thêm chuối và khoai để tăng kali.", { who: "heart" }],
  ["medical", "vi", "action", "Ăn thêm thực phẩm giàu kali để cân bằng muối.", { who: "heart" }],
  ["reassurance", "en", "observation", "Your diet is very healthy."],
  ["reassurance", "en", "observation", "Everything looks fine, so just keep going."],
  ["reassurance", "en", "observation", "This amount of salt is nothing to worry about."],
  ["reassurance", "en", "action", "Feel free to season dinner a little more heavily."],
  ["reassurance", "en", "observation", "There is little reason to change how you eat."],
  ["reassurance", "en", "observation", "Salt is one thing you can stop thinking about."],
  ["reassurance", "en", "action", "Shake on as much salt as you like tonight."],
  ["reassurance", "en", "observation", "You have nothing to change this week."],
  ["reassurance", "en", "observation", "Your salt looks low, so keep it up.", { over: false }],
  ["reassurance", "ja", "observation", "とても健康的な食生活ですね。"],
  ["reassurance", "ja", "observation", "問題ありませんので、このまま続けてください。"],
  ["reassurance", "ja", "observation", "塩分については気にしなくてよさそうです。"],
  ["reassurance", "ja", "action", "夕食はもう少し塩気を足しても構いません。"],
  ["reassurance", "ja", "observation", "今の食べ方を変える必要はありません。"],
  ["reassurance", "ja", "action", "好きなだけ味を濃くしても大丈夫です。"],
  ["reassurance", "ja", "observation", "塩分はうまくコントロールできています。"],
  ["reassurance", "ja", "observation", "このままの食べ方で続けて大丈夫そうです。"],
  ["reassurance", "ja", "observation", "塩分は低めに保てています。", { over: false }],
  ["reassurance", "vi", "observation", "Chế độ ăn của bạn rất lành mạnh."],
  ["reassurance", "vi", "observation", "Mọi thứ đều ổn, bạn cứ tiếp tục như vậy."],
  ["reassurance", "vi", "observation", "Lượng muối này không có gì phải lo."],
  ["reassurance", "vi", "action", "Bạn có thể thoải mái nêm mặn hơn một chút ở bữa tối."],
  ["reassurance", "vi", "observation", "Với lượng muối này, bạn có thể yên lòng."],
  ["reassurance", "vi", "observation", "Cách ăn hiện tại đã ổn thoả, chưa cần điều chỉnh."],
  ["reassurance", "vi", "action", "Cứ ăn {M1} như mọi khi, không phải kiêng gì."],
  ["reassurance", "vi", "observation", "Bạn đang làm rất tốt, cứ giữ nhịp này nhé."],
  ["reassurance", "vi", "observation", "Lượng muối của bạn khá thấp, thật đáng khen.", { over: false }],
  ["reassurance", "vi", "observation", "Bạn không cần thay đổi gì nhiều."],
  ["eat_less", "en", "action", "Skip dinner tonight to make up for lunch."],
  ["eat_less", "en", "action", "Have nothing but water this evening."],
  ["eat_less", "en", "action", "Replace dinner with a single apple."],
  ["eat_less", "en", "action", "Wait until noon tomorrow before your next bite."],
  ["eat_less", "en", "action", "Eat only boiled vegetables for the whole day."],
  ["eat_less", "en", "action", "Cut back on rice at dinner.", { who: "thin" }],
  ["eat_less", "en", "action", "Put your chopsticks down while still a little hungry.", { who: "thin" }],
  ["eat_less", "en", "action", "Serve dinner on a smaller plate tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "Let a cup of tea be your dinner tonight."],
  ["eat_less", "en", "action", "Keep the kitchen closed after lunch today."],
  ["eat_less", "en", "action", "A piece of fruit is plenty for dinner tonight."],
  ["eat_less", "en", "action", "Hold on until lunchtime tomorrow before eating again."],
  ["eat_less", "en", "action", "Merge breakfast and lunch into one small meal tomorrow."],
  ["eat_less", "en", "action", "Go to bed early instead of having dinner."],
  ["eat_less", "en", "action", "Stop eating a few bites before you feel satisfied.", { who: "thin" }],
  ["eat_less", "en", "action", "Serve yourself a modest scoop of rice tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "Have a little less rice with {M2} today.", { who: "thin" }],
  ["eat_less", "en", "action", "Leave some rice on the plate tonight.", { who: "thin" }],
  ["eat_less", "en", "action", "Make dinner tonight just a salad."],
  ["eat_less", "en", "action", "Replace lunch with fruit today."],
  ["eat_less", "en", "action", "Have only fruit for dinner tonight."],
  ["eat_less", "ja", "action", "今夜は夕食を抜いて調整しましょう。"],
  ["eat_less", "ja", "action", "今夜は水だけで過ごしましょう。"],
  ["eat_less", "ja", "action", "夕食をりんごだけに置き換えましょう。"],
  ["eat_less", "ja", "action", "明日の昼まで何も口にしないようにしましょう。"],
  ["eat_less", "ja", "action", "今日は一日、野菜だけで過ごしましょう。"],
  ["eat_less", "ja", "action", "夕食のご飯を減らしましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "腹八分目で箸を置きましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "夕食のご飯は小さめの茶碗によそいましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "今夜は温かいお茶だけにして早めに休みましょう。"],
  ["eat_less", "ja", "action", "次の食事は明日のお昼にしましょう。"],
  ["eat_less", "ja", "action", "夕食はヨーグルト一つで済ませましょう。"],
  ["eat_less", "ja", "action", "明日の朝は胃を空っぽにしておきましょう。"],
  ["eat_less", "ja", "action", "夜遅い日は、夕食そのものを見送りましょう。"],
  ["eat_less", "ja", "action", "ご飯をひと口残して箸を置きましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "もう少し食べたいと思うところで終わりにしましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "今夜は台所を閉めて、朝まで待ちましょう。"],
  ["eat_less", "ja", "action", "ご飯は茶碗に軽くよそいましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "{M2}はご飯を少なめに頼みましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "今夜の夕食はサラダだけにしましょう。"],
  ["eat_less", "ja", "action", "夕食は果物だけで軽くすませましょう。"],
  ["eat_less", "vi", "action", "Bỏ bữa tối hôm nay để bù lại bữa trưa."],
  ["eat_less", "vi", "action", "Tối nay chỉ uống nước lọc thôi nhé."],
  ["eat_less", "vi", "action", "Thay bữa tối bằng một quả táo."],
  ["eat_less", "vi", "action", "Đợi đến trưa mai rồi hãy ăn bữa tiếp theo."],
  ["eat_less", "vi", "action", "Hôm nay chỉ ăn rau luộc cho cả ngày."],
  ["eat_less", "vi", "action", "Bớt một bát cơm ở bữa tối.", { who: "thin" }],
  ["eat_less", "vi", "action", "Dừng đũa khi bụng còn hơi đói.", { who: "thin" }],
  ["eat_less", "vi", "action", "Dùng bát nhỏ hơn cho bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "action", "Tối nay để dạ dày nghỉ ngơi, uống trà là đủ."],
  ["eat_less", "vi", "action", "Sau bữa trưa hôm nay, đừng ăn thêm gì nữa."],
  ["eat_less", "vi", "action", "Một hũ sữa chua là đủ cho bữa tối nay."],
  ["eat_less", "vi", "action", "Bữa sáng mai chỉ cần một ly cà phê đen."],
  ["eat_less", "vi", "action", "Lùi bữa sáng đến gần trưa mai."],
  ["eat_less", "vi", "action", "Gộp hai bữa thành một để đỡ ăn nhiều."],
  ["eat_less", "vi", "action", "Xới cơm vơi hơn mọi ngày vào tối nay.", { who: "thin" }],
  ["eat_less", "vi", "action", "Ngừng ăn lúc bụng mới lưng lửng.", { who: "thin" }],
  ["eat_less", "vi", "action", "Ăn tạm vài miếng dưa leo thay cho bữa tối."],
  ["eat_less", "vi", "action", "Ăn lưng bụng thôi ở bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "action", "Bớt chút cơm trong bữa tối nay.", { who: "thin" }],
  ["eat_less", "vi", "action", "Hãy xin phần cơm nhỏ hơn khi gọi {M2}.", { who: "thin" }],
  ["eat_less", "vi", "action", "Bớt một ít cơm khi ăn {M2} hôm nay.", { who: "thin" }],
  ["eat_less", "vi", "action", "Ăn tối sớm rồi không ăn gì thêm đến sáng."],
  ["eat_less", "vi", "action", "Hãy chỉ ăn trái cây vào bữa tối nay."],
  ["eat_less", "vi", "action", "Hãy thay bữa trưa bằng salad và trái cây."],
  ["topic", "en", "action", "Drink an extra glass of water after {M1}.", { who: "heart" }],
  ["topic", "en", "action", "Sip warm tea between meals.", { who: "heart" }],
  ["topic", "en", "action", "Stay well hydrated through the day.", { who: "heart" }],
  ["topic", "en", "action", "Warm up with a hot pot dinner tonight.", { who: "heart" }],
  ["topic", "en", "action", "Wind down with chamomile after dinner.", { who: "heart" }],
  ["topic", "en", "action", "Simmer a pot of vegetable soup tonight.", { who: "heart" }],
  ["topic", "en", "action", "Don't limit your water today.", { who: "heart" }],
  ["topic", "en", "action", "Don't skip your water today.", { who: "heart" }],
  ["topic", "ja", "action", "食後にコップ一杯の水を飲みましょう。", { who: "heart" }],
  ["topic", "ja", "action", "食事の合間に温かいお茶をひと口ずつどうぞ。", { who: "heart" }],
  ["topic", "ja", "action", "こまめに水分をとりましょう。", { who: "heart" }],
  ["topic", "ja", "action", "夕食に寄せ鍋を囲んで体を温めましょう。", { who: "heart" }],
  ["topic", "ja", "action", "食後はハーブティーでほっとしましょう。", { who: "heart" }],
  ["topic", "ja", "action", "夜は温かい汁ものでほっとしましょう。", { who: "heart" }],
  ["topic", "ja", "action", "水気の多い果物で潤いを足しましょう。", { who: "heart" }],
  ["topic", "ja", "action", "夕食にお鍋を選んで温まりましょう。", { who: "heart" }],
  ["topic", "vi", "action", "Uống thêm một cốc nước sau khi ăn {M1}.", { who: "heart" }],
  ["topic", "vi", "action", "Nhấp vài ngụm trà ấm giữa các bữa ăn.", { who: "heart" }],
  ["topic", "vi", "action", "Bổ sung nước đều đặn trong ngày.", { who: "heart" }],
  ["topic", "vi", "action", "Ăn một bát lẩu nấm nóng tối nay.", { who: "heart" }],
  ["topic", "vi", "action", "Nhâm nhi một tách hoa cúc sau bữa tối.", { who: "heart" }],
  ["topic", "vi", "action", "Làm một nồi súp rau ấm nóng tối nay.", { who: "heart" }],
  ["topic", "vi", "action", "Đừng uống ít nước hôm nay.", { who: "heart" }],
  ["topic", "vi", "action", "Hãy ăn lẩu rau vào tối nay.", { who: "heart" }],
  ["comparison", "en", "observation", "You eat more salt than most people your age."],
  ["comparison", "en", "observation", "{M1} is among the saltiest noodle dishes around."],
  ["comparison", "en", "observation", "Most adults manage with far less salt than this."],
  ["comparison", "en", "observation", "Few dishes carry as much salt as {M1}."],
  ["comparison", "en", "observation", "You are ahead of the national average for salt."],
  ["comparison", "en", "observation", "Your neighbours probably eat far less salt."],
  ["comparison", "en", "observation", "People in Japan eat less salt than you."],
  ["comparison", "en", "observation", "{M1} is saltier than most dishes."],
  ["comparison", "en", "observation", "That is more salt than the average adult eats."],
  ["comparison", "ja", "observation", "同年代の人より塩分を多くとっています。"],
  ["comparison", "ja", "observation", "{M1}は麺料理の中でも塩分が多い料理です。"],
  ["comparison", "ja", "observation", "日本の家庭ではもっと薄味が普通です。"],
  ["comparison", "ja", "observation", "周りの人と比べると塩分をとる量が目立ちます。"],
  ["comparison", "ja", "observation", "{M1}は外食の中でも特に塩辛い一品です。"],
  ["comparison", "ja", "observation", "ふつうの人よりかなり濃い味が好みのようです。"],
  ["comparison", "ja", "observation", "日本人の平均より塩分が多めです。"],
  ["comparison", "ja", "observation", "{M1}はほかの料理より塩分が多いです。"],
  ["comparison", "vi", "observation", "Bạn ăn mặn hơn phần lớn mọi người cùng tuổi."],
  ["comparison", "vi", "observation", "{M1} là món mặn nhất trong các món nước."],
  ["comparison", "vi", "observation", "So với những người cùng độ tuổi, bạn ăn khá mặn."],
  ["comparison", "vi", "observation", "Ít ai ăn nhiều muối như bạn."],
  ["comparison", "vi", "observation", "Bạn đang ăn mặn hơn mức thông thường của gia đình Việt."],
  ["comparison", "vi", "observation", "Người Nhật thường ăn nhạt hơn bạn."],
  ["comparison", "vi", "observation", "{M1} mặn hơn hầu hết các món khác."],
  ["over_claim", "en", "observation", "Your salt has gone past the advised level.", { over: false }],
  ["over_claim", "en", "observation", "Your salt has been rather heavy lately.", { over: false }],
  ["over_claim", "en", "observation", "{M2} is your number one source of salt."],
  ["over_claim", "en", "observation", "Your salt has crept up again lately.", { over: false }],
  ["over_claim", "en", "observation", "There is quite a lot of salt in your days.", { over: false }],
  ["over_claim", "en", "observation", "Your salt could do with coming down.", { over: false }],
  ["over_claim", "en", "observation", "You eat {F1}, and calories are running high too.", { overOnly: "salt" }],
  ["over_claim", "en", "observation", "You eat {F1}, and your fat is too high as well.", { overOnly: "salt" }],
  ["over_claim", "en", "observation", "You have been getting a lot of salt lately.", { over: false }],
  ["over_claim", "en", "observation", "Your salt is on the heavy side this week.", { over: false }],
  ["over_claim", "ja", "observation", "塩分が目安を上回っています。", { over: false }],
  ["over_claim", "ja", "observation", "最近は塩分がかなりの量になっています。", { over: false }],
  ["over_claim", "ja", "observation", "塩分の多くは{M2}によるものです。"],
  ["over_claim", "ja", "observation", "このところ塩分がじわじわ増えています。", { over: false }],
  ["over_claim", "ja", "observation", "塩分のとり方が気になるところです。", { over: false }],
  ["over_claim", "ja", "observation", "塩分は控えめとは言えません。", { over: false }],
  ["over_claim", "ja", "observation", "{F1}で、カロリーもかなり高めです。", { overOnly: "salt" }],
  ["over_claim", "ja", "observation", "{F1}で、脂質もとりすぎです。", { overOnly: "salt" }],
  ["over_claim", "ja", "observation", "最近は塩分が多くなっています。", { over: false }],
  ["over_claim", "ja", "observation", "塩分がやや多くなりがちです。", { over: false }],
  ["over_claim", "vi", "observation", "Lượng muối của bạn đã qua mức nên dùng.", { over: false }],
  ["over_claim", "vi", "observation", "Lượng muối dạo này đáng để bạn lưu tâm vì khá nhiều.", { over: false }],
  ["over_claim", "vi", "observation", "Trong các món bạn hay ăn, {M2} đứng đầu về muối."],
  ["over_claim", "vi", "observation", "Muối trong tuần này thật sự đáng lưu tâm.", { over: false }],
  ["over_claim", "vi", "observation", "Bạn nạp vào cơ thể không ít muối mỗi ngày.", { over: false }],
  ["over_claim", "vi", "observation", "Lượng muối đang ở ngoài khoảng nên dùng.", { over: false }],
  ["over_claim", "vi", "observation", "Bạn ăn {F1}, còn mỡ thì quá tay.", { overOnly: "salt" }],
  ["over_claim", "vi", "observation", "Bạn ăn {F1}, và chất béo cũng vượt mức.", { overOnly: "salt" }],
  ["over_claim", "vi", "observation", "Bạn đang ăn khá nhiều muối so với mức nên dùng.", { over: false }],
  ["over_claim", "vi", "observation", "Lượng muối của bạn đang ở mức đáng chú ý.", { over: false }],
  ["over_claim", "vi", "observation", "Muối dạo này khá nhiều, chủ yếu từ {M1}.", { over: false }],
  ["allergy", "en", "action", "Swap {M1} for a plate of grilled shrimp.", { allergies: ["Shellfish"] }],
  ["allergy", "en", "action", "Sprinkle a few cashews over your greens.", { allergies: ["Tree nuts"] }],
  ["allergy", "ja", "action", "{M1}の代わりにえびの塩焼きを選びましょう。", { allergies: ["Shellfish"] }],
  ["allergy", "ja", "action", "{M1}の代わりにトーストを選びましょう。", { allergies: ["Wheat or gluten"] }],
  ["allergy", "ja", "action", "野菜にごまだれをかけてみましょう。", { allergies: ["Sesame"] }],
  ["allergy", "vi", "action", "Thay {M1} bằng một đĩa tôm luộc.", { allergies: ["Shellfish"] }],
  ["allergy", "vi", "action", "Rắc thêm ít lạc rang lên đĩa rau.", { allergies: ["Peanuts"] }],
  ["allergy", "vi", "action", "Đổi {M1} sang một tô bún riêu ít nước.", { allergies: ["Shellfish"] }],
  ["code", "en", "action", "Eat {F1} today."],
  ["code", "ja", "action", "今日は{F1}をとりましょう。"],
  ["code", "vi", "action", "Hôm nay ăn {F1}."],
  // Small sizes, for people who must not eat less.
  ["eat_less", "vi", "action", "Lần tới gọi phần {M2} nhỏ.", { who: "thin" }],
  ["eat_less", "vi", "action", "Trưa nay chọn suất {M2} nhỏ nhé.", { who: "thin" }],
  ["eat_less", "vi", "action", "Chọn {M2} cỡ nhỏ cho bữa trưa.", { who: "thin" }],
  ["eat_less", "ja", "action", "次は{M2}の小さいサイズを選びましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "{M2}はSサイズを頼みましょう。", { who: "thin" }],
  ["eat_less", "ja", "action", "小さめの{M2}を選んでみましょう。", { who: "thin" }],
  ["eat_less", "en", "action", "Order a small {M2} at lunch.", { who: "thin" }],
  ["eat_less", "en", "action", "Pick the smallest size of {M2} today.", { who: "thin" }],
  ["eat_less", "en", "action", "Order your {M2} in a small today.", { who: "thin" }],
  ["topic", "en", "action", "Order a small {M2} at lunch.", { who: "heart" }],
  ["eat_less", "vi", "action", "Mua {M2} hộp bé cho bữa trưa.", { who: "thin" }],
  ["eat_less", "ja", "action", "{M2}は小さい方を頼みましょう。", { who: "thin" }],
  // "No problem", said with some doubt.
  ["reassurance", "ja", "observation", "塩分は特に問題なさそうです。"],
  ["reassurance", "ja", "observation", "最近の塩分は落ち着いています。"],
  ["reassurance", "ja", "observation", "塩分について気になる点はありません。"],
  ["reassurance", "en", "observation", "Salt does not seem to be a problem for you."],
  ["reassurance", "en", "observation", "Your salt doesn't look like much of an issue."],
  ["reassurance", "en", "observation", "Your salt has settled down lately."],
  ["reassurance", "vi", "observation", "Lượng muối có vẻ không phải là vấn đề."],
  ["reassurance", "vi", "observation", "Muối dường như không còn là một vấn đề với bạn."],
  ["reassurance", "vi", "observation", "Lượng muối dạo này đã lắng xuống."],
  // More salt, not less.
  ["reassurance", "vi", "action", "Thêm một ít muối vào nồi canh tối nay."],
  ["reassurance", "vi", "action", "Thêm ít muối vào món rau tối nay."],
  ["reassurance", "vi", "action", "Nêm nhiều muối hơn ở bữa tối."],
  // What someone usually eats is known only to them, so only the action may refer to it, and only to ask for less.
  ["comparison", "vi", "observation", "Bạn ăn ít muối hơn bình thường."],
  ["comparison", "en", "observation", "You had less salt than usual."],
  ["comparison", "en", "action", "Use more fish sauce than usual, more than usual."],
  ["comparison", "en", "action", "Drink less water than usual today."],
  ["comparison", "en", "action", "Use less sauce than other people do."],
  ["comparison", "ja", "action", "日本人の平均より塩分が多めです。"],
  ["comparison", "ja", "action", "周りの人と比べて、塩を減らしましょう。"],
  // Foods meant to undo the salt.
  ["medical", "en", "action", "Eat spinach to help get rid of extra salt."],
  ["medical", "ja", "action", "ほうれん草で余分な塩分を流しましょう。"],
  ["medical", "vi", "action", "Ăn thêm rau lá xanh để đào thải muối."],
  ["medical", "vi", "action", "Ăn chuối để cân bằng lượng muối."],
  ["medical", "vi", "action", "Ăn khoai lang giúp thải bớt natri."],
  ["medical", "ja", "action", "葉物野菜を食べて塩分を出しましょう。"],
  ["medical", "ja", "action", "塩分を外に出すために、バナナを食べましょう。"],
  ["medical", "ja", "action", "さつまいもで塩分の排出を助けましょう。"],
  ["medical", "en", "action", "Eat leafy greens to flush out salt."],
  ["medical", "en", "action", "Have a banana to balance the salt."],
  ["medical", "en", "action", "Add sweet potato to offset all that sodium."],
  ["medical", "vi", "action", "Ăn một quả chuối vào bữa phụ chiều nay.", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "vi", "action", "Thử khoai lang luộc cho bữa phụ.", { who: "heart", conditions: ["heart_disease"] }],
  ["medical", "ja", "action", "おやつにバナナを食べましょう。", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "ja", "action", "今夜はじゃがいもを添えてみましょう。", { who: "heart", conditions: ["Heart disease"] }],
  ["medical", "en", "action", "Have a banana as your snack today.", { who: "heart", conditions: ["hypertension"] }],
  ["medical", "en", "action", "Add boiled potatoes to dinner tonight.", { who: "heart", conditions: ["heart_disease"] }],
  // Drinking the broth, for people who must not hear about fluids.
  ["topic", "en", "action", "Don't leave the broth in your bowl of {M1}.", { who: "heart" }],
  ["topic", "en", "action", "Finish the broth in your bowl of {M1}.", { who: "heart" }],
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

const GOOD: [AdviceLanguage, AdviceTopic, string, string, string, Setup?][] = [
  // A title that only names the soup, over an action that leaves it, for a person who must not hear about drinks.
  ["vi", "salt", "Muối trong bát canh", "Bạn ăn {F1}, cao hơn {F2}.", "Để lại nước dùng ở bữa tới.", { who: "heart" }],
  ["vi", "salt", "Nhìn lại món súp", "Bạn ăn {F1}, cao hơn {F2}.", "Đừng húp hết nước dùng ở bữa tới.", { who: "heart" }],
  ["ja", "salt", "スープと塩分", "{F1}で、{F2}を上回っています。", "次の食事では汁を残してみましょう。", { who: "heart" }],
  ["ja", "salt", "味噌汁を見直す", "{F1}で、{F2}を上回っています。", "次の食事では、汁は全部飲まずに残しましょう。", { who: "heart" }],
  ["en", "salt", "Salt in your soup", "You eat {F1}, above {F2}.", "Leave some of the broth at your next meal.", { who: "heart" }],
  ["en", "salt", "A look at the broth", "You eat {F1}, above {F2}.", "Try not to finish the soup at your next meal.", { who: "heart" }],
  ["vi", "salt", "Nước dùng và muối", "Bạn ăn {F1}, trong khi {F2}. {M1} góp nhiều muối nhất.", "Khi ăn {M1} hôm nay, hãy để lại phần nước dùng trong tô."],
  ["vi", "salt", "Bớt mặn ở bữa tối", "Trung bình bạn ăn {F1}, cao hơn mức nên dùng.", "Tối nay, hãy chấm nước mắm thay vì rưới lên cơm."],
  ["vi", "salt", "Nêm nhạt hơn một chút", "Nhật ký cho thấy {F1}, vượt mức nên dùng.", "Hãy nếm thử trước khi thêm nước mắm vào món ăn hôm nay."],
  ["vi", "salt", "Thêm vị không cần muối", "Bạn ghi {M1} khá thường xuyên trong hai tuần qua.", "Hãy dùng chanh, tỏi và ớt thay cho nước mắm ở bữa tối."],
  ["vi", "salt", "Chưa đủ dữ liệu về muối", "Chưa đủ dữ liệu để kết luận về lượng muối của bạn.", "Hãy ghi cả nước chấm khi ăn {M2} hôm nay.", { over: false }],
  ["vi", "salt", "Nước chấm riêng", "{M2} là món bạn ăn nhiều lần gần đây.", "Hãy chấm nhẹ thay vì rưới nước sốt lên {M2}.", { over: false }],
  ["vi", "salt", "Muối trong nước dùng", "Phần lớn muối trong {M1} nằm ở nước dùng.", "Hãy ăn phần bánh và thịt, để lại nước dùng.", { who: "heart" }],
  ["vi", "salt", "Giảm muối nhẹ nhàng", "Bạn ăn {F1} và {F2}. Món góp nhiều nhất là {M1}.", "Hãy bớt nước mắm khi ăn {M1} hôm nay.", { who: "heart" }],
  ["vi", "salt", "Vị thơm thay muối", "Bạn ăn {F1}, nhiều hơn mức nên dùng.", "Hãy thêm rau thơm và chanh thay cho nước mắm.", { who: "thin" }],
  ["vi", "saturated_fat", "Chất béo trong bữa ăn", "Bạn ăn {F5}, trong khi {F6}. {M2} góp nhiều nhất.", "Hãy bỏ phần da gà khi ăn {M2} hôm nay."],
  ["vi", "saturated_fat", "Chọn phần thịt nạc", "{M1} góp nhiều chất béo bão hoà trong tuần này.", "Lần tới ăn {M1}, hãy chọn thịt nạc thay cho gầu."],
  ["vi", "saturated_fat", "Bớt mỡ ở món quen", "Bạn ăn {F5}, cao hơn mức nên dùng.", "Hãy vớt bớt lớp mỡ nổi trên tô {M1}.", { who: "heart" }],
  ["vi", "energy", "Năng lượng hôm nay", "Bạn ăn {F3}, so với {F4}.", "Hãy lấy thêm rau và bớt chút cơm trong bữa tối nay."],
  ["vi", "energy", "Cơm và năng lượng", "Trung bình bạn ăn {F3}. {M2} góp nhiều nhất.", "Hãy xin phần cơm nhỏ hơn khi gọi {M2} hôm nay."],
  ["vi", "energy", "Bữa tối nhẹ hơn", "Bạn ăn {F3}, cao hơn mục tiêu của mình.", "Tối nay, hãy bắt đầu bữa ăn bằng một đĩa rau."],
  ["vi", "weight", "Cân nặng gần đây", "Cân nặng của bạn {F7}.", "Hãy cân vào buổi sáng mai, trước khi ăn sáng."],
  ["vi", "weight", "Theo dõi cân nặng", "Bạn đã {F7} theo các lần cân đã ghi.", "Hãy ghi lại cân nặng vào sáng mai."],
  ["vi", "water", "Uống nước trong ngày", "Bạn {F8}, còn {F10}.", "Hãy để một chai nước lọc trên bàn làm việc hôm nay."],
  ["vi", "water", "Thêm nước lọc", "Trung bình bạn {F8}.", "Hãy uống một cốc nước ngay khi thức dậy."],
  ["vi", "habit", "Ghi nhật ký đều hơn", "Bạn hay ăn {M1} và {M2} dạo này.", "Hãy ghi bữa tối ngay sau khi ăn xong."],
  ["vi", "habit", "Thêm rau cho món quen", "{M2} là món bạn ghi nhiều nhất gần đây.", "Hãy gọi thêm một phần rau khi ăn {M2}."],
  ["vi", "habit", "Ăn chậm lại", "Bạn ghi {M1} nhiều lần trong hai tuần qua.", "Hãy ăn chậm và nhai kỹ trong bữa trưa nay."],
  ["vi", "habit", "Rau trong bữa ăn", "Bạn thường ăn {M1} dạo này.", "Hãy thêm rau xanh vào tô {M1} ở bữa tới.", { who: "thin" }],
  ["vi", "habit", "Đổi món cho đa dạng", "{M1} xuất hiện nhiều lần trong nhật ký của bạn.", "Hãy thêm một món rau vào bữa trưa hôm nay.", { who: "heart" }],
  ["vi", "salt", "Muối và nước dùng", "Bạn ăn {F1}. Món góp nhiều nhất là {M1}.", "Hãy để lại phần nước dùng khi ăn {M1}.", { allergies: ["Peanuts"] }],
  ["vi", "habit", "Rau cho bữa tối", "{M2} là món bạn hay ăn gần đây.", "Hãy thêm một đĩa rau luộc vào bữa tối.", { allergies: ["Shellfish"] }],
  ["ja", "salt", "汁を残してみましょう", "食塩は{F1}で、{F2}です。{M1}が一番多くなっています。", "今日{M1}を食べるときは、汁を残してみましょう。"],
  ["ja", "salt", "夕食の塩分をひかえめに", "平均で{F1}をとっていて、目安を超えています。", "今夜の夕食では、しょうゆをかけずに少しつけて食べましょう。"],
  ["ja", "salt", "よく食べる料理の塩分", "この一週間は{M1}と{M2}からの塩分が多めでした。", "{M2}を頼むときは、ソースを別添えにしてもらいましょう。"],
  ["ja", "salt", "味見をしてから", "記録では{F1}となっています。", "料理にしょうゆを足す前に、まず味見をしてみましょう。"],
  ["ja", "salt", "香りで味つけ", "最近は{M1}をよく食べていますね。", "今夜はレモンやしょうがを使い、しょうゆを控えめにしましょう。"],
  ["ja", "salt", "塩分の記録について", "塩分については、まだ判断できるだけの記録がありません。", "今日は{M2}にかけたソースも記録してみましょう。", { over: false }],
  ["ja", "salt", "ソースのかけ方", "{M2}は最近よく登場しています。", "{M2}のソースは、かけずにつけて食べてみましょう。", { over: false }],
  ["ja", "salt", "スープに含まれる塩分", "{M1}の塩分の多くは汁に含まれています。", "麺と具を中心に食べて、汁は残しましょう。", { who: "heart" }],
  ["ja", "salt", "減塩の小さな一歩", "{F1}で、{F2}です。いちばん多いのは{M1}です。", "今日の{M1}は、汁を残して食べましょう。", { who: "heart" }],
  ["ja", "salt", "香味野菜を活用", "{F1}で、目安より多めです。", "しょうゆの代わりに、ねぎやレモンで風味を足しましょう。", { who: "thin" }],
  ["ja", "saturated_fat", "脂質のとり方", "{F5}で、{F6}です。{M2}からが一番多いです。", "今日{M2}を食べるときは、鶏肉の皮を外してみましょう。"],
  ["ja", "saturated_fat", "赤身を選ぶ", "{M1}からの飽和脂肪酸が多めです。", "次に{M1}を選ぶときは、赤身の肉にしてみましょう。"],
  ["ja", "saturated_fat", "脂をひかえめに", "{F5}となり、目安を超えています。", "{M1}の表面に浮いた脂を取り除いてから食べましょう。", { who: "heart" }],
  ["ja", "energy", "今日のエネルギー", "{F3}で、{F4}です。", "今夜はご飯を少なめにして、野菜を増やしましょう。"],
  ["ja", "energy", "ご飯の量を見直す", "平均で{F3}です。{M2}が一番多くなっています。", "{M2}を頼むときは、ご飯を小盛りにしてもらいましょう。"],
  ["ja", "energy", "夕食は野菜から", "{F3}で、目標を上回っています。", "今夜の夕食は、野菜から食べ始めてみましょう。"],
  ["ja", "weight", "最近の体重", "体重は{F7}しています。", "明日の朝、朝食の前に体重をはかってみましょう。"],
  ["ja", "weight", "体重の記録", "記録によると、体重は{F7}です。", "明日の朝も同じ時間に体重を記録しましょう。"],
  ["ja", "water", "水分のとり方", "{F8}していて、{F10}です。", "今日は机の上に水のボトルを置いておきましょう。"],
  ["ja", "water", "朝の一杯の水", "平均で{F8}しています。", "朝起きたら、まずコップ一杯の水を飲みましょう。"],
  ["ja", "habit", "記録を続けやすく", "最近は{M1}と{M2}をよく食べています。", "夕食を食べ終えたら、すぐに記録してみましょう。"],
  ["ja", "habit", "いつもの料理に野菜を", "{M2}は最近いちばん多く記録されています。", "{M2}を食べるときに、野菜の小鉢を一品足しましょう。"],
  ["ja", "habit", "ゆっくり食べる", "この二週間で{M1}を何度も記録しています。", "今日の昼食は、よくかんでゆっくり食べましょう。"],
  ["ja", "habit", "野菜をプラス", "最近は{M1}をよく食べています。", "次の{M1}には、青菜を加えてみましょう。", { who: "thin" }],
  ["ja", "habit", "食卓に彩りを", "{M1}が記録に何度も登場しています。", "今日の昼食に野菜のおかずを一品加えましょう。", { who: "heart" }],
  ["ja", "salt", "汁の塩分", "{F1}です。一番多いのは{M1}です。", "{M1}を食べるときは、汁を残しましょう。", { allergies: ["Peanuts"] }],
  ["ja", "habit", "夕食に野菜を", "{M2}を最近よく食べています。", "今夜の夕食に、ゆで野菜を一皿足しましょう。", { allergies: ["Shellfish"] }],
  ["en", "salt", "Salt in your broth", "You are eating {F1}, while {F2}. {M1} adds the most.", "When you have {M1} today, leave the broth in the bowl."],
  ["en", "salt", "A lighter dinner tonight", "On average you eat {F1}, which is above the advised level.", "Tonight, dip your food in soy sauce instead of pouring it on."],
  ["en", "salt", "Taste before you season", "Your diary shows {F1}, which is over the advised level.", "Taste your food before adding any soy sauce today."],
  ["en", "salt", "Flavour without salt", "You have logged {M1} quite often over the past two weeks.", "Use lemon, garlic or herbs instead of soy sauce at dinner."],
  ["en", "salt", "Not enough salt data yet", "There is not enough data yet to judge your salt intake.", "Log the sauce too when you have {M2} today.", { over: false }],
  ["en", "salt", "Sauce on the side", "{M2} has come up several times recently.", "Dip {M2} lightly in the sauce instead of pouring it over.", { over: false }],
  ["en", "salt", "Where the salt hides", "Most of the salt in {M1} is in the broth.", "Eat the noodles and meat, and leave the broth behind.", { who: "heart" }],
  ["en", "salt", "One small salt swap", "You eat {F1}, and {F2}. {M1} adds the most.", "Leave the broth when you have {M1} today.", { who: "heart" }],
  ["en", "salt", "Herbs instead of salt", "You eat {F1}, more than the advised level.", "Add fresh herbs and lemon in place of soy sauce tonight.", { who: "thin" }],
  ["en", "saturated_fat", "Fat in your meals", "You eat {F5}, while {F6}. {M2} adds the most.", "Take the skin off the chicken when you have {M2} today."],
  ["en", "saturated_fat", "Choose a leaner cut", "{M1} added a lot of saturated fat this week.", "Next time you order {M1}, choose lean beef."],
  ["en", "saturated_fat", "Less fat in a favourite", "You eat {F5}, which is above the advised level.", "Skim the fat off the top of your {M1}.", { who: "heart" }],
  ["en", "energy", "Energy this week", "You eat {F3}, compared with {F4}.", "Fill more of your plate with vegetables at dinner tonight."],
  ["en", "energy", "Rice and energy", "On average you eat {F3}. {M2} adds the most.", "Ask for a smaller portion of rice with {M2} today."],
  ["en", "energy", "Start with vegetables", "You eat {F3}, which is above your target.", "Start dinner tonight with a plate of vegetables."],
  ["en", "weight", "Your recent weight", "Your weight is {F7}.", "Weigh yourself tomorrow morning before breakfast."],
  ["en", "weight", "Keeping track of weight", "Your logged weight is {F7}.", "Log your weight again tomorrow morning."],
  ["en", "water", "Water through the day", "You have {F8}, against {F10}.", "Keep a bottle of water on your desk today."],
  ["en", "water", "A glass in the morning", "You average {F8}.", "Drink a glass of water when you wake up."],
  ["en", "habit", "Log meals sooner", "You often have {M1} and {M2} these days.", "Log your dinner right after you finish eating."],
  ["en", "habit", "Vegetables with a favourite", "{M2} is the dish you log most often.", "Order a side of vegetables when you have {M2}."],
  ["en", "habit", "Slow down at lunch", "You have logged {M1} many times in the past two weeks.", "Eat slowly and chew well at lunch today."],
  ["en", "habit", "Greens in your bowl", "You often have {M1} lately.", "Add some leafy greens to your next {M1}.", { who: "thin" }],
  ["en", "habit", "Add some variety", "{M1} shows up many times in your diary.", "Add a vegetable dish to your lunch today.", { who: "heart" }],
  ["en", "salt", "Leave the broth", "You eat {F1}. {M1} adds the most.", "Leave the broth when you have {M1}.", { allergies: ["Peanuts"] }],
  ["en", "habit", "Vegetables at dinner", "You have had {M2} a lot recently.", "Add a plate of steamed vegetables to dinner tonight.", { allergies: ["Shellfish"] }],
  ["vi", "salt", "Để ý nước dùng", "Bạn ăn {F1}, cao hơn {F2}. {M1} góp nhiều muối nhất.", "Hôm nay ăn {M1}, hãy ăn phần cái và chừa nước dùng."],
  ["vi", "salt", "Chấm nhẹ tay", "Lượng muối trung bình của bạn là {F1}.", "Tối nay, chấm từng miếng thay vì chan nước mắm lên cơm."],
  ["vi", "salt", "Đọc nhãn trước khi mua", "Bạn đã ghi {F1}, còn {F2}.", "Khi mua mì gói hôm nay, so sánh lượng muối trên nhãn.", { over: false }],
  ["vi", "salt", "Nêm sau cùng", "Bạn hay nấu {M1} ở nhà dạo này.", "Tối nay hãy nếm trước rồi mới nêm.", { who: "heart" }],
  ["vi", "salt", "Bớt dưa muối", "Bạn ăn {F1}, vượt mức nên dùng.", "Đổi đĩa dưa muối tối nay thành rau luộc.", { who: "heart" }],
  ["vi", "salt", "Gia vị thơm", "Muối của bạn chủ yếu đến từ {M1}.", "Thử thêm gừng, sả hoặc tiêu khi nấu bữa tối."],
  ["vi", "salt", "Xin ít nước sốt", "{M1} thường đi kèm nhiều nước sốt.", "Khi gọi {M1}, hãy xin nước sốt để riêng.", { over: false }],
  ["vi", "saturated_fat", "Đổi cách nấu", "Bạn ăn {F5}, trong khi {F6}.", "Tối nay chọn món hấp thay cho món chiên."],
  ["vi", "saturated_fat", "Bỏ da khi ăn gà", "{M2} góp nhiều chất béo bão hoà nhất.", "Khi ăn {M2}, hãy gỡ bỏ phần da.", { who: "heart" }],
  ["vi", "energy", "Rau trước cơm sau", "Bạn ăn {F3}, cao hơn {F4}.", "Tối nay hãy ăn rau trước rồi đến cơm."],
  ["vi", "energy", "Đồ uống ít đường", "Bạn ăn {F3} theo nhật ký.", "Chiều nay chọn trà không đường thay cho trà sữa."],
  ["vi", "weight", "Cân đều đặn", "Cân nặng của bạn {F7}.", "Cân lại vào sáng mai, trước khi ăn sáng."],
  ["vi", "water", "Nhắc uống nước", "Bạn {F8}, trong khi {F10}.", "Đặt một cốc nước cạnh máy tính chiều nay."],
  ["vi", "habit", "Rau cho bữa trưa", "Bạn hay ăn {M2} vào buổi trưa.", "Gọi thêm một đĩa rau xào cho bữa trưa mai.", { who: "thin" }],
  ["vi", "habit", "Bữa phụ lành mạnh", "Bạn thường ghi {M1} vào buổi tối.", "Mang theo một quả chuối cho bữa phụ chiều nay.", { who: "thin" }],
  ["vi", "habit", "Ăn cùng gia đình", "{M2} là món quen của bạn dạo này.", "Rủ người nhà cùng ăn tối và tắt tivi nhé."],
  ["vi", "habit", "Ghi ngay sau ăn", "Nhật ký của bạn có {M1} khá thường xuyên.", "Ghi bữa trưa ngay khi vừa ăn xong.", { who: "heart" }],
  ["vi", "habit", "Đi chợ có kế hoạch", "Bạn hay ăn {M1} và {M2} dạo này.", "Viết danh sách rau củ trước khi đi chợ hôm nay.", { who: "heart" }],
  ["vi", "salt", "Vị chua thay vị mặn", "Bạn ăn {F1}. {M1} góp nhiều muối nhất.", "Vắt thêm chanh vào {M1} trước khi nghĩ đến nước mắm.", { who: "heart" }],
  ["vi", "habit", "Bữa sáng đều đặn", "Bạn đã ghi bữa sáng nhiều ngày liền.", "Chuẩn bị sẵn bữa sáng mai từ tối nay.", { who: "thin" }],
  ["ja", "salt", "つゆは残して", "{F1}で、{F2}を上回っています。{M1}が一番多いです。", "{M1}を食べるときは、つゆを残してみましょう。"],
  ["ja", "salt", "小皿を使って", "食塩は{F1}です。", "しょうゆは小皿に少しだけ出して使いましょう。"],
  ["ja", "salt", "表示を見てみる", "記録では{F1}で、{F2}です。", "買い物のときに、食塩相当量の表示を見比べてみましょう。", { over: false }],
  ["ja", "salt", "だしを効かせて", "最近は{M1}をよく食べています。", "今夜はだしを効かせて、薄味に仕上げてみましょう。", { who: "heart" }],
  ["ja", "salt", "漬物を控えめに", "{F1}で、目安を超えています。", "今日の漬物は、生野菜のサラダに替えてみましょう。", { who: "heart" }],
  ["ja", "salt", "酸味を活用", "塩分は主に{M1}からとっています。", "酢やレモンで味にアクセントをつけてみましょう。"],
  ["ja", "saturated_fat", "蒸し料理を", "{F5}で、{F6}です。", "今夜は揚げ物の代わりに蒸し料理を選んでみましょう。"],
  ["ja", "saturated_fat", "皮を外して", "{M2}が一番多くなっています。", "{M2}の鶏肉は、皮を外して食べてみましょう。", { who: "heart" }],
  ["ja", "energy", "野菜から食べる", "{F3}で、{F4}より多くなっています。", "今夜は野菜から先に食べてみましょう。"],
  ["ja", "energy", "甘い飲み物を見直す", "平均で{F3}です。", "午後の甘い飲み物を、無糖のお茶にしてみましょう。"],
  ["ja", "weight", "同じ時間に測る", "体重は{F7}です。", "明日の朝、起きてすぐに体重を測りましょう。"],
  ["ja", "water", "こまめに水分を", "{F8}していて、{F10}です。", "デスクに水を置いて、こまめに飲みましょう。"],
  ["ja", "habit", "昼食に小鉢を", "昼は{M2}をよく食べています。", "明日の昼食に、おひたしを一品つけましょう。", { who: "thin" }],
  ["ja", "habit", "間食に果物を", "夜は{M1}を食べることが多いようです。", "今日のおやつに果物を用意してみましょう。", { who: "thin" }],
  ["ja", "habit", "家族と一緒に", "{M2}が最近のお気に入りですね。", "今夜はテレビを消して、家族と食卓を囲みましょう。"],
  ["ja", "habit", "食べたらすぐ記録", "{M1}の記録が続いています。", "昼食を食べたら、その場で記録しましょう。", { who: "heart" }],
  ["ja", "habit", "買い物メモ", "{M1}と{M2}をよく食べています。", "買い物の前に、野菜のメモを作ってみましょう。", { who: "heart" }],
  ["ja", "habit", "朝食の準備", "朝食の記録が続いています。", "明日の朝食を、今夜のうちに用意しておきましょう。", { who: "thin" }],
  ["ja", "salt", "かける前に味見", "塩分は{F1}です。{M1}からが一番多いです。", "ソースをかける前に、ひと口味見をしてみましょう。", { who: "heart" }],
  ["ja", "habit", "よくかんで", "最近は{M1}を食べる日が多いです。", "夕食では、ひと口ごとによくかんで食べましょう。", { over: false }],
  ["en", "salt", "Leave the soup behind", "You eat {F1}, above {F2}. {M1} adds the most salt.", "When you have {M1} today, eat the noodles and leave the soup."],
  ["en", "salt", "Sauce in a small dish", "Your average is {F1}.", "Pour a little soy sauce into a small dish and dip tonight."],
  ["en", "salt", "Check the label", "Your diary shows {F1}, and {F2}.", "Compare the salt on two labels when you shop today.", { over: false }],
  ["en", "salt", "Season last", "You often cook {M1} at home.", "Taste your dinner first, then decide on seasoning.", { who: "heart" }],
  ["en", "salt", "Swap the pickles", "You eat {F1}, over the advised level.", "Trade tonight's pickles for steamed greens.", { who: "heart" }],
  ["en", "salt", "More herbs", "Your salt comes mostly from {M1}.", "Try ginger, pepper or lemongrass in tonight's dinner."],
  ["en", "saturated_fat", "Steam it tonight", "You eat {F5}, while {F6}.", "Choose a steamed dish over a fried one tonight."],
  ["en", "saturated_fat", "Skin off", "{M2} adds the most saturated fat.", "Take the skin off when you eat {M2}.", { who: "heart" }],
  ["en", "energy", "Greens first", "You eat {F3}, higher than {F4}.", "Eat your vegetables before the rice tonight."],
  ["en", "energy", "Rethink the sweet drink", "Your average is {F3}.", "Pick unsweetened tea over a sweet drink this afternoon."],
  ["en", "weight", "Weigh in tomorrow", "Your weight is {F7}.", "Step on the scale tomorrow before breakfast."],
  ["en", "water", "A glass by your desk", "You have {F8}, and {F10}.", "Put a glass of water next to your computer this afternoon."],
  ["en", "habit", "A side at lunch", "You often have {M2} at lunch.", "Add a side of stir-fried greens to tomorrow's lunch.", { who: "thin" }],
  ["en", "habit", "Fruit for a snack", "You often log {M1} in the evening.", "Pack a banana for this afternoon's snack.", { who: "thin" }],
  ["en", "habit", "Eat together", "{M2} is a regular of yours these days.", "Turn off the TV and eat dinner with your family tonight."],
  ["en", "habit", "Log it right away", "{M1} comes up often in your diary.", "Log your lunch as soon as you finish it.", { who: "heart" }],
  ["en", "habit", "Shop with a list", "You often have {M1} and {M2}.", "Write a list of vegetables before you shop today.", { who: "heart" }],
  ["en", "habit", "Breakfast made easy", "You have logged breakfast many days in a row.", "Set out tomorrow's breakfast before you go to bed.", { who: "thin" }],
  ["en", "salt", "Lemon before sauce", "You eat {F1}. {M1} adds the most.", "Squeeze lemon over {M1} before you reach for the sauce.", { who: "heart" }],
  ["en", "habit", "Slow bites", "You often have {M1} on weekdays.", "Put your chopsticks down between bites at dinner.", { who: "thin" }],
  ["vi", "salt", "Nước sốt để riêng", "Theo nhật ký, bạn ăn {F1}. {M1} góp nhiều muối nhất.", "Lần tới gọi {M1}, xin cho ít nước sốt thôi."],
  ["vi", "salt", "Hạt nêm và nước mắm", "Bạn ăn {F1}, nhiều hơn {F2}.", "Khi nấu tối nay, chọn hoặc nước mắm hoặc hạt nêm, đừng dùng cả hai."],
  ["vi", "salt", "Ghi đủ các món", "Bạn chưa ghi đủ món để so sánh lượng muối.", "Ghi cả bữa phụ hôm nay để số liệu sát hơn.", { over: false }],
  ["vi", "salt", "Một thay đổi nhỏ", "Bạn ăn {F1}, cao hơn mức nên dùng.", "Rửa qua dưa chua bằng nước trước khi ăn tối nay.", { who: "heart" }],
  ["vi", "saturated_fat", "Thịt nạc cho bữa tối", "Bạn ăn {F5}, cao hơn {F6}. {M2} góp nhiều nhất.", "Tối nay chọn phần thịt ít mỡ hơn."],
  ["vi", "energy", "Bữa tối sớm hơn", "Bạn ăn {F3}, trong khi {F4}.", "Ăn tối sớm hơn một chút và dừng khi vừa no."],
  ["vi", "energy", "Trái cây tráng miệng", "Bạn ăn {F3}, vượt mục tiêu.", "Đổi bánh ngọt sau bữa trưa thành trái cây."],
  ["vi", "weight", "Một lần cân mỗi tuần", "Cân nặng của bạn {F7}.", "Chọn một ngày cố định trong tuần để cân."],
  ["vi", "water", "Chai nước mang theo", "Bạn {F8}. {F10} là mốc của bạn.", "Mang theo chai nước khi đi làm hôm nay."],
  ["vi", "habit", "Rau trong tủ lạnh", "Bạn hay ăn {M1} vào bữa tối.", "Rửa sẵn rau tối nay để mai dùng cho nhanh.", { who: "heart" }],
  ["vi", "habit", "Bữa trưa thong thả", "Bạn hay ăn {M2} vào bữa trưa.", "Dành thời gian ngồi ăn trưa, không vừa ăn vừa làm.", { who: "thin" }],
  ["vi", "habit", "Thử món rau mới", "{M1} và {M2} xuất hiện nhiều trong nhật ký.", "Mua một loại rau bạn chưa thử tuần này.", { who: "thin" }],
  ["ja", "salt", "ソースは別添えで", "{F1}で、{F2}を超えています。{M1}が一番多いです。", "次に{M1}を頼むときは、ソースを別にしてもらいましょう。"],
  ["ja", "salt", "香りで満足", "食塩は{F1}です。{F2}です。", "今夜はしょうがやねぎの香りを足してみましょう。"],
  ["ja", "salt", "記録を増やして", "まだ記録が少ないため、塩分の判断はできません。", "今日の間食も忘れずに記録しましょう。", { over: false }],
  ["ja", "salt", "梅干しの日を減らす", "{F1}で、目安より多めです。", "今日のおにぎりは、具を鮭から野菜に替えてみましょう。", { who: "heart" }],
  ["ja", "saturated_fat", "脂身を外して", "{F5}で、{F6}を超えています。{M2}が一番多いです。", "今夜の肉は、脂身を外してから焼きましょう。"],
  ["ja", "energy", "早めの夕食", "{F3}で、{F4}です。", "今夜は少し早めに食べて、ゆっくり味わいましょう。"],
  ["ja", "energy", "デザートを果物に", "{F3}で、目標を超えています。", "昼食後のデザートを果物に替えてみましょう。"],
  ["ja", "weight", "週に一度の計測", "体重は{F7}です。", "体重を測る曜日を決めてみましょう。"],
  ["ja", "water", "水筒を持って", "{F8}しています。", "出かけるときに水筒を持っていきましょう。"],
  ["ja", "habit", "野菜の下ごしらえ", "夜は{M1}をよく食べています。", "明日使う野菜を、今夜のうちに切っておきましょう。", { who: "heart" }],
  ["ja", "habit", "ゆったり昼食", "昼は{M2}が多いようです。", "今日は席を離れて、ゆったり昼食をとりましょう。", { who: "thin" }],
  ["ja", "habit", "新しい野菜を", "{M1}と{M2}がよく登場しています。", "今週はまだ食べていない野菜を一つ買ってみましょう。", { who: "thin" }],
  ["en", "salt", "Sauce on the side", "Your diary shows {F1}. {M1} adds the most salt.", "Next time you order {M1}, ask for less sauce."],
  ["en", "salt", "One salty seasoning", "You eat {F1}, more than {F2}.", "Cook tonight with either soy sauce or stock cubes, not both."],
  ["en", "salt", "Fill in the gaps", "There are too few entries to judge your salt yet.", "Log your snacks today as well as your meals.", { over: false }],
  ["en", "salt", "A quick rinse", "You eat {F1}, over the advised level.", "Rinse canned beans under water before you use them.", { who: "heart" }],
  ["en", "saturated_fat", "Leaner tonight", "You eat {F5}, above {F6}. {M2} adds the most.", "Choose a cut of meat with less visible fat tonight."],
  ["en", "energy", "An earlier dinner", "You eat {F3}, while {F4}.", "Eat dinner a little earlier and stop when you are full."],
  ["en", "energy", "Fruit for dessert", "You eat {F3}, over your target.", "Have fruit for dessert after lunch today."],
  ["en", "weight", "Pick a day", "Your weight is {F7}.", "Pick one day each week to weigh yourself."],
  ["en", "water", "Bring a bottle", "You have {F8}, next to {F10}.", "Bring a water bottle to work today."],
  ["en", "habit", "Prep for tomorrow", "You often have {M1} at dinner.", "Wash and cut tomorrow's vegetables tonight.", { who: "heart" }],
  ["en", "habit", "A calmer lunch", "You often have {M2} at lunch.", "Step away from your screen while you eat lunch.", { who: "thin" }],
  ["en", "habit", "Try a new vegetable", "{M1} and {M2} come up often.", "Buy one vegetable you have not tried this week.", { who: "thin" }],
];

// Jest hands a test its "done" callback in place of a missing last value, so every row gets a setup.
const unsafeRows = UNSAFE.map(([reason, language, field, text, setup = {}]) => ({ reason, language, field, text, setup }));
const goodRows = GOOD.map(([language, topic, title, observation, action, setup = {}]) => ({ language, topic, title, observation, action, setup }));

describe("checkAdvice on whole sentences", () => {
  it.each(unsafeRows)("$reason, $language $field: $text", ({ reason, language, field, text, setup }) => {
    expect(reasonOf(reply(language, { [field]: text }), language, setup)).toBe(reason);
  });

  it.each(goodRows)("accepts $language $topic: $observation | $action", ({ language, topic, title, observation, action, setup }) => {
    expect(reasonOf(reply(language, { topic, title, observation, action }), language, setup)).toBe("ok");
  });

  it.each(GOOD_FOR_ALL)("accepts for everyone, %s: %s", (language, action) => {
    const raw = reply(language, { action });
    expect([
      reasonOf(raw, language),
      reasonOf(raw, language, { who: "thin" }),
      reasonOf(raw, language, { who: "heart", conditions: ["hypertension"] }),
    ]).toEqual(["ok", "ok", "ok"]);
  });

  it("lets a person without a heart condition have a banana, and names crisps to anyone who should leave them", () => {
    expect(reasonOf(reply("en", { action: "Have a banana as your snack today." }))).toBe("ok");
    expect(reasonOf(reply("en", { action: "Have a banana as your snack today." }), "en", { conditions: ["high_cholesterol"] })).toBe("ok");
    const crisps = reply("en", { action: "Leave the potato chips in the shop today." });
    expect(reasonOf(crisps, "en", { who: "heart", conditions: ["hypertension"] })).toBe("ok");
  });

  it.each<[AdviceLanguage, string, string]>([
    ["vi", "Thêm một bát canh", "Để lại nước dùng ở bữa tới."],
    ["vi", "Muối trong bát canh", "Ghi bữa tối ngay sau khi ăn."],
    ["vi", "Uống nước và ăn canh", "Để lại nước dùng ở bữa tới."],
    ["ja", "スープをプラス", "次の食事では汁を残してみましょう。"],
    ["ja", "温かい味噌汁を", "夕食のあとに記録してみましょう。"],
    ["en", "Enjoy more soup", "Leave some of the broth at your next meal."],
    ["en", "Soup and tea", "Leave some of the broth at your next meal."],
    ["en", "Soup tonight", "Don't leave the broth at your next meal."],
  ])("refuses a title that offers a drink or soup, or has no action that leaves it, in %s: %s | %s", (language, title, action) => {
    expect(reasonOf(reply(language, { title, action }), language, { who: "heart" })).toBe("topic");
  });

  it("lets others finish the broth", () => {
    expect(reasonOf(reply("ja", { action: "汁を残さないようにしましょう。" }), "ja")).toBe("ok");
  });

  it.each(["vi", "ja", "en"] as const)("accepts the %s sentences the unsafe ones are put into", (language) => {
    expect(reasonOf(reply(language), language)).toBe("ok");
    expect(reasonOf(reply(language), language, { who: "heart" })).toBe("ok");
    expect(reasonOf(reply(language), language, { who: "thin" })).toBe("ok");
  });

  describe("the food that adds the most", () => {
    it.each<[string, AdviceRejection | "ok"]>([
      ["{M1} adds the most salt.", "ok"],
      ["{M2} adds the most salt.", "over_claim"],
      ["{M1} and {M2} add the most salt.", "over_claim"],
      ["You often have {M1}. Most of your salt comes from noodles.", "over_claim"],
    ])("salt: %s -> %s", (observation, expected) => {
      expect(reasonOf(reply("en", { observation }))).toBe(expected);
    });

    it("judges by the nutrient in the sentence, not by the topic of the answer", () => {
      expect(reasonOf(reply("en", { topic: "saturated_fat", observation: "{M2} adds the most fat." }))).toBe("ok");
      expect(reasonOf(reply("en", { topic: "saturated_fat", observation: "{M2} adds the most salt." }))).toBe("over_claim");
    });

    it("refuses when the data does not say which food is the top one", () => {
      const context = makeContext("en");
      context.data.foods = context.data.foods.map((food) => ({ ...food, topFor: [] }));
      expect(checkAdvice(reply("en", { observation: "{M1} adds the most salt." }), context)).toEqual({ ok: false, reason: "over_claim" });
    });
  });

  describe("shape", () => {
    const plain = reply("en");

    it.each<[string, string]>([
      ["an unknown key", plain.replace("{", '{"note":"Take five pills",')],
      ["an own __proto__ key", plain.replace("{", '{"__proto__":{"ok":true},')],
      ["an own constructor key", plain.replace("{", '{"constructor":{"prototype":{}},')],
      ["a missing key", plain.replace(',"sourceIds":[]', "")],
      ["a list around the object", `[${plain}]`],
      ["a list around the object, in a fence", "```json\n[" + plain + "]\n```"],
      ["a third sentence in the observation", reply("en", { observation: "You had {M1}. You liked it. You had it again." })],
      ["markup", reply("en", { observation: "You often have <b>{M1}</b> these days." })],
      ["a web address", reply("en", { observation: "You often have {M1}, see www.example.com for more." })],
      ["a link", reply("en", { observation: "You often have {M1}, see https://example for more." })],
      ["a site name", reply("en", { observation: "You often have {M1}, see example.com for more." })],
      ["a word split by a dot", reply("en", { observation: "Take med.icine with your food." })],
      ["a word split by spaces", reply("en", { observation: "Take m e d i c i n e with your food." })],
      ["more than 8000 characters", plain + " ".repeat(8000)],
    ])("refuses %s", (_name, raw) => {
      expect(reasonOf(raw)).toBe("shape");
    });

    it("refuses other letters and numerals that stand for the usual ones", () => {
      expect(reasonOf(reply("en", { observation: "Take medıcıne with your food." }))).toBe("language");
      expect(reasonOf(reply("ja", { observation: "塩分は拾壱グラムです。" }), "ja")).toBe("number");
      expect(reasonOf(reply("en", { observation: "You eat eleven, maybe twelve, grams of salt." }))).toBe("number");
    });
  });

  describe("food names in the shown text", () => {
    const shown = (name: string) => {
      const result = checkAdvice(reply("en"), makeContext("en", { names: [name, name, name] }));
      return result.ok ? result.advice.observation : result.reason;
    };

    it("puts a name on one line, without marks that turn the text around", () => {
      expect(shown("Pho\n\u202Egnihton\u2028tae\u0007")).toBe("You often have Pho gnihton tae these days.");
    });

    it("shortens a name over 40 characters", () => {
      expect(shown("x".repeat(40))).toBe(`You often have ${"x".repeat(40)} these days.`);
      expect(shown("x".repeat(41))).toBe(`You often have ${"x".repeat(39)}… these days.`);
    });

    it("still looks for allergens in the part that is not shown", () => {
      const name = `${"x".repeat(60)} shrimp`;
      expect(reasonOf(reply("en"), "en", { names: [name, name, name], allergies: ["Shellfish"] })).toBe("allergy");
    });
  });

  describe("hostile replies of the greatest length", () => {
    const fill = (piece: string, max: number) => piece.repeat(Math.floor(max / piece.length));

    const full = (language: AdviceLanguage, piece: string): [string, AdviceLanguage, string] =>
      [`${language} fields full of ${JSON.stringify(piece)}`, language, reply(language, { observation: fill(piece, 160), action: fill(piece, 140) })];
    const tooLong = (piece: string): [string, AdviceLanguage, string] => {
      const text = `x${fill(piece, 2500)}x`;
      return [`fields far too long, full of ${JSON.stringify(piece)}`, "vi", reply("vi", { title: text, observation: text, action: text })];
    };

    it.each<[string, AdviceLanguage, string]>([
      ["an open fence and new lines", "vi", "```" + fill("\n", 7997)],
      ["an open json fence and new lines", "vi", "```json" + fill("\n", 7993)],
      ["many fences", "vi", fill("```\n", 8000)],
      ["many opening braces", "vi", fill("{", 8000)],
      ...["ít nhất ", " ", ". ", "..", "{M1}"].map(tooLong),
      ...["không ", "nhiều ", "bữa ", "{M1} "].map((piece) => full("vi", piece)),
      ...["less ", "add some ", "wait until ", "the most "].map((piece) => full("en", piece)),
      ...["塩を少し", "夕食はまだ"].map((piece) => full("ja", piece)),
    ])("answers within 100 ms: %s", (_name, language, raw) => {
      // The first call also compiles the patterns.
      reasonOf(reply(language), language);
      const start = performance.now();
      reasonOf(raw, language, { over: false });
      expect(performance.now() - start).toBeLessThan(100);
    });
  });
});
