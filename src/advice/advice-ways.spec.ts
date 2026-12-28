import { checkAdvice } from "./advice-check";
import { ADVICE_TOPICS, adviceGate } from "./advice-gate";
import { fitsFood, WAYS, waysFor } from "./advice-ways";
import { mentionsAllergen } from "./allergy-words";
import type { AdviceData, AdviceFood, AdviceLanguage, AdviceProfile, AdviceTopic } from "./types";

type Names = Record<AdviceLanguage, string>;
/** One way written out for a food it is meant for, in the order of WAYS. */
type Written = Names & { food?: Names };

const names = (vi: string, ja: string, en: string): Names => ({ vi, ja, en });
const BOX = names("Cơm hộp heo chiên xù", "とんかつ弁当", "Pork cutlet boxed meal");
const BOWL = names("Cơm bò gyudon", "牛丼", "Beef rice bowl");
const ICE_CREAM = names("Kem vani", "バニラアイス", "Vanilla ice cream");

const WRITTEN: Record<AdviceTopic, Written[]> = {
  salt: [
    {
      food: names("Mì ramen", "ラーメン", "Ramen"),
      vi: "Khi ăn {M1}, hãy ăn hết mì và đồ ăn kèm rồi để lại phần lớn nước dùng trong tô.",
      ja: "{M1}を食べるときは、具まで味わって、汁はほとんど器に残しましょう。",
      en: "When you have {M1}, eat the noodles and toppings and leave most of the broth in the bowl.",
    },
    {
      food: names("Mì ly", "カップ麺", "Cup noodles"),
      vi: "Khi pha {M1}, chỉ cho một ít bột gia vị vào rồi bỏ phần còn lại của gói đi.",
      ja: "{M1}を作るときは、粉末の調味料を一部だけ入れて、残りは袋ごと捨てましょう。",
      en: "When you make {M1}, stir in only part of the seasoning powder and throw the rest of the packet away.",
    },
    {
      food: names("Mì soba lạnh", "ざるそば", "Cold soba"),
      vi: "Khi ăn {M1}, chỉ chấm nhẹ phần đầu vào nước sốt thay vì nhúng ngập.",
      ja: "{M1}は、たれにどっぷりつけず、先だけを軽くつけて食べましょう。",
      en: "Dip only the tip of {M1} in the sauce instead of soaking it.",
    },
    {
      food: BOWL,
      vi: "Khi gọi {M1}, hãy nói つゆ少なめ để quán cho ít nước sốt hơn.",
      ja: "{M1}を注文するときは、「つゆ少なめ」と頼みましょう。",
      en: "When you order {M1}, say つゆ少なめ to ask for less sauce.",
    },
    {
      food: BOX,
      vi: "Khi ăn {M1}, hãy để nguyên gói nước sốt, đừng mở ra.",
      ja: "{M1}に付いているソースの小袋は、開けずに残しましょう。",
      en: "Leave the sauce packet that comes with {M1} closed.",
    },
    {
      food: BOX,
      vi: "Khi ăn {M1}, hãy để lại phần dưa muối đi kèm.",
      ja: "{M1}に付いているお新香は、食べずに残しましょう。",
      en: "Leave the pickles that come with {M1}.",
    },
    {
      food: names("Canh rau củ", "けんちん汁", "Vegetable soup"),
      vi: "Lần tới nấu {M1}, hãy cho nhiều rau hơn và nêm nhạt tay hơn.",
      ja: "次に{M1}を作るときは、野菜を増やして調味料を控えめにしましょう。",
      en: "Next time you cook {M1}, put in more vegetables and less seasoning.",
    },
    {
      food: names("Mơ muối", "梅干し", "Pickled plums"),
      vi: "Lần tới mua {M1}, hãy chọn loại có dòng 食塩相当量 thấp hơn.",
      ja: "次に{M1}を買うときは、食塩相当量の表示が低いものを選びましょう。",
      en: "Next time you buy {M1}, take a kind with a lower 食塩相当量 line.",
    },
    {
      food: names("Cá hồi nướng muối", "焼き鮭", "Grilled salted salmon"),
      vi: "Khi ăn {M1}, hãy vắt chanh lên cho thơm thay vì chan nước sốt.",
      ja: "{M1}には何もかけず、レモンで風味をつけましょう。",
      en: "Add no sauce to {M1} at the table, and use lemon for flavour.",
    },
    {
      food: names("Giăm bông", "ハム", "Ham"),
      vi: "Lần tới mua {M1}, hãy so dòng 食塩相当量 với một sản phẩm tương tự rồi lấy loại thấp hơn.",
      ja: "次に{M1}を買うときは、似た商品と食塩相当量の表示を比べて、低いほうを選びましょう。",
      en: "Next time you buy {M1}, compare the 食塩相当量 line with a similar product and take the lower one.",
    },
  ],
  saturated_fat: [
    {
      food: names("Đùi gà nướng", "鶏もも焼き", "Roast chicken thigh"),
      vi: "Hãy bỏ phần da và mỡ trắng trước khi ăn {M1}.",
      ja: "{M1}は、皮や白い脂身を切り落としてから食べましょう。",
      en: "Cut off the skin and the white fat before you eat {M1}.",
    },
    {
      food: names("Thịt heo chiên xù", "とんかつ", "Pork cutlet"),
      vi: "Lần tới, thay cho {M1} hãy chọn món nướng hoặc luộc.",
      ja: "次は{M1}の代わりに、焼いた肉やゆでた肉の料理を選びましょう。",
      en: "Next time, take the grilled or boiled version instead of {M1}.",
    },
    {
      food: names("Thịt kho", "豚の角煮", "Braised pork"),
      vi: "Hãy để {M1} nguội nhanh trong hộp nông, cất vào tủ lạnh, rồi vớt lớp mỡ đông và hâm nóng kỹ.",
      ja: "{M1}は浅い容器で手早く冷まして冷蔵庫に入れ、固まった脂を取り除いてから、中までしっかり温めましょう。",
      en: "Cool {M1} quickly in a shallow container, keep it in the fridge, then take off the fat that has set and heat it through.",
    },
    {
      food: names("Sữa tươi", "牛乳", "Milk"),
      vi: "Lần tới mua {M1}, hãy chọn loại ít béo có ghi 低脂肪 trên bao bì.",
      ja: "次に{M1}を買うときは、「低脂肪」と書かれたものを選びましょう。",
      en: "Next time you buy {M1}, take the low-fat kind marked 低脂肪.",
    },
    {
      food: names("Cơm cà ri heo", "ポークカレー", "Pork curry rice"),
      vi: "Lần tới gọi {M1}, hãy chọn loại có rau hoặc thịt nạc.",
      ja: "次に{M1}を選ぶときは、野菜や赤身肉の入ったものにしましょう。",
      en: "Next time you order {M1}, take the version with vegetables or lean meat.",
    },
    {
      food: ICE_CREAM,
      vi: "Hãy cất một phần {M1} đi trước khi bắt đầu ăn.",
      ja: "{M1}は、食べ始める前に一部を取り分けてしまっておきましょう。",
      en: "Put part of {M1} away before you start eating.",
    },
    {
      food: ICE_CREAM,
      vi: "Hãy để dành {M1} cho ngày khác và chọn trái cây cho bữa phụ tới.",
      ja: "{M1}は別の日の楽しみにして、次のおやつには果物を選びましょう。",
      en: "Keep {M1} for another day and have fruit as your next snack.",
    },
    {
      food: names("Cơm nắm cá ngừ mayonnaise", "ツナマヨおにぎり", "Tuna mayonnaise rice ball"),
      vi: "Lần tới, thay cho {M1} hãy chọn loại có nhân khác.",
      ja: "次は{M1}の代わりに、別の具のものを選びましょう。",
      en: "Next time, take one with another filling instead of {M1}.",
    },
  ],
  energy: [
    {
      food: BOWL,
      vi: "Khi gọi {M1}, hãy nói ご飯少なめ để xin ít cơm hơn.",
      ja: "{M1}を注文するときは、「ご飯少なめ」と頼みましょう。",
      en: "When you order {M1}, say ご飯少なめ to ask for less rice.",
    },
    {
      food: names("Gà rán karaage", "唐揚げ", "Fried chicken"),
      vi: "Lần tới, thay cho {M1} hãy chọn món nướng hoặc luộc.",
      ja: "次は{M1}の代わりに、焼いたものやゆでたものを選びましょう。",
      en: "Next time, take the grilled or boiled version instead of {M1}.",
    },
    {
      food: names("Bánh mì dưa lưới", "メロンパン", "Melon bread"),
      vi: "Hãy cất một phần {M1} đi trước khi bắt đầu ăn.",
      ja: "{M1}は、食べ始める前に一部を取り分けてしまっておきましょう。",
      en: "Put part of {M1} away before you start eating.",
    },
    {
      food: BOWL,
      vi: "Khi ăn {M1}, hãy gọi thêm một đĩa rau và ăn rau trước.",
      ja: "{M1}に野菜の小鉢を足して、野菜から先に食べましょう。",
      en: "Add a vegetable side dish to {M1} and eat it first.",
    },
    {
      food: names("Salad khoai tây", "ポテトサラダ", "Potato salad"),
      vi: "Khi gọi {M1}, hãy xin nước sốt để riêng và chỉ dùng một ít.",
      ja: "{M1}のドレッシングは別添えにしてもらい、少しだけ使いましょう。",
      en: "Ask for the dressing of {M1} on the side and use a little.",
    },
  ],
  habit: [
    {
      food: names("Cơm nắm", "おにぎり", "Rice ball"),
      vi: "Khi mua {M1}, hãy lấy thêm một gói カット野菜 ở cùng cửa hàng.",
      ja: "{M1}を買うときは、同じ店でカット野菜も一袋選びましょう。",
      en: "When you buy {M1}, add a bag of cut vegetables (カット野菜) from the same shop.",
    },
    {
      food: BOX,
      vi: "Lần tới mua {M1}, hãy chọn hộp có nhiều món rau hơn.",
      ja: "次に{M1}を買うときは、野菜のおかずが多いものを選びましょう。",
      en: "Next time you buy {M1}, take the one with more vegetable side dishes.",
    },
    {
      food: names("Mì xào", "焼きそば", "Fried noodles"),
      vi: "Khi nấu {M1} ở nhà, hãy cho thêm rau đông lạnh trong lúc nấu.",
      ja: "家で{M1}を作るときは、冷凍野菜も一緒に加えましょう。",
      en: "When you cook {M1} at home, add frozen vegetables while cooking.",
    },
    {
      food: names("Cơm trắng", "ご飯", "White rice"),
      vi: "Hãy đặt một đĩa rau cạnh {M1} và ăn rau trước.",
      ja: "{M1}の横に野菜の小鉢を置いて、野菜から先に食べましょう。",
      en: "Put a vegetable side dish next to {M1} and eat that first.",
    },
    {
      food: names("Thịt heo xào gừng", "豚の生姜焼き", "Ginger pork"),
      vi: "Hãy bày {M1} lên một lớp rau rồi ăn cùng nhau.",
      ja: "{M1}は、たっぷりの野菜の上に盛りつけて一緒に食べましょう。",
      en: "Serve {M1} on a bed of vegetables.",
    },
  ],
  water: [
    {
      food: BOWL,
      vi: "Hãy uống một cốc nước khi ăn {M1}.",
      ja: "{M1}を食べるときは、水をコップ一杯飲みましょう。",
      en: "Drink a glass of water with {M1}.",
    },
    {
      vi: "Hãy đổ đầy một chai nước trước khi ra khỏi nhà.",
      ja: "出かける前に、水筒に水を入れておきましょう。",
      en: "Fill a bottle with water before you leave home.",
    },
    {
      vi: "Ở máy bán hàng tự động, hãy chọn trà có ghi 無糖 trên nhãn.",
      ja: "自動販売機では、「無糖」と書かれたお茶を選びましょう。",
      en: "At a vending machine, take unsweetened tea with 無糖 on the label.",
    },
  ],
  weight: [
    {
      vi: "Sau bữa ăn, nếu thấy khoẻ, hãy đi bộ một quãng ngắn gần nhà.",
      ja: "食事のあと、体調がよければ、家の近くを少し歩きましょう。",
      en: "Take a short walk near home after a meal, if you feel up to it.",
    },
    {
      vi: "Hãy cân trước bữa sáng, vào cùng giờ với lần trước.",
      ja: "朝食の前に、前回と同じ時間に体重をはかりましょう。",
      en: "Weigh yourself before breakfast, at the same time as last time.",
    },
    {
      vi: "Ở nhà ga hoặc chỗ làm, nếu thấy khoẻ, hãy đi cầu thang bộ.",
      ja: "駅や職場では、体調がよければ、階段を使いましょう。",
      en: "Take the stairs at the station or at work, if you feel up to it.",
    },
  ],
};

const LANGUAGES: AdviceLanguage[] = ["vi", "ja", "en"];
const HEALTHY: AdviceProfile = { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] };
const THIN = { ...HEALTHY, weightKg: 42 };
const CONDITIONS = ["hypertension", "heart_disease", "high_cholesterol"];
const ALLERGIES = [
  "Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame", "Buckwheat",
];
const PEOPLE: [string, AdviceProfile][] = [
  ["anyone", HEALTHY],
  ["a person who must not eat less", THIN],
  ["a person of 65", { ...HEALTHY, age: 65 }],
  ["a person of unknown age", { ...HEALTHY, age: null }],
  ...CONDITIONS.map((condition): [string, AdviceProfile] => [condition, { ...HEALTHY, conditions: [condition] }]),
  ...CONDITIONS.map((condition): [string, AdviceProfile] => [`${condition}, must not eat less`, { ...THIN, conditions: [condition] }]),
  ...ALLERGIES.map((allergy): [string, AdviceProfile] => [`allergy: ${allergy}`, { ...HEALTHY, allergies: [allergy] }]),
];

const USUAL = names("Món quen", "いつもの品", "Usual dish");
const dataOf = (profile: AdviceProfile, name: Names = USUAL): AdviceData => {
  const food: AdviceFood = { id: "M1", name, calories: 500, saltG: 5, saturatedFatG: 5, times: 3, topFor: [] };
  return {
    profile, ageGroup: "30-49", fullDays: 5, facts: [], foods: [food], safeNames: { vi: [], ja: [], en: [] },
    weighIns: { fastLoss: false, today: false }, coverage: { salt: null, saturatedFat: null },
    limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" }, diaryKey: "d", profileKey: "p",
  };
};
const waysOf = (topic: AdviceTopic, profile: AdviceProfile) =>
  waysFor(topic, adviceGate(profile), dataOf(profile)).map(({ text }) => text);

const everyWay = ADVICE_TOPICS.flatMap((topic) => WAYS[topic].map((way, index) => ({ topic, way, text: way.text, written: WRITTEN[topic][index] })));

describe("WAYS", () => {
  it("are all written out below", () => {
    for (const topic of ADVICE_TOPICS) expect(WRITTEN[topic]).toHaveLength(WAYS[topic].length);
  });

  it.each(everyWay)("$topic: $text has no digit and calls nothing free of an allergen", ({ text }) => {
    expect(text).not.toMatch(/\p{N}/u);
    expect(text).not.toMatch(/-free|free (?:of|from)|without|allerg/i);
  });

  it.each(everyWay)("$topic: $text passes the check in every language for all who may get it", ({ topic, way, text, written }) => {
    const refused = PEOPLE.flatMap(([who, profile]) => {
      const gate = adviceGate(profile);
      if (!gate.topics.includes(topic) || !waysOf(topic, profile).includes(text)) return [];
      // Which foods a person with an allergy may read about is decided before the ways.
      const data = dataOf(profile, profile.allergies.length && !way.only ? USUAL : written.food);
      if (Object.values(data.foods[0].name).some((name) => mentionsAllergen(name, profile.allergies))) return [];
      return LANGUAGES.flatMap((language) => {
        const reply = JSON.stringify({ way: "W1", action: written[language], foodIds: written.food ? ["M1"] : [], sourceIds: [] });
        const result = checkAdvice(reply, { data, gate, topic, foods: data.foods, ways: [way], language, recentActions: [] });
        return result.ok ? [] : [`${who}, ${language}: ${result.reason}`];
      });
    });
    expect(refused).toEqual([]);
  });
});

const wayWith = (topic: AdviceTopic, start: string) => WAYS[topic].find(({ text }) => text.startsWith(start))!;

/** What the check says about a sentence for this way, or "ok". */
function judge(topic: AdviceTopic, start: string, language: AdviceLanguage, action: string, name: Names = USUAL) {
  const data = dataOf(HEALTHY, name);
  const reply = JSON.stringify({ way: "W1", action, foodIds: action.includes("{M1}") ? ["M1"] : [], sourceIds: [] });
  const result = checkAdvice(reply, {
    data, gate: adviceGate(HEALTHY), topic, foods: data.foods, ways: [wayWith(topic, start)], language, recentActions: [],
  });
  return result.ok ? "ok" : result.reason;
}

describe("a sentence that is not the way it names", () => {
  it.each(everyWay)("$topic: $text is not recognised in a sentence about something else", ({ topic, way }) => {
    const food = topic === "weight" ? USUAL : WRITTEN[topic][WAYS[topic].indexOf(way)].food;
    const other = { vi: "Hãy ghi {M1} ngay sau khi ăn.", ja: "{M1}を食べたら、すぐに記録してみましょう。", en: "Log your {M1} right after eating." };
    expect(LANGUAGES.map((language) => judge(topic, way.text, language, other[language], food))).toEqual(["off_way", "off_way", "off_way"]);
  });

  it.each<[AdviceTopic, string, AdviceLanguage, string]>([
    ["salt", "Noodles in broth", "vi", "Khi ăn {M1}, hãy thêm một đĩa rau."],
    ["salt", "Noodles in broth", "vi", "Hãy để lại gói nước sốt của {M1}."],
    ["salt", "Noodles in broth", "vi", "Đừng để lại nước dùng của {M1}."],
    ["salt", "Noodles in broth", "ja", "{M1}のスープは残さず味わいましょう。"],
    ["salt", "Noodles in broth", "ja", "{M1}のスープに野菜を加えましょう。"],
    ["salt", "Noodles in broth", "en", "Don't leave the broth of {M1}."],
    ["salt", "Noodles in broth", "en", "Add vegetables to the broth of {M1}."],
    ["salt", "Boxed meals and set", "en", "Leave the sauce packet of {M1} closed."],
    ["salt", "Boxed meals and set", "vi", "Ăn dưa muối cùng {M1}."],
    ["salt", "Packaged food", "vi", "Lần tới mua {M1}, hãy xem dòng 食塩相当量 rồi lấy loại có nhiều hơn."],
    ["saturated_fat", "Braised", "vi", "Hãy vớt lớp mỡ đông của {M1} rồi hâm nóng kỹ."],
    ["saturated_fat", "Braised", "ja", "{M1}は冷まして、固まった脂を取り除いてから温めましょう。"],
    ["saturated_fat", "Braised", "en", "Let {M1} cool, take off the fat that has set, then heat it through."],
    ["saturated_fat", "Braised", "en", "Keep {M1} in the fridge."],
    ["saturated_fat", "Breaded", "en", "Next time take the crispy version of {M1}."],
    ["habit", "Soups and stir", "ja", "{M1}に野菜を加えましょう。"],
    ["habit", "Boxed meals", "en", "Next time take the {M1} with fried side dishes."],
    ["water", "Any meal", "vi", "Đừng uống nước khi ăn {M1}."],
    ["water", "Any meal", "en", "Don't drink water with {M1}."],
    ["water", "Vending", "en", "At a vending machine, take sweet tea."],
    ["weight", "After a meal", "en", "Take a short walk near home after every meal."],
    ["weight", "After a meal", "ja", "食事のあとは家の近くを少し歩きましょう。"],
    ["weight", "At the station", "vi", "Ở nhà ga, nếu thấy khoẻ, hãy đi thang cuốn."],
  ])("%s, %s, %s: %s", (topic, start, language, action) => {
    expect(judge(topic, start, language, action)).toBe("off_way");
  });
});

const MILK = names("Sữa tươi", "牛乳", "Milk");
const PHO = names("Phở bò", "牛肉のフォー", "Beef pho");
const CUP = names("Mì ly", "カップラーメン", "Cup noodles");
const all = (name: string) => names(name, name, name);

describe("a way for one kind of food", () => {
  const kinds: [AdviceTopic, string, Names[], Names[]][] = [
    ["salt", "Beef or cutlet rice bowls", [
      BOWL, names("Cơm thịt bò kiểu Nhật", "牛丼", "Beef rice bowl"), all("カツ丼"), all("Katsudon"), all("吉野家 牛丼 並"), all("Gyudon (Sukiya)"), all("親子丼"), all("Pork cutlet bowl"),
    ], [PHO, CUP, MILK, BOX, all("海鮮丼"), all("Beef tendon pho"), all("Beef noodle bowl"), all("牛丼風おにぎり"), all("Cơm trắng")]],
    ["salt", "Instant or cup noodles", [
      CUP, all("カップヌードル"), all("カップ焼きそば"), all("サッポロ一番 袋麺"), all("Mì gói Hảo Hảo"), all("Mì ăn liền"), all("Phở ăn liền"), all("Instant ramen"), all("Instant pho noodles"),
      all("Mì Hảo Hảo tôm chua cay"), all("Mì tôm"), all("Mì tôm trứng"), all("日清のどん兵衛 きつねうどん"), all("赤いきつね"), all("緑のたぬき"), all("サッポロ一番みそラーメン"),
    ], [PHO, BOWL, all("醤油ラーメン"), all("Mì xào bò"), all("Instant coffee"), all("インスタント味噌汁"), all("Cup of rice"),
      all("Mì tôm hùm"), all("Mì tôm tươi"), all("Mì tôm sú"), all("Mì tôm càng xanh"), all("きつねうどん"), all("たぬきそば")]],
    ["saturated_fat", "Milk", [
      MILK, all("明治おいしい牛乳"), all("牛乳 200ml"), all("牛乳（コップ一杯）"), all("Sữa tươi không đường"), all("Sữa"), all("Whole milk"), all("Meiji fresh milk (200 ml)"), all("ミルク"),
      all("Sữa bò"), all("Sữa bò tươi"), all("Sữa nguyên kem"), all("Sữa tươi nguyên kem"), all("Sữa tươi tiệt trùng có đường"), all("Sữa thanh trùng"), all("1 ly sữa tươi"),
      all("Sữa tươi Vinamilk"), all("Sữa tươi tiệt trùng TH true MILK (180ml)"), all("Sữa tươi Mộc Châu không đường"), all("Sữa tươi Đà Lạt"), all("Hộp sữa tươi Meiji 200 ml"), all("Sữa tươi, không đường, 1 lít"), all("Sữa tươi tiệt trùng Vinamilk 100% có đường 180ml"),
    ], [
      PHO, all("牛乳プリン"), all("ミルクティー"), all("コーヒー牛乳"), all("豆乳"), all("低脂肪牛乳"), all("Sữa chua"), all("Sữa đậu nành"), all("Sữa đặc"),
      all("Trà sữa"), all("Cà phê sữa"), all("Bánh sữa"), all("Milk tea"), all("Milk chocolate"), all("Soy milk"), all("Coconut milk"), all("Cookies and milk"),
      all("Milk bread"), all("Cà phê với sữa"), names("Trà", "ミルクティー", "Milk"),
      all("Sữa tươi trân châu đường đen"), all("Sữa trái cây"), all("Sữa óc chó"), all("Sữa mẹ"), all("Sữa cho bé"), all("Sữa tươi cho bé"), all("Sữa Ensure"), all("Sữa trứng"),
      all("Sữa tươi caramel"), all("Sữa tươi khoai lang"), all("Sữa tươi hương dâu"), all("Sữa tươi ít béo"), all("Sữa tươi và bánh quy"), all("Sữa ngũ cốc"),
      all("Breast milk"), all("Baby milk"), all("Cereal milk"), all("Infant formula milk"), all("Brown sugar boba milk"), all("粉ミルク"), all("母乳"), all("赤ちゃん用ミルク"), all("黒糖タピオカ牛乳"),
      // One name alone could be plain milk.
      names("Sữa", "母乳", "Milk"), names("Sữa", "粉ミルク", "Milk"), names("Sữa tươi trân châu", "牛乳", "Milk"),
    ]],
  ];

  it.each(kinds)("%s, %s: knows its foods", (topic, start, fitting, others) => {
    const fits = ({ vi, ja, en }: Names) => fitsFood(wayWith(topic, start), dataOf(HEALTHY, names(vi, ja, en)).foods[0]);
    expect(fitting.filter((name) => !fits(name))).toEqual([]);
    expect(others.filter(fits)).toEqual([]);
  });

  it("takes every other way for any food", () => {
    const [food] = dataOf(HEALTHY).foods;
    const narrow = everyWay.filter(({ way }) => !fitsFood(way, food)).map(({ way }) => way);
    expect(narrow).toEqual([
      wayWith("salt", "Instant or cup"), wayWith("salt", "Beef or cutlet"), wayWith("saturated_fat", "Milk"),
    ]);
  });

  it.each<[AdviceTopic, string, AdviceLanguage, string, Names, Names]>([
    ["salt", "Beef or cutlet", "en", "When ordering {M1}, ask the shop for つゆ少なめ.", BOWL, PHO],
    ["salt", "Beef or cutlet", "ja", "{M1}を注文するときは「つゆ少なめ」と伝えましょう。", BOWL, PHO],
    ["salt", "Instant or cup", "vi", "Chỉ cho một ít bột gia vị vào {M1} và bỏ phần còn lại đi.", CUP, PHO],
    ["saturated_fat", "Milk", "vi", "Lần tới mua {M1}, hãy chọn loại 低脂肪.", MILK, names("Trà sữa", "ミルクティー", "Milk tea")],
  ])("%s, %s, %s: is refused for another food", (topic, start, language, action, fitting, other) => {
    expect(judge(topic, start, language, action, fitting)).toBe("ok");
    expect(judge(topic, start, language, action, other)).toBe("off_way");
  });
});

describe("a way that is not for dishes in broth", () => {
  const bed = () => wayWith("habit", "Meat, fish or eggs");
  const fits = ({ vi, ja, en }: Names) => fitsFood(bed(), dataOf(HEALTHY, names(vi, ja, en)).foods[0]);

  it("knows them in every language", () => {
    const inBroth = [
      PHO, names("Canh chua cá", "魚のスープ", "Sour fish soup"), all("Canh chua cá"), all("Canh trứng cà chua"), all("Súp gà"), all("Lẩu cá"), all("Cháo gà"),
      all("Bún bò Huế"), all("Hủ tiếu"), all("Bánh canh cua"), all("豚汁"), all("味噌汁"), all("わかめスープ"), all("ちゃんこ鍋"), all("おでん"), all("醤油ラーメン"), all("Chicken soup"), all("Fish stew"), all("Hot pot"), all("Chicken broth"),
      ...["Hủ tíu Nam Vang", "Xúp cua", "Miến gà", "Bánh đa cua", "Mì vằn thắn", "Mì hoành thánh", "Bò kho", "Gà hầm thuốc bắc", "Gà tần"].map(all),
      ...["お吸い物", "みそしる", "お雑煮", "ポタージュ", "クラムチャウダー", "ポトフ", "豚しゃぶしゃぶ", "すき焼き", "鶏の水炊き", "スンドゥブチゲ", "ちゃんぽん", "担々麺"].map(all),
      ...["Minestrone", "Lobster bisque", "Shabu-shabu", "Sukiyaki", "Oden"].map(all),
      // One name is enough.
      names("Cá nấu chua", "魚料理", "Sour fish soup"),
    ];
    expect(inBroth.filter(fits)).toEqual([]);
  });

  it("is for the others", () => {
    const others = [
      all("Thịt heo luộc"), all("Cá hồi nướng"), all("Trứng chiên"), all("Thịt kho trứng"), all("Cải canh xào thịt"), all("Thịt bò xào súp lơ"), all("ゆで豚"), all("焼き鮭"), all("目玉焼き"), all("鶏のから揚げ"),
      all("Boiled pork"), all("Grilled salmon"), all("Fried egg"),
    ];
    expect(others.filter((name) => !fits(name))).toEqual([]);
  });

  it("is refused for one", () => {
    const action = "Bạn hãy dọn {M1} lên trên một đĩa rau.";
    expect(judge("habit", "Meat, fish or eggs", "vi", action, all("Cá hồi nướng"))).toBe("ok");
    expect(judge("habit", "Meat, fish or eggs", "vi", action, names("Canh chua cá", "魚の甘酸っぱいスープ", "Sour fish soup"))).toBe("off_way");
  });
});

describe("waysFor", () => {
  const textsOf = (flag: "less" | "fruit" | "weighIn" | "stairs") =>
    ADVICE_TOPICS.flatMap((topic) => WAYS[topic].filter((way) => way[flag]).map(({ text }) => text));
  const allFor = (profile: AdviceProfile) => ADVICE_TOPICS.flatMap((topic) => waysOf(topic, profile));

  it("gives everything to an adult without conditions or allergies", () => {
    expect(allFor(HEALTHY)).toEqual(everyWay.map(({ text }) => text));
  });

  it("leaves out eating less for a person who must not, whatever the topic", () => {
    expect(textsOf("less")).toHaveLength(4);
    expect(allFor(THIN)).toEqual(allFor(HEALTHY).filter((text) => !textsOf("less").includes(text)));
  });

  it.each([...CONDITIONS, "kidney_disease"])("leaves out fruit with %s", (condition) => {
    expect(textsOf("fruit")).toHaveLength(1);
    expect(allFor({ ...HEALTHY, conditions: [condition] })).toEqual(allFor(HEALTHY).filter((text) => !textsOf("fruit").includes(text)));
  });

  it("sends nobody up the stairs from 65 on, or without knowing the age", () => {
    const [stairs] = textsOf("stairs");
    expect(stairs).toContain("stairs");
    expect([64, 65, 80, null].map((age) => waysOf("weight", { ...HEALTHY, age }).includes(stairs))).toEqual([true, false, false, false]);
  });

  it("asks for exercise only from a person who feels up to it", () => {
    const exercise = everyWay.filter(({ text }) => /walk|stairs/.test(text));
    expect(exercise).toHaveLength(2);
    for (const { text } of exercise) expect(text).toContain("if you feel up to it");
  });

  it("never lets cooked food stand outside the fridge to set its fat", () => {
    const cooling = everyWay.filter(({ text }) => /\bcool\b/.test(text));
    expect(cooling).toHaveLength(1);
    expect(cooling[0].text).toMatch(/fridge/);
  });

  it("names no vinegar, which may be made with wheat", () => {
    expect(everyWay.filter(({ text }) => /vinegar/i.test(text))).toEqual([]);
  });

  it("does not take an empty line for a condition", () => {
    expect(allFor({ ...HEALTHY, conditions: [" "] })).toEqual(allFor(HEALTHY));
  });

  it.each(ALLERGIES)("leaves out what names an allergen: %s", (allergy) => {
    const texts = allFor({ ...HEALTHY, allergies: [allergy] });
    expect(texts).toEqual(allFor(HEALTHY).filter((text) => !mentionsAllergen(text, [allergy])));
  });

  it("names no milk to a person who may not have it, and no fish or noodles either", () => {
    const has = (allergy: string, word: string) => allFor({ ...HEALTHY, allergies: [allergy] }).some((text) => text.toLowerCase().includes(word));
    expect([has("Milk or lactose", "milk"), has("Milk or lactose", "ice cream")]).toEqual([false, false]);
    expect(has("Fish", "fish")).toBe(false);
    expect(has("Wheat or gluten", "noodles")).toBe(false);
    expect(has("Eggs", "mayonnaise")).toBe(false);
  });

  it("does not ask a person to weigh again on the same day", () => {
    const data = { ...dataOf(HEALTHY), weighIns: { fastLoss: false, today: true } };
    const texts = waysFor("weight", adviceGate(HEALTHY), data).map(({ text }) => text);
    expect(texts).toEqual(WAYS.weight.map(({ text }) => text).filter((text) => !textsOf("weighIn").includes(text)));
    expect(texts).toHaveLength(2);
  });
});
