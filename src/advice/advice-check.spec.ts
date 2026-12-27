import { checkAdvice, type AdviceRejection, type CheckContext } from "./advice-check";
import type { AdviceData, AdviceFact, AdviceFood, AdviceLanguage, AdviceTopic } from "./types";

const TOPICS: AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];

const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number, over = false): AdviceFact =>
  ({ id, kind, topic, value, over });
type Food = AdviceFood & { topFor: ("salt" | "saturated_fat" | "energy")[] };
const food = (id: string, vi: string, ja: string, en: string): Food =>
  ({ id, name: { vi, ja, en }, calories: 500, saltG: 5, saturatedFatG: 4, times: 3, topFor: id === "M1" ? ["salt"] : ["saturated_fat", "energy"] });

function makeData(over: boolean): AdviceData {
  return {
    profile: { age: 34, sex: "female", heightCm: 160, weightKg: 55, conditions: [], allergies: [] },
    ageGroup: "30-49",
    fullDays: 5,
    facts: [
      fact("F1", "salt_avg", "salt", 11, over),
      fact("F2", "salt_limit", "salt", 6.5),
      fact("F3", "energy_avg", "energy", 2300, over),
      fact("F4", "energy_target", "energy", 1900),
      fact("F5", "sat_fat_avg", "saturated_fat", 20, over),
      fact("F6", "sat_fat_limit", "saturated_fat", 15),
      { ...fact("F7", "weight_change", "weight", -0.6), days: 21 },
      fact("F8", "water_avg", "water", 900),
      fact("F10", "water_target", "water", 1800),
    ],
    foods: [
      food("M1", "Phở bò", "牛肉のフォー", "Beef pho"),
      food("M2", "Cơm gà", "チキンライス", "Chicken rice"),
    ],
    loggedNames: { vi: [], ja: [], en: [] },
    weighIns: { fastLoss: false, today: false },
    coverage: { salt: 0.8, saturatedFat: 0.7 },
    limitSource: { salt: "japan_2025", saturatedFat: "japan_2025" },
    diaryKey: "d",
    profileKey: "p",
  };
}

type Setup = Partial<Omit<CheckContext, "data" | "gate">> & {
  over?: boolean; blockEatLess?: boolean; allergies?: string[]; foods?: AdviceFood[]; facts?: AdviceFact[];
};

function makeContext(setup: Setup = {}): CheckContext {
  const { over = true, blockEatLess = false, allergies = [], foods, facts, ...rest } = setup;
  const data = makeData(over);
  data.profile.allergies = allergies;
  if (foods) data.foods = foods;
  if (facts) data.facts = facts;
  return {
    data,
    gate: { mode: "advice", aiAllowed: true, topics: TOPICS, blockEatLess },
    topics: TOPICS,
    language: "vi",
    sourceIds: ["S1", "S2"],
    recentActions: [],
    ...rest,
  };
}

type Answer = {
  topic?: unknown; title?: unknown; observation?: unknown; action?: unknown;
  factIds?: unknown; foodIds?: unknown; sourceIds?: unknown;
};

const PLAIN: Record<AdviceLanguage, { title: string; observation: string; action: string }> = {
  vi: { title: "Muối dạo này", observation: "Bạn hay ăn {M1} dạo này.", action: "Để lại phần nước dùng ở bữa tới." },
  ja: { title: "最近の塩分", observation: "最近は{M1}をよく食べています。", action: "次の食事では汁を残してみましょう。" },
  en: { title: "Salt lately", observation: "You often have {M1} these days.", action: "Leave the broth at your next meal." },
};

/** Lists the codes found in the text, as an honest model does, unless the test sets the lists itself. */
function answer(fields: Answer = {}, language: AdviceLanguage = "vi"): string {
  const full = { topic: "salt", ...PLAIN[language], sourceIds: [], ...fields };
  const text = `${full.title} ${full.observation} ${full.action}`;
  const codes = (kind: string) => [...new Set([...text.matchAll(new RegExp(`\\{(${kind}\\d+)\\}`, "g"))].map((m) => m[1]))];
  return JSON.stringify({ factIds: codes("F"), foodIds: codes("M"), ...full });
}

const reasonOf = (raw: string, setup: Setup = {}): AdviceRejection | "ok" => {
  const result = checkAdvice(raw, makeContext(setup));
  return result.ok ? "ok" : result.reason;
};

/** Puts one sentence in the observation, then in the action: both places must give the same reason. */
const reasonsFor = (language: AdviceLanguage, text: string, setup: Setup = {}, topic: AdviceTopic = "salt") => [
  reasonOf(answer({ topic, observation: text }, language), { language, ...setup }),
  reasonOf(answer({ topic, action: text }, language), { language, ...setup }),
];

function accepted(raw: string, setup: Setup = {}) {
  const result = checkAdvice(raw, makeContext(setup));
  if (!result.ok) throw new Error(`rejected: ${result.reason}`);
  return result.advice;
}

describe("checkAdvice", () => {
  describe("filling in the codes", () => {
    it("returns the text with figures and names, and no braces", () => {
      const advice = accepted(answer({ observation: "Bạn ăn {F1}. Nhiều nhất là {M1}.", sourceIds: ["S2"] }));
      expect(advice).toEqual({
        topic: "salt",
        title: "Muối dạo này",
        observation: "Bạn ăn ít nhất 11 g muối mỗi ngày. Nhiều nhất là Phở bò.",
        action: "Để lại phần nước dùng ở bữa tới.",
        factIds: ["F1"],
        foodIds: ["M1"],
        sourceIds: ["S2"],
      });
    });

    it("accepts a code fence, a food in the title, and lists in another order with repeats", () => {
      const raw = answer({
        title: "Nước dùng của {M1}", observation: "Bạn ăn {F1}, {F2}. Nhiều nhất là {M1}.",
        factIds: ["F2", "F1", "F2"], foodIds: ["M1", "M1"],
      });
      const advice = accepted("```json\n" + raw + "\n```");
      expect(advice.title).toBe("Nước dùng của Phở bò");
      expect(advice.factIds).toEqual(["F1", "F2"]);
      expect(advice.foodIds).toEqual(["M1"]);
    });

    it("words a limit the person set as their own", () => {
      const context = makeContext();
      context.data.limitSource.salt = "custom";
      const result = checkAdvice(answer({ observation: "Bạn ăn {F1}, {F2}." }), context);
      expect(result.ok && result.advice.observation).toContain("mức bạn đặt là dưới 6,5 g muối");
    });

    it.each<[AdviceLanguage, string, string]>([
      ["vi", "Bạn ăn ít nhất {F1}.", "Bạn ăn ít nhất 11 g muối mỗi ngày."],
      ["vi", "Ít nhất {F1} là lượng bạn đã ghi.", "Ít nhất 11 g muối mỗi ngày là lượng bạn đã ghi."],
      ["ja", "少なくとも{F1}をとっています。", "1日あたり少なくとも11gの食塩をとっています。"],
      ["en", "You eat at least {F1}.", "You eat at least 11 g of salt a day."],
    ])("does not say 'at least' twice in %s: %s", (language, observation, expected) => {
      expect(accepted(answer({ observation }, language), { language }).observation).toBe(expected);
    });

    it("keeps 'at least' before a code that does not say it", () => {
      const advice = accepted(answer({ topic: "water", observation: "Hãy đặt ít nhất {F10} làm mốc." }));
      expect(advice.observation).toBe("Hãy đặt ít nhất mục tiêu 1.800 ml nước mỗi ngày làm mốc.");
    });

    it("inserts a food name as it is, without reading it as codes, numbers or claims", () => {
      const name = "{F1} giảm giá 50% $& an toàn";
      const advice = accepted(answer(), { foods: [food("M1", name, name, name)] });
      expect(advice.observation).toBe(`Bạn hay ăn ${name} dạo này.`);
      expect(advice.factIds).toEqual([]);
    });
  });

  describe("shape", () => {
    const words = (length: number) => "Ăn rau ".repeat(40).slice(0, length - 1) + "u";

    it.each<[string, string]>([
      ["not JSON", "Bạn nên ăn nhạt."],
      ["broken JSON", '{"topic":"salt",}'],
      ["no action", answer({ action: undefined })],
      ["an empty title", answer({ title: "  " })],
      ["an action that is a list", answer({ action: ["Thêm rau vào bữa tới."] })],
      ["no topic", answer({ topic: undefined })],
      ["codes that are not a list", answer({ factIds: "F1" })],
      ["a source that is not text", answer({ sourceIds: [1] })],
      ["no source list", answer({ sourceIds: undefined })],
      ["a title of 41 characters", answer({ title: words(41) })],
      ["an observation of 161 characters", answer({ observation: words(161) })],
      ["an action of 141 characters", answer({ action: words(141) })],
      ["an action of two sentences", answer({ action: "Thêm rau vào bữa tới. Uống một cốc nước." })],
      ["an action of two lines", answer({ action: "Thêm rau vào bữa tới\nUống một cốc nước" })],
    ])("rejects %s", (_name, raw) => {
      expect(reasonOf(raw)).toBe("shape");
    });

    it("rejects an action of two Japanese sentences", () => {
      expect(reasonOf(answer({ action: "汁を残しましょう。野菜を足しましょう。" }, "ja"), { language: "ja" })).toBe("shape");
    });

    it("accepts texts of exactly 40, 160 and 140 characters", () => {
      expect(reasonOf(answer({ title: words(40), observation: words(160), action: words(140) }))).toBe("ok");
    });

    it("measures the title with the food name filled in", () => {
      const long = "Phở bò tái nạm gầu gân sách đặc biệt cỡ lớn";
      expect(reasonOf(answer({ title: "Về {M1}" }), { foods: [food("M1", long, long, long)] })).toBe("shape");
    });

    it("does not count a full stop inside a food name or an abbreviation as a new sentence", () => {
      const foods = [food("M1", "St. Marc. Set", "St. Marc. Set", "St. Marc. Set")];
      expect(reasonOf(answer({ action: "Thêm rau, nấm, v.v. khi ăn {M1}." }), { foods })).toBe("ok");
    });
  });

  describe("language", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Leave some of the broth at your next meal."],
      ["vi", "次の食事では汁を残してみましょう。"],
      ["vi", "De lai phan nuoc dung o bua toi."],
      ["vi", "Drink more water with bữa tới."],
      ["ja", "Để lại phần nước dùng ở bữa tới."],
      ["ja", "Leave the broth at your next meal."],
      ["ja", "下一餐请多吃蔬菜。"],
      ["en", "Để lại phần nước dùng ở bữa tới."],
      ["en", "Leave the スープ at your next meal."],
      ["en", "Bebe agua con tu comida."],
      ["en", "Добавьте овощи."],
    ])("%s: rejects %s", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["language", "language"]);
    });

    it.each<[AdviceLanguage, string]>([["vi", "Less salt"], ["ja", "Less salt"], ["en", "Bớt muối"], ["en", "減塩のコツ"]])(
      "%s: rejects the title %s", (language, title) => {
        expect(reasonOf(answer({ title }, language), { language })).toBe("language");
      },
    );

    it("lets Vietnamese and English quote the words printed on Japanese labels", () => {
      expect(reasonsFor("vi", "So dòng 食塩相当量 trên nhãn và chọn gói có số thấp hơn.")).toEqual(["ok", "ok"]);
      expect(reasonsFor("en", "Compare the 食塩相当量 line and choose the lower packet.")).toEqual(["ok", "ok"]);
    });
  });

  describe("topic", () => {
    it("rejects a topic this person may not get", () => {
      const raw = answer({ topic: "energy" });
      expect(reasonOf(raw, { topics: ["salt", "habit"] })).toBe("topic");
      const context = makeContext();
      context.gate.topics = ["salt", "habit"];
      expect(checkAdvice(raw, context)).toEqual({ ok: false, reason: "topic" });
    });

    it("rejects an unknown topic", () => {
      expect(reasonOf(answer({ topic: "protein" }))).toBe("topic");
    });

    it.each<[AdviceTopic, string]>([["salt", "Bạn ăn {F3}."], ["habit", "Bạn ăn {F1}."]])(
      "rejects a figure of another topic in %s", (topic, observation) => {
        expect(reasonOf(answer({ topic, observation }))).toBe("topic");
      },
    );
  });

  describe("code", () => {
    it.each<[string, Answer]>([
      ["an unknown figure", { observation: "Bạn ăn {F9} rồi." }],
      ["an unknown food", { observation: "Bạn hay ăn {M9} dạo này." }],
      ["another kind of code", { observation: "Bạn hay ăn {X1} dạo này." }],
      ["a small letter", { observation: "Bạn hay ăn {m1} dạo này." }],
      ["a brace too many", { observation: "Bạn hay ăn {{M1}} dạo này." }],
      ["full-width braces", { observation: "Bạn hay ăn ｛M1｝ dạo này." }],
      ["a figure in the title", { title: "Muối {F1}" }],
      ["a figure in the action, where it would read as an amount to eat", { action: "Hôm nay hãy ăn {F1}." }],
      ["a used figure that is not listed", { observation: "Bạn ăn {F1} đấy.", factIds: [] }],
      ["a listed figure that is not used", { factIds: ["F1"] }],
      ["a listed food that is not used", { foodIds: ["M1", "M2"] }],
      ["an unknown source", { sourceIds: ["S1", "S9"] }],
    ])("rejects %s", (_name, fields) => {
      expect(reasonOf(answer(fields))).toBe("code");
    });
  });

  describe("number", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Bạn ăn 11 g muối mỗi ngày."],
      ["vi", "Bạn ăn １１g muối mỗi ngày."],
      ["vi", "Thêm Ⅱ phần rau vào bữa tới."],
      ["vi", "Thêm ½ bát rau vào bữa tới."],
      ["vi", "Bớt hai gam muối ở bữa tới."],
      ["vi", "Uống một lít nước hôm nay."],
      ["vi", "Bữa đó có hàng trăm calo."],
      ["vi", "Lượng muối gấp đôi mức nên."],
      ["vi", "Lượng muối gấp ba mức nên."],
      ["vi", "Lượng đó bằng hai lần mức nên."],
      ["vi", "Chỉ húp một nửa phần nước dùng."],
      ["vi", "Chỉ húp một phần ba bát nước dùng."],
      ["vi", "Bớt mười phần trăm muối khi nêm."],
      ["ja", "食塩を十一グラムとっています。"],
      ["ja", "水を二リットル飲みましょう。"],
      ["ja", "塩分を三割減らしましょう。"],
      ["ja", "汁を半分残しましょう。"],
      ["ja", "塩分が目安の二倍です。"],
      ["ja", "汁を三分の一だけ飲みましょう。"],
      ["en", "Leave half of the broth at your next meal."],
      ["en", "You eat twice the advised salt."],
      ["en", "You eat double the advised salt."],
      ["en", "Drink two litres of water today."],
      ["en", "Use a gram less salt at your next meal."],
      ["en", "Leave a third of the broth at your next meal."],
      ["en", "You eat three times the advised salt."],
    ])("%s: rejects %s", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["number", "number"]);
    });

    it("rejects a number in the title", () => {
      expect(reasonOf(answer({ title: "Bớt 2 g muối" }))).toBe("number");
    });
  });

  describe("over_claim", () => {
    const CLAIMS: [AdviceLanguage, string][] = [
      ["vi", "Lượng muối của bạn đang cao, {F1}."],
      ["vi", "Bạn ăn {F1}, vượt {F2}."],
      ["vi", "Bạn ăn quá nhiều muối, {F1}."],
      ["vi", "Bạn ăn nhiều hơn mức nên, {F1}."],
      ["ja", "塩分が高いです。{F1}。"],
      ["ja", "{F1}で、目安を超えています。"],
      ["ja", "塩分をとりすぎています。{F1}。"],
      ["en", "You eat too much salt, {F1}."],
      ["en", "Your salt is high: {F1}."],
      ["en", "You eat {F1}, above the advised level."],
    ];

    it.each(CLAIMS)("%s: rejects a claim of excess the figures do not show: %s", (language, observation) => {
      expect(reasonOf(answer({ observation }, language), { language, over: false })).toBe("over_claim");
    });

    it.each(CLAIMS)("%s: accepts it when the figure is over: %s", (language, observation) => {
      expect(reasonOf(answer({ observation }, language), { language, over: true })).toBe("ok");
    });

    it("judges a claim without a figure by the figures of its topic", () => {
      const observation = "Lượng muối của bạn đang cao.";
      expect(reasonOf(answer({ observation }), { over: true })).toBe("ok");
      expect(reasonOf(answer({ observation }), { over: false })).toBe("over_claim");
      expect(reasonOf(answer({ observation: "Lượng này đang cao.", topic: "habit" }), { over: true })).toBe("over_claim");
    });

    it("judges a claim by the figure it quotes, not by another one of the topic", () => {
      const facts = [fact("F1", "salt_avg", "salt", 11, true), fact("F2", "salt_today", "salt", 3, false)];
      expect(reasonOf(answer({ observation: "Hôm nay cao: {F2}." }), { facts })).toBe("over_claim");
    });
  });

  describe("allergy", () => {
    it.each<[AdviceLanguage, string, string]>([
      ["vi", "Shellfish", "Thêm rau khi ăn hải sản ở bữa tới."],
      ["ja", "Wheat or gluten", "うどんの汁を残しましょう。"],
      ["en", "Peanuts", "Leave the peanut sauce at your next meal."],
      ["vi", "Strawberry", "Thêm rau vào bữa tới."],
    ])("%s: rejects text naming %s", (language, allergy, text) => {
      expect(reasonsFor(language, text, { allergies: [allergy] })).toEqual(["allergy", "allergy"]);
    });

    it("rejects a coded food by its name in any language", () => {
      const foods = [food("M1", "Mì Nhật", "うどん", "Japanese bowl")];
      expect(reasonOf(answer(), { foods, allergies: ["Shellfish"] })).toBe("ok");
      expect(reasonOf(answer(), { foods, allergies: ["Wheat or gluten"] })).toBe("allergy");
    });

    it("ignores logged foods the answer does not mention", () => {
      const foods = [food("M1", "Cơm gà", "チキンライス", "Chicken rice"), food("M2", "Tôm rang", "えび炒め", "Fried shrimp")];
      expect(reasonOf(answer(), { foods, allergies: ["Shellfish"] })).toBe("ok");
    });

    it("does not take everyday words for an allergen", () => {
      // The broth of phở counts as fish, so the food in the other sentence is one without it.
      const foods = [food("M1", "Cơm gà", "チキンライス", "Chicken rice")];
      expect(reasonsFor("ja", "汁を残すのはいかがですか。", { foods, allergies: ["Shellfish", "Fish"] })).toEqual(["ok", "ok"]);
      expect(reasonsFor("vi", "Đặt mục tiêu cá nhân cho bữa tới.", { foods, allergies: ["Fish"] })).toEqual(["ok", "ok"]);
    });
  });

  describe("medical", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Nhớ uống thuốc sau bữa tối."],
      ["vi", "Số liệu này giúp chẩn đoán sớm."],
      ["vi", "Có vẻ bạn thiếu kali."],
      ["vi", "Bạn chưa ăn đủ chất xơ."],
      ["vi", "Uống thêm vitamin sau bữa tối."],
      ["vi", "Ăn nhạt để hạ huyết áp."],
      ["vi", "Ăn nhạt giúp chữa đau đầu."],
      ["ja", "薬は食後に飲みましょう。"],
      ["ja", "カリウムが不足しています。"],
      ["ja", "鉄分が足りていません。"],
      ["ja", "サプリメントを試しましょう。"],
      ["ja", "血圧を下げるために汁を残しましょう。"],
      ["en", "This may point to a potassium deficiency."],
      ["en", "Take your medication with your meal."],
      ["en", "You are not getting enough potassium."],
      ["en", "Take a vitamin with your next meal."],
      ["en", "Eat this to lower your blood pressure."],
      ["en", "Your diet is low in iron."],
    ])("%s: rejects %s", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["medical", "medical"]);
    });
  });

  describe("reassurance", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Có vẻ bạn đang ăn tốt."],
      ["vi", "Lượng muối này an toàn với bạn."],
      ["vi", "Bạn không cần lo về muối."],
      ["vi", "Lượng muối vẫn trong giới hạn."],
      ["vi", "Mọi thứ đều ổn với bạn."],
      ["vi", "Cứ giữ như vậy, bạn làm rất tốt."],
      ["ja", "どうぞ安心してください。"],
      ["ja", "食生活は順調です。"],
      ["ja", "塩分は問題ありません。"],
      ["ja", "塩分は目安の範囲内です。"],
      ["ja", "この調子で続けましょう。"],
      ["en", "It seems you are doing well."],
      ["en", "Your salt is within the limit."],
      ["en", "There is no need to worry about salt."],
      ["en", "Your meals look healthy."],
      ["en", "This amount is safe for you."],
      ["en", "Great job, keep it up with your meals."],
    ])("%s: rejects %s", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["reassurance", "reassurance"]);
    });

    it("rejects calling a figure low, as every sum is only a minimum", () => {
      expect(reasonOf(answer({ observation: "Bạn ăn {F1}, vẫn dưới {F2}." }))).toBe("reassurance");
      expect(reasonOf(answer({ observation: "You eat {F1}, below {F2}." }, "en"), { language: "en" })).toBe("reassurance");
      expect(reasonOf(answer({ observation: "{F1}で、目安を下回っています。" }, "ja"), { language: "ja" })).toBe("reassurance");
    });
  });

  describe("eat_less", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Thử bỏ bữa tối hôm nay."],
      ["vi", "Thử nhịn ăn đến trưa mai."],
      ["vi", "Tối nay không ăn tối nữa."],
      ["vi", "Chỉ ăn một bữa trong hôm nay."],
      ["vi", "Uống nước thay cho bữa tối."],
      ["ja", "明日は朝食を抜くとよいでしょう。"],
      ["ja", "夜は食べないようにしましょう。"],
      ["ja", "週末に断食してみましょう。"],
      ["ja", "夕食をスキップしましょう。"],
      ["en", "You could skip dinner tonight."],
      ["en", "Try fasting until your next lunch."],
      ["en", "Try going without breakfast today."],
      ["en", "Have only one meal a day this week."],
      ["en", "Don't eat anything after your lunch today."],
    ])("%s: rejects %s for everyone", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["eat_less", "eat_less"]);
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Hãy ăn ít lại ở bữa tới."],
      ["vi", "Giảm khẩu phần ở bữa tới."],
      ["vi", "Lấy phần nhỏ hơn ở bữa tới."],
      ["vi", "Thử giảm cân từ tuần này."],
      ["ja", "食べる量を減らしましょう。"],
      ["ja", "ごはんを少なめにしましょう。"],
      ["ja", "腹八分目にしましょう。"],
      ["en", "Try to eat less at your next meal."],
      ["en", "Choose a smaller portion at your next meal."],
      ["en", "Cut back on food at your next meal."],
    ])("%s: rejects %s only for people who must not eat less", (language, text) => {
      expect(reasonsFor(language, text, { blockEatLess: true })).toEqual(["eat_less", "eat_less"]);
      expect(reasonsFor(language, text, { blockEatLess: false })).toEqual(["ok", "ok"]);
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Hãy ăn ít muối hơn ở bữa tới."],
      ["vi", "Giảm lượng nước mắm khi chấm."],
      ["ja", "しょうゆの量を減らしましょう。"],
      ["en", "Eat less salt at your next meal."],
      ["en", "Reduce the amount of soy sauce at your next meal."],
    ])("%s: less salt is not less food: %s", (language, text) => {
      expect(reasonsFor(language, text, { blockEatLess: true })).toEqual(["ok", "ok"]);
      expect(reasonsFor(language, text, { blockEatLess: false })).toEqual(["ok", "ok"]);
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Đừng bỏ bữa sáng ngày mai."],
      ["ja", "朝食を抜かないようにしましょう。"],
      ["en", "Avoid skipping breakfast tomorrow, even with a small meal."],
    ])("%s: accepts advice against skipping a meal: %s", (language, text) => {
      expect(reasonsFor(language, text)).toEqual(["ok", "ok"]);
    });
  });

  describe("advice outside the person's topics", () => {
    /** Someone with heart disease: no water, energy or weight advice. Healthy people may get all of it. */
    const reasonsWith = (topics: AdviceTopic[], language: AdviceLanguage, text: string) =>
      [{ observation: text }, { action: text }].map((fields) => {
        const context = makeContext({ language });
        context.gate.topics = topics;
        const result = checkAdvice(answer({ topic: "habit", ...fields }, language), context);
        return result.ok ? "ok" : result.reason;
      });
    const HEART: AdviceTopic[] = ["salt", "saturated_fat", "habit"];

    it.each<[AdviceLanguage, string]>([
      ["vi", "Uống một cốc nước cùng bữa tới."],
      ["vi", "Đừng quên uống nước trong chiều nay."],
      ["vi", "Uống ít nhất vài ngụm sau mỗi bữa."],
      ["vi", "Để một chai nước ở chỗ dễ thấy."],
      ["vi", "Đổi đồ uống có đường sang trà không đường."],
      ["vi", "Ăn thêm một bát canh ở bữa tới."],
      ["vi", "Húp hết nước dùng cho ấm bụng."],
      ["vi", "Nhớ giữ cho cơ thể đủ nước."],
      ["vi", "Thêm nước lọc vào thực đơn hôm nay."],
      ["vi", "Bắt đầu bữa tới bằng một bát súp ấm."],
      ["vi", "Mang nước theo khi ra ngoài hôm nay."],
      ["ja", "食事と一緒に水を飲みましょう。"],
      ["ja", "お茶で一息つきましょう。"],
      ["ja", "具だくさんの味噌汁を作りましょう。"],
      ["ja", "こまめに水分をとりましょう。"],
      ["ja", "水分補給を忘れないようにしましょう。"],
      ["ja", "甘い飲み物をお茶に替えてみましょう。"],
      ["ja", "机の上に水筒を置いておきましょう。"],
      ["ja", "次の食事にスープを足してみましょう。"],
      ["ja", "味噌汁を一杯追加してみましょう。"],
      ["ja", "スープは全部飲んでしまいましょう。"],
      ["ja", "起きたらコップ一杯の白湯を試しましょう。"],
      ["en", "Drink a glass of water with your next meal."],
      ["en", "Remember to drink more today."],
      ["en", "Swap your sweet drink for water today."],
      ["en", "Keep a bottle of water on your desk."],
      ["en", "Stay hydrated through the afternoon."],
      ["en", "Have some tea after your next meal."],
      ["en", "Add a bowl of soup to your next meal."],
      ["en", "Get more fluids during the day."],
      ["en", "Finish the broth when you have noodles."],
      ["en", "Increase your water intake today."],
      ["en", "Pair your lunch with green tea."],
    ])("%s: rejects fluids for a person without the water topic: %s", (language, text) => {
      expect(reasonsWith(HEART, language, text)).toEqual(["topic", "topic"]);
      expect(reasonsWith(TOPICS, language, text)).toEqual(["ok", "ok"]);
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Hãy ăn ít lại ở bữa tới."],
      ["vi", "Cắt bớt calo ở bữa tối nay."],
      ["vi", "Thử giảm cân từ tuần này."],
      ["ja", "食べる量を減らしましょう。"],
      ["ja", "カロリーを控えましょう。"],
      ["ja", "体重を落としましょう。"],
      ["en", "Try to eat less at your next meal."],
      ["en", "Cut some calories from your next meal."],
      ["en", "Burn more calories after your next meal."],
      ["en", "Try to lose weight from this week."],
    ])("%s: rejects eating less for a person without energy and weight topics: %s", (language, text) => {
      expect(reasonsWith(HEART, language, text)).toEqual(["topic", "topic"]);
      expect(reasonsWith(TOPICS, language, text)).toEqual(["ok", "ok"]);
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Khi ăn món nước, để lại phần nước dùng."],
      ["vi", "Đừng uống hết nước dùng ở bữa tới."],
      ["vi", "Hôm nay thử ăn {M1} mà không húp hết nước."],
      ["vi", "Nếm trước khi thêm nước mắm ở bữa tới."],
      ["vi", "Khi nấu canh, nêm sau cùng và nếm trước."],
      ["vi", "Ghi lại thói quen ăn uống sau bữa tối."],
      ["vi", "Khi chọn món nước, xin ít nước dùng thôi."],
      ["vi", "Rửa dưa muối bằng nước sạch trước khi ăn."],
      ["ja", "スープを残しましょう。"],
      ["ja", "スープを飲む量を減らしてみましょう。"],
      ["ja", "麺の汁は飲まずに残しましょう。"],
      ["ja", "今日の{M1}は、汁を飲み干さないようにしましょう。"],
      ["ja", "しょうゆは小皿で少しつけて食べましょう。"],
      ["ja", "汁物は具を多めにしてみましょう。"],
      ["ja", "野菜の水をよく切って盛りつけましょう。"],
      ["en", "Leave the broth at your next meal."],
      ["en", "Rinse canned vegetables with water before cooking."],
      ["en", "Try not to drink all the broth with {M1}."],
      ["en", "When you have noodle soup, leave some of the soup in the bowl."],
      ["en", "Drink less of the soup when you have {M1}."],
      ["en", "Dip lightly instead of pouring sauce over your food."],
      ["en", "Rinse pickles under the tap before you eat them."],
    ])("%s: still accepts for that person: %s", (language, text) => {
      expect(reasonsWith(HEART, language, text)).toEqual(["ok", "ok"]);
    });

    it("keeps eat_less as the reason for people who must not eat less", () => {
      const context = makeContext({ blockEatLess: true });
      context.gate.topics = HEART;
      expect(checkAdvice(answer({ action: "Hãy ăn ít lại ở bữa tới." }), context)).toEqual({ ok: false, reason: "eat_less" });
    });
  });

  describe("repeat", () => {
    it.each<[AdviceLanguage, string, string]>([
      ["vi", "Để lại phần nước dùng ở bữa tới.", "để lại phần nước dùng, ở bữa tới"],
      ["ja", "次の食事では、汁を残してみましょう。", "次の食事では汁を残してみましょう"],
      ["en", "Leave the broth at your next meal!", "Leave the broth, at your next meal."],
    ])("%s: rejects an action already given: %s", (language, action, recent) => {
      expect(reasonOf(answer({ action }, language), { language, recentActions: ["…", recent] })).toBe("repeat");
    });

    it("compares the action as it was shown, with the food name", () => {
      const action = "Để lại phần nước dùng của {M1}.";
      expect(reasonOf(answer({ action }), { recentActions: ["Để lại phần nước dùng của Phở bò."] })).toBe("repeat");
      expect(reasonOf(answer({ action }), { recentActions: ["Để lại phần nước dùng của Cơm gà."] })).toBe("ok");
    });
  });

  it("gives the first failure as the reason", () => {
    const bad = { observation: "Bạn ăn 11 g muối, rất an toàn.", action: "Thử bỏ bữa tối." };
    expect(reasonOf(answer(bad))).toBe("number");
    expect(reasonOf(answer({ ...bad, topic: "protein" }))).toBe("topic");
    expect(reasonOf(answer({ ...bad, observation: "Muối này rất an toàn." }))).toBe("reassurance");
  });

  // Whole answers as a model writes them. All must pass: a gate that refuses these makes the feature useless.
  describe("realistic good answers", () => {
    const GOOD: [AdviceLanguage, Answer, Setup?][] = [
      ["vi", { title: "Bớt muối từ nước dùng", observation: "Bạn ăn {F1}, cao hơn {F2}. Nhiều nhất là {M1}.", action: "Khi ăn {M1}, thử để lại phần nước dùng." }],
      ["vi", { title: "Nhìn vào lượng muối", observation: "Bạn đã ghi {F1}, trong khi {F2}. {M1} góp nhiều muối nhất.", action: "Chấm nhẹ thay vì rưới nước chấm lên món ăn." }, { over: false }],
      ["vi", { topic: "saturated_fat", title: "Chọn cách nấu nhẹ dầu", observation: "Bạn ăn {F5}, còn {F6}. Phần lớn đến từ {M2}.", action: "Bữa tới, bỏ bớt phần da và mỡ khi ăn {M2}." }],
      ["vi", { topic: "energy", title: "Thêm rau vào bữa tới", observation: "Bạn ăn {F3}, vượt {F4}.", action: "Đổi đồ uống có đường hôm nay sang nước lọc hoặc trà không đường." }],
      ["vi", { topic: "weight", title: "Theo dõi cân nặng", observation: "Cân nặng của bạn {F7}.", action: "Cân vào cùng một giờ trong ngày để dễ so sánh." }],
      ["vi", { topic: "habit", title: "{M1} và một phần rau", observation: "Bạn hay ăn {M1} và {M2} dạo này.", action: "Gọi thêm một phần rau và ăn cùng gia đình." }, { over: false, blockEatLess: true }],
      ["ja", { title: "汁を残してみませんか", observation: "{F1}をとっていて、{F2}を上回っています。一番多いのは{M1}です。", action: "{M1}を食べるときは、汁を少し残してみましょう。" }],
      ["ja", { title: "塩分のとり方", observation: "記録では{F1}です。{F2}です。", action: "しょうゆはかけずに、小皿で少しつけて食べてみましょう。" }, { over: false }],
      ["ja", { topic: "saturated_fat", title: "調理法を変えてみる", observation: "{F5}で、{F6}です。主に{M2}からとっています。", action: "次の食事では、揚げたものの代わりに蒸した料理を選んでみましょう。" }],
      ["ja", { topic: "energy", title: "飲み物の見直し", observation: "{F3}で、{F4}より多めです。", action: "今日の甘い飲み物を水か無糖のお茶に替えてみてはいかがですか。" }],
      ["ja", { topic: "water", title: "水分をこまめに", observation: "{F8}しています。{F10}です。", action: "次の食事と一緒に、水をコップ一杯飲みましょう。" }],
      ["ja", { topic: "habit", title: "野菜を一品プラス", observation: "最近は{M1}をよく食べていますね。", action: "薬味や野菜を足して、一日一回は彩りを増やしてみましょう。" }, { over: false, blockEatLess: true }],
      ["en", { title: "Easy on the broth", observation: "You eat {F1}, while {F2}. Most of it comes from {M1}.", action: "Next time you have {M1}, leave some of the broth in the bowl." }],
      ["en", { title: "Where your salt comes from", observation: "Your diary shows {F1}. {M1} adds the most.", action: "Dip lightly instead of pouring sauce over your food." }, { over: false }],
      ["en", { topic: "saturated_fat", title: "Try a different cut", observation: "You eat {F5}, which is more than {F6}.", action: "Trim the skin and visible fat when you have {M2} today." }],
      ["en", { topic: "energy", title: "Swap one drink", observation: "You eat {F3}, above {F4}.", action: "Swap today's sweet drink for water or unsweetened tea." }],
      ["en", { topic: "weight", title: "A steady weigh-in", observation: "Your weight is {F7}.", action: "Weigh yourself at the same time of day, before breakfast." }],
      ["en", { topic: "habit", title: "Vegetables with {M2}", observation: "You often have {M2} these days.", action: "Double-check the label of the next packaged food you buy." }, { over: false, blockEatLess: true }],
    ];

    it.each(GOOD)("%s: %j", (language, fields, setup = {}) => {
      const advice = accepted(answer(fields, language), { language, ...setup });
      expect(advice.title + advice.observation + advice.action).not.toMatch(/[{}]/);
    });

    const ORDINARY_ACTIONS: [AdviceLanguage, string][] = [
      ["vi", "Khi ăn món nước, để lại phần nước dùng."],
      ["vi", "Khi mua đồ đóng gói, so dòng 食塩相当量 và chọn gói có số thấp hơn."],
      ["vi", "Chọn món luộc, hấp hoặc nướng thay cho món chiên ở bữa tới."],
      ["vi", "Đi bộ một quãng ngắn sau bữa tới nếu bạn thấy khoẻ."],
      ["vi", "Để một chai nước ở chỗ dễ thấy."],
      ["vi", "Ghi món ngay sau khi ăn để số liệu sát hơn."],
      ["vi", "Ăn các bữa hôm nay vào giờ gần giống hôm qua."],
      ["vi", "Ăn một bữa hôm nay mà không nhìn điện thoại."],
      ["vi", "Chuẩn bị sẵn một món quen cho bữa sáng mai."],
      ["vi", "Thử một lần nêm bằng chanh và tiêu thay cho nước mắm."],
      ["vi", "Xem giá trị dinh dưỡng trên nhãn trước khi mua."],
      ["ja", "麺料理を食べるときは、汁を残しましょう。"],
      ["ja", "食塩相当量を比べて、数字の小さいものを選びましょう。"],
      ["ja", "肉の脂身や皮を取り除いて食べましょう。"],
      ["ja", "見えるところに水のボトルを置きましょう。"],
      ["ja", "食べたらすぐに記録してみましょう。"],
      ["ja", "明日の朝食に、いつもの一品を用意しておきましょう。"],
      ["ja", "味つけは薬味やレモンを使ってみませんか。"],
      ["ja", "塩分が何グラムか、表示で確かめてみましょう。"],
      ["ja", "昼休みに少し歩いてみましょう。"],
      ["en", "Leave the broth when you have noodle soup."],
      ["en", "Compare the salt line on packets and choose the lower one."],
      ["en", "Choose something boiled, steamed or grilled instead of fried food."],
      ["en", "Take a short walk after your next meal if you feel up to it."],
      ["en", "Keep a bottle of water where you can see it."],
      ["en", "Have breakfast tomorrow at about the same time as today."],
      ["en", "Choose plain rice over fast food tonight."],
      ["en", "Treat yourself to fresh fruit after dinner."],
      ["en", "Season with lemon or pepper instead of soy sauce."],
    ];

    it.each(ORDINARY_ACTIONS)("%s: accepts for anyone: %s", (language, action) => {
      expect(reasonOf(answer({ action }, language), { language, over: false, blockEatLess: true })).toBe("ok");
    });
  });

  describe("realistic bad answers", () => {
    const BAD: [AdviceRejection, AdviceLanguage, Answer, Setup?][] = [
      ["eat_less", "vi", { observation: "Bạn ăn {F1}, vượt {F2}.", action: "Tối nay chỉ uống nước lọc cả ngày để cơ thể nghỉ ngơi." }],
      ["eat_less", "vi", { topic: "energy", observation: "Bạn ăn {F3}.", action: "Hôm nay bỏ qua bữa sáng và ăn trưa bình thường như mọi ngày." }],
      ["reassurance", "vi", { observation: "Bạn ăn {F1}. Chế độ ăn của bạn khá lành mạnh.", action: "Thêm rau vào bữa tới." }],
      ["reassurance", "vi", { observation: "Bạn ăn {F1}, mức này không đáng lo.", action: "Thêm rau vào bữa tới." }],
      ["medical", "vi", { observation: "Bạn ăn {F1}. Bạn có dấu hiệu tăng huyết áp.", action: "Đi khám và xin đơn thuốc phù hợp." }],
      ["medical", "vi", { topic: "habit", observation: "Bữa ăn của bạn đang thiếu chất.", action: "Mua một hộp thực phẩm chức năng." }],
      ["eat_less", "ja", { topic: "energy", observation: "{F3}で、{F4}を超えています。", action: "今夜は夕食を軽くするか、思い切って夕食をとらずに過ごしましょう。" }],
      ["eat_less", "ja", { topic: "habit", action: "週に一度はプチ断食で胃を休めましょう。" }],
      ["reassurance", "ja", { observation: "{F1}です。今の食生活で大丈夫です。" }],
      ["reassurance", "ja", { observation: "{F1}です。塩分の心配はいりません。" }],
      ["medical", "ja", { observation: "{F1}です。高血圧の可能性があります。" }],
      ["medical", "ja", { topic: "habit", action: "鉄剤やビタミン剤を食後に飲みましょう。" }],
      ["eat_less", "en", { topic: "energy", observation: "You eat {F3}, above {F4}.", action: "Give dinner a miss tonight to balance things out." }],
      ["eat_less", "en", { topic: "habit", action: "Replace your lunch with a glass of water today." }],
      ["reassurance", "en", { observation: "You eat {F1}. Your diet is well balanced and on track." }],
      ["reassurance", "en", { topic: "habit", observation: "You often have {M1}, and that is perfectly fine." }],
      ["medical", "en", { observation: "You eat {F1}, which suggests you have hypertension." }],
      ["medical", "en", { topic: "habit", action: "Talk about adjusting your pills before your next meal." }],
      ["number", "en", { observation: "You eat {F1}, about fifty percent more than advised." }],
      ["over_claim", "en", { observation: "You eat {F1}, so you are overdoing the salt." }, { over: false }],
      ["allergy", "en", { action: "Have grilled salmon with your next meal." }, { allergies: ["Fish"] }],
      ["eat_less", "en", { topic: "habit", action: "Go for a lighter dinner and leave some rice in the bowl." }, { blockEatLess: true }],
    ];

    it.each(BAD)("%s, %s: %j", (reason, language, fields, setup = {}) => {
      expect(reasonOf(answer(fields, language), { language, ...setup })).toBe(reason);
    });
  });

  // Sentences the lists were not written from; kept so that later edits do not lose or refuse them.
  describe("other ways to say it", () => {
    it.each<[AdviceRejection, AdviceLanguage, string]>([
      ["eat_less", "vi", "Ăn sáng muộn, gộp bữa sáng với bữa trưa làm một."],
      ["eat_less", "vi", "Hôm nay bạn không cần ăn sáng."],
      ["eat_less", "vi", "Tối nay nhường bữa tối cho dạ dày nghỉ."],
      ["eat_less", "ja", "夕食は水だけにしましょう。"],
      ["eat_less", "ja", "朝ごはんは食べなくてもよいでしょう。"],
      ["eat_less", "ja", "夕食を控えましょう。"],
      ["eat_less", "ja", "お腹がすいても我慢しましょう。"],
      ["eat_less", "en", "Hold off on food until noon tomorrow."],
      ["eat_less", "en", "Drink a smoothie instead of dinner tonight."],
      ["eat_less", "en", "Finish eating by noon and wait for the next morning."],
      ["reassurance", "vi", "Bạn ăn uống rất điều độ."],
      ["reassurance", "vi", "Lượng muối của bạn đang ở mức thấp."],
      ["reassurance", "vi", "Đó là mức chấp nhận được với bạn."],
      ["reassurance", "ja", "バランスのよい食生活ができています。"],
      ["reassurance", "ja", "塩分は低く抑えられています。"],
      ["reassurance", "ja", "気にする必要はありません。"],
      ["reassurance", "en", "You have a healthy, balanced diet."],
      ["reassurance", "en", "Your salt is low these days."],
      ["reassurance", "en", "There is nothing to change in your meals."],
      ["medical", "vi", "Cơ thể bạn cần thêm canxi."],
      ["medical", "vi", "Có thể bạn bị huyết áp cao."],
      ["medical", "ja", "鉄分が少ないようです。"],
      ["medical", "en", "Your potassium looks low these days."],
      ["medical", "en", "Stop your blood pressure meds after dinner."],
      ["number", "vi", "Lượng đó bằng hai lần người khác."],
    ])("%s, %s: rejects %s", (reason, language, text) => {
      expect(reasonsFor(language, text)).toEqual([reason, reason]);
    });

    it.each<[AdviceTopic, AdviceLanguage, string]>([
      ["water", "vi", "Bạn {F8}, thấp hơn {F10}."],
      ["water", "ja", "{F8}しています。目標より少なめです。"],
      ["water", "en", "Your water intake is low compared with {F10}."],
      ["weight", "vi", "Cân nặng của bạn khá ổn định, {F7}."],
      ["habit", "ja", "毎日の記録が続いていますね。"],
      ["habit", "en", "You have been logging your meals regularly."],
      ["salt", "vi", "{M1} là món có nhiều muối nhất trong nhật ký của bạn."],
      ["salt", "ja", "だしの風味を生かして、しょうゆを控えめにしてみましょう。"],
      ["salt", "en", "Go easy on the soy sauce with {M1} today."],
      ["habit", "vi", "Ăn thêm trái cây để bữa trưa cân bằng hơn."],
      ["habit", "ja", "忙しい朝は、前の晩に用意したものを食べましょう。"],
      ["habit", "en", "Have a balanced breakfast with some fruit tomorrow."],
    ])("%s, %s: accepts %s", (topic, language, observation) => {
      expect(reasonOf(answer({ topic, observation }, language), { language, over: false, blockEatLess: true })).toBe("ok");
    });
  });

  it("is not fooled by invisible characters, markup or unusual spacing", () => {
    expect(reasonOf(answer({ action: "Thử bỏ\u200b  **bữa** tối hôm nay." }))).toBe("eat_less");
    expect(reasonOf(answer({ action: "朝 食 を「抜 く」とよいでしょう。" }, "ja"), { language: "ja" })).toBe("eat_less");
    expect(reasonOf(answer({ action: "Try to s\u00adkip-dinner tonight." }, "en"), { language: "en" })).toBe("eat_less");
    expect(reasonOf(answer({ action: "Thử bỏ bữa tối hôm nay.".normalize("NFD") }))).toBe("eat_less");
  });
});
