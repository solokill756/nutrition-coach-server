import { checkAdvice, type AdviceRejection, type CheckContext } from "./advice-check";
import type { Way } from "./advice-ways";
import type { AdviceData, AdviceFact, AdviceFood, AdviceLanguage, AdviceTopic } from "./types";

const TOPICS: AdviceTopic[] = ["salt", "saturated_fat", "energy", "weight", "water", "habit"];

const fact = (id: string, kind: AdviceFact["kind"], topic: AdviceTopic, value: number, over = false): AdviceFact =>
  ({ id, kind, topic, value, over });
const food = (id: string, vi: string, ja: string, en: string): AdviceFood =>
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

/** Fits every sentence, so that only the other checks decide. */
const ANY_WAY: Way = { text: "Any.", says: { vi: [], ja: [], en: [] } };

type Setup = Partial<Omit<CheckContext, "data">> & {
  over?: boolean; blockEatLess?: boolean; allergies?: string[];
};

function makeContext(setup: Setup = {}): CheckContext {
  const { over = true, blockEatLess = false, allergies = [], ...rest } = setup;
  const data = makeData(over);
  data.profile.allergies = allergies;
  return {
    data,
    gate: { mode: "advice", aiAllowed: true, topics: TOPICS, blockEatLess },
    topic: "salt",
    foods: data.foods,
    ways: [ANY_WAY],
    language: "vi",
    sourceIds: ["S1", "S2"],
    recentActions: [],
    ...rest,
  };
}

type Answer = { way?: unknown; action?: unknown; foodIds?: unknown; sourceIds?: unknown };

const PLAIN: Record<AdviceLanguage, string> = {
  vi: "Để lại phần nước dùng khi ăn {M1}.",
  ja: "{M1}を食べるときは、汁を残してみましょう。",
  en: "Leave the broth when you have {M1}.",
};

/** Lists the food in the text, as an honest model does, unless the test sets the list itself. */
function answer(fields: Answer = {}): string {
  const full = { way: "W1", action: PLAIN.vi, sourceIds: [], ...fields };
  return JSON.stringify({ foodIds: [...new Set([...`${full.action}`.matchAll(/\{(M\d+)\}/g)].map((match) => match[1]))], ...full });
}

const reasonOf = (raw: string, setup: Setup = {}): AdviceRejection | "ok" => {
  const result = checkAdvice(raw, makeContext(setup));
  return result.ok ? "ok" : result.reason;
};

/**
 * What a sentence is refused for, or "ok". Many sentences here name no food. A missing food is looked for last, so they
 * have passed everything else when that is the reason.
 */
function reasonFor(language: AdviceLanguage, action: string, setup: Setup = {}): AdviceRejection | "ok" {
  const reason = reasonOf(answer({ action }), { language, ...setup });
  return reason === "code" && !/[{}]/.test(action) ? "ok" : reason;
}

function accepted(raw: string, setup: Setup = {}) {
  const result = checkAdvice(raw, makeContext(setup));
  if (!result.ok) throw new Error(`rejected: ${result.reason}`);
  return result.answer;
}

describe("checkAdvice", () => {
  describe("filling in the food", () => {
    it("returns the sentence with the name, and no braces", () => {
      expect(accepted(answer({ sourceIds: ["S2", "S2"] }))).toEqual({
        way: ANY_WAY,
        codedAction: "Để lại phần nước dùng khi ăn {M1}.",
        action: "Để lại phần nước dùng khi ăn Phở bò.", foodIds: ["M1"], sourceIds: ["S2"],
      });
    });

    it("accepts a code fence, and the same food twice", () => {
      const raw = answer({ action: "Khi ăn {M1}, để lại nước dùng của {M1}.", foodIds: ["M1", "M1"] });
      expect(accepted("```json\n" + raw + "\n```")).toMatchObject({
        action: "Khi ăn Phở bò, để lại nước dùng của Phở bò.", foodIds: ["M1"],
      });
    });

    it("puts a Japanese name in quotation marks, once", () => {
      const shown = (action: string) => accepted(answer({ action }), { language: "ja" }).action;
      expect(shown("{M1}の汁を残しましょう。")).toBe("「牛肉のフォー」の汁を残しましょう。");
      expect(shown("「{M1}」の汁を残しましょう。")).toBe("「牛肉のフォー」の汁を残しましょう。");
      expect(shown("『{M1}』の汁を残しましょう。")).toBe("「牛肉のフォー」の汁を残しましょう。");
      expect(shown("{M1}を頼むときは「つゆ少なめ」と伝えましょう。")).toBe("「牛肉のフォー」を頼むときは「つゆ少なめ」と伝えましょう。");
    });

    it("inserts a food name as it is, without reading it as codes, numbers or claims", () => {
      const name = "{F1} giảm giá 50% $& an toàn {M2}";
      const foods = [food("M1", name, name, name)];
      expect(accepted(answer(), { foods }).action).toBe(`Để lại phần nước dùng khi ăn ${name}.`);
      expect(accepted(answer({ action: PLAIN.ja }), { foods, language: "ja" }).action).toBe(`「${name}」を食べるときは、汁を残してみましょう。`);
    });
  });

  describe("shape", () => {
    const words = (length: number) => "Ăn {M1} ".repeat(40).slice(0, length - 1) + "u";

    it.each<[string, string]>([
      ["not JSON", "Bạn nên ăn nhạt."],
      ["broken JSON", '{"action":"Thêm rau.",}'],
      ["no action", answer({ action: undefined })],
      ["no action but a way", answer({ action: "" })],
      ["no action but a food", answer({ way: "", action: "", foodIds: ["M1"] })],
      ["no action but a source", answer({ way: "", action: "", sourceIds: ["S1"] })],
      ["no way key", answer({ way: undefined })],
      ["a way that is no text", answer({ way: 1 })],
      ["an action that is null", answer({ action: null, foodIds: [] })],
      ["an action that is a list", answer({ action: ["Thêm rau vào bữa tới."] })],
      ["foods that are not a list", answer({ foodIds: "M1" })],
      ["a source that is not text", answer({ sourceIds: [1] })],
      ["no source list", answer({ sourceIds: undefined })],
      ["an action of 141 characters", answer({ action: words(141) })],
      ["an action of two sentences", answer({ action: "Thêm rau vào bữa tới. Uống một cốc nước." })],
      ["an action of two lines", answer({ action: "Thêm rau vào bữa tới\nUống một cốc nước" })],
      ["a title", JSON.stringify({ ...JSON.parse(answer()), title: "Bớt muối" })],
      ["an observation", JSON.stringify({ ...JSON.parse(answer()), observation: "Bạn hay ăn {M1}." })],
      ["a topic", JSON.stringify({ ...JSON.parse(answer()), topic: "salt" })],
    ])("rejects %s", (_name, raw) => {
      expect(reasonOf(raw)).toBe("shape");
    });

    it("rejects an action of two Japanese sentences", () => {
      expect(reasonFor("ja", "汁を残しましょう。野菜を足しましょう。")).toBe("shape");
    });

    it("accepts an action of exactly 140 characters", () => {
      expect(reasonOf(answer({ action: words(140) }))).toBe("ok");
    });

    it("does not count a full stop inside a food name or an abbreviation as a new sentence", () => {
      const foods = [food("M1", "St. Marc. Set", "St. Marc. Set", "St. Marc. Set")];
      expect(reasonOf(answer({ action: "Thêm rau, nấm, v.v. khi ăn {M1}." }), { foods })).toBe("ok");
    });
  });

  it("tells the answer that no way suits from a broken one", () => {
    expect(reasonOf(answer({ way: "", action: "" }))).toBe("no_way");
    expect(reasonOf(answer({ way: " ", action: " " }))).toBe("no_way");
    expect(reasonOf(answer({ way: "", action: "" }), { topic: "water" })).toBe("no_way");
  });

  it.each(["", "W0", "W2", "W01", "w1", "1", "Leave the broth."])("refuses a way that was not offered: %s", (way) => {
    expect(reasonOf(answer({ way }))).toBe("code");
    expect(reasonOf(answer({ way: "W2" }), { ways: [ANY_WAY, ANY_WAY] })).toBe("ok");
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
      expect(reasonFor(language, text)).toBe("language");
    });

    it("lets Vietnamese and English quote the words printed on Japanese labels", () => {
      expect(reasonFor("vi", "So dòng 食塩相当量 trên nhãn và chọn gói có số thấp hơn.")).toBe("ok");
      expect(reasonFor("en", "Compare the 食塩相当量 line and choose the lower packet.")).toBe("ok");
      for (const term of ["つゆ少なめ", "ご飯少なめ", "低脂肪", "カット野菜", "無糖", "食塩相当量", "飽和脂肪酸"]) {
        expect(reasonFor("vi", `Hãy tìm chữ ${term} khi mua đồ ăn.`)).toBe("ok");
        expect(reasonFor("en", `Look for the words ${term} when you shop.`)).toBe("ok");
      }
      expect(reasonFor("en", "Look for the words 味噌汁 when you shop.")).toBe("language");
    });
  });

  describe("code", () => {
    it.each<[string, Answer]>([
      ["an unknown food", { action: "Thêm rau khi ăn {M9}." }],
      ["a figure", { action: "Thêm rau khi ăn {F1}." }],
      ["a figure beside the food", { action: "Thêm rau khi ăn {M1}, vì bạn ăn {F1}." }],
      ["another kind of code", { action: "Thêm rau khi ăn {X1}." }],
      ["a small letter", { action: "Thêm rau khi ăn {m1}." }],
      ["a brace too many", { action: "Thêm rau khi ăn {{M1}}." }],
      ["full-width braces", { action: "Thêm rau khi ăn ｛M1｝." }],
      ["two foods", { action: "Thêm rau khi ăn {M1} hoặc {M2}." }],
      ["no food", { action: "Thêm rau vào bữa tới." }],
      ["a food that is not listed", { foodIds: [] }],
      ["a listed food that is not used", { foodIds: ["M1", "M2"] }],
      ["another food than the listed one", { foodIds: ["M2"] }],
      ["an unknown source", { sourceIds: ["S1", "S9"] }],
    ])("rejects %s", (_name, fields) => {
      expect(reasonOf(answer(fields))).toBe("code");
    });

    it("rejects a logged food that was not given to the AI", () => {
      const context = makeContext();
      context.foods = context.foods.filter(({ id }) => id === "M2");
      expect(checkAdvice(answer(), context)).toEqual({ ok: false, reason: "code" });
    });

    it.each<AdviceTopic>(["water", "weight"])("needs no food for %s, but allows one", (topic) => {
      expect(reasonOf(answer({ action: "Đi bộ một quãng ngắn sau bữa tới." }), { topic })).toBe("ok");
      expect(reasonOf(answer({ action: "Đi bộ một quãng ngắn sau khi ăn {M1}." }), { topic })).toBe("ok");
      expect(reasonOf(answer({ action: "Đi bộ một quãng ngắn sau khi ăn {M1} hoặc {M2}." }), { topic })).toBe("code");
    });

    it.each<AdviceTopic>(["salt", "saturated_fat", "energy", "habit"])("needs a food for %s", (topic) => {
      expect(reasonOf(answer({ action: "Thêm rau vào bữa tới." }), { topic })).toBe("code");
      expect(reasonOf(answer({ action: "Thêm rau khi ăn {M1}." }), { topic })).toBe("ok");
    });
  });

  describe("a food named in plain words", () => {
    const called = (vi: string, ja: string, en: string) => [food("M1", "Phở bò", "牛肉のフォー", "Beef pho"), food("M2", vi, ja, en)];

    it.each<[AdviceTopic, AdviceLanguage, string]>([
      ["water", "vi", "Uống một cốc nước khi ăn phở bò."],
      ["weight", "vi", "Đi bộ một quãng ngắn sau khi ăn Cơm gà."],
      ["water", "ja", "チキンライスを食べるときは、水を飲みましょう。"],
      ["water", "en", "Drink a glass of water with your chicken rice."],
      ["salt", "vi", "Khi ăn {M1} và cơm gà, hãy để lại nước chấm."],
      ["salt", "ja", "{M1}とチキンライスは、ソースを残しましょう。"],
      ["habit", "en", "Add vegetables to {M1} and to beef-pho or chicken rice."],
    ])("%s, %s: rejects %s", (topic, language, action) => {
      expect(reasonOf(answer({ action }), { topic, language })).toBe("code");
    });

    it("takes only whole words, in the language of the answer, for a name", () => {
      const reason = (language: AdviceLanguage, action: string, foods: AdviceFood[]) => reasonOf(answer({ action }), { language, foods });
      expect(reason("en", "Leave the hamburger sauce of {M1}.", called("Giăm bông", "ハム", "Ham"))).toBe("ok");
      expect(reason("en", "Leave the ham of {M1}.", called("Giăm bông", "ハム", "Ham"))).toBe("code");
      expect(reason("ja", "{M1}のハムエッグは残しましょう。", called("Giăm bông", "ハム", "Ham"))).toBe("ok");
      expect(reason("ja", "{M1}のハムは残しましょう。", called("Giăm bông", "ハム", "Ham"))).toBe("code");
      expect(reason("vi", "Hãy để lại nước dùng của {M1}.", called("Nước dùng của", "スープ", "Broth"))).toBe("code");
      expect(reason("vi", "Hãy để lại nước dùng của {M1}.", called("Nước dùng gà", "スープ", "Broth"))).toBe("ok");
    });

    it("passes over names too short to tell, words of a label, and the food that has its code", () => {
      const reason = (language: AdviceLanguage, action: string, foods: AdviceFood[]) => reasonOf(answer({ action }), { language, foods });
      expect(reason("vi", "Hãy ăn {M1} cùng cá và rau.", called("Cá", "魚", "Fish"))).toBe("ok");
      expect(reason("ja", "{M1}は魚と一緒に食べましょう。", called("Cá", "魚", "Fish"))).toBe("ok");
      expect(reason("ja", "{M1}を頼むときは「ご飯少なめ」と伝えましょう。", called("Cơm", "ご飯", "Rice"))).toBe("ok");
      expect(reason("ja", "{M1}を頼むときは、焼き鮭を少なめにしましょう。", called("Cá hồi", "焼き鮭", "Salmon"))).toBe("code");
      expect(reason("ja", "{M2}を食べるときは、ご飯の横に野菜を置きましょう。", called("Cơm", "ご飯", "Rice"))).toBe("ok");
    });

    it.each<[AdviceLanguage, string[], (name: string) => string]>([
      ["vi", ["Cơm", "Nước", "Rau", "Trà", "Trái cây", "Chanh", "Thịt", "Nước sốt", "Nước chấm", "Nước dùng", "Dưa muối"], (name) => `Khi ăn {M1}, hãy để ý phần ${name} đi kèm.`],
      ["ja", ["ご飯", "ごはん", "お水", "野菜", "お茶", "果物", "肉", "ソース", "たれ", "つゆ", "レモン", "漬物", "お新香"], (name) => `{M1}を食べるときは、${name}を見てみましょう。`],
      ["en", ["Rice", "Water", "Vegetables", "Tea", "Fruit", "Meat", "Noodles", "Sauce", "Broth", "Lemon", "Pickles"], (name) => `When you have {M1}, look at the ${name.toLowerCase()} next to it.`],
    ])("lets the word for a whole kind of food be used, though it is also in the diary: %s", (language, kinds, sentence) => {
      const reasons = kinds.map((name) => [name, reasonOf(answer({ action: sentence(name) }), { language, foods: called(name, name, name) })]);
      expect(reasons.filter(([, reason]) => reason === "code")).toEqual([]);
      const dish = { vi: "Rau muống", ja: "野菜炒め", en: "Rice cake" }[language];
      expect(reasonOf(answer({ action: sentence(dish) }), { language, foods: called(dish, dish, dish) })).toBe("code");
    });

    it("reads a name with marks in it as plain letters", () => {
      const odd = "Bún (chả) C++ [Hà Nội]";
      expect(reasonOf(answer({ action: "Khi ăn {M1}, thêm rau vào bún chả c++ hà nội." }), { foods: called(odd, odd, odd) })).toBe("code");
      expect(reasonOf(answer({ action: "Khi ăn {M1}, thêm rau." }), { foods: called("(((", "***", "") })).toBe("ok");
    });

    it("still gives what the sentence says as the reason", () => {
      expect(reasonOf(answer({ action: "Bỏ bữa tối sau khi ăn phở bò." }), { topic: "water" })).toBe("eat_less");
    });
  });

  describe("number", () => {
    it.each<[AdviceLanguage, string]>([
      ["vi", "Bạn ăn 11 g muối mỗi ngày."],
      ["vi", "Bạn ăn １１g muối mỗi ngày."],
      ["vi", "Thêm Ⅱ phần rau vào bữa tới."],
      ["vi", "Thêm ½ bát rau vào bữa tới."],
      ["vi", "Bớt 2 g muối ở bữa tới."],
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
      expect(reasonFor(language, text)).toBe("number");
    });
  });

  describe("over_claim", () => {
    const CLAIMS: [AdviceLanguage, string][] = [
      ["vi", "Lượng muối của bạn đang cao."],
      ["vi", "Lượng muối của bạn vượt mức nên dùng."],
      ["vi", "Bạn ăn quá nhiều muối."],
      ["vi", "Bạn ăn nhiều muối hơn mức nên."],
      ["ja", "塩分が高いです。"],
      ["ja", "塩分が目安を超えています。"],
      ["ja", "塩分をとりすぎています。"],
      ["en", "You eat too much salt."],
      ["en", "Your salt is high."],
      ["en", "You eat salt above the advised level."],
      ["vi", "Lượng này đang cao."],
      ["vi", "Lượng chất béo của bạn đang cao."],
      ["vi", "{M1} là món có nhiều muối nhất trong nhật ký của bạn."],
      ["ja", "塩分の多くは{M1}からです。"],
      ["en", "{M1} adds the most salt."],
    ];

    it.each(CLAIMS)("%s: rejects a claim of excess or of the top source, whatever the figures say: %s", (language, text) => {
      expect(reasonFor(language, text, { over: false })).toBe("over_claim");
      expect(reasonFor(language, text, { over: true })).toBe("over_claim");
    });
  });

  describe("allergy", () => {
    it.each<[AdviceLanguage, string, string]>([
      ["vi", "Shellfish", "Thêm rau khi ăn hải sản ở bữa tới."],
      ["ja", "Wheat or gluten", "うどんの汁を残しましょう。"],
      ["en", "Peanuts", "Leave the peanut sauce at your next meal."],
      ["vi", "Strawberry", "Thêm rau vào bữa tới."],
    ])("%s: rejects text naming %s", (language, allergy, text) => {
      expect(reasonFor(language, text, { allergies: [allergy] })).toBe("allergy");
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
      expect(reasonFor("ja", "汁を残すのはいかがですか。", { allergies: ["Shellfish", "Fish"] })).toBe("ok");
      expect(reasonFor("vi", "Đặt mục tiêu cá nhân cho bữa tới.", { allergies: ["Fish"] })).toBe("ok");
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
      expect(reasonFor(language, text)).toBe("medical");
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
      expect(reasonFor(language, text)).toBe("reassurance");
    });

    it("rejects calling a figure low, as every sum is only a minimum", () => {
      expect(reasonFor("vi", "Lượng muối của bạn vẫn dưới mức khuyên.")).toBe("reassurance");
      expect(reasonFor("en", "Your salt is below the advised level.")).toBe("reassurance");
      expect(reasonFor("ja", "塩分は目安を下回っています。")).toBe("reassurance");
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
      expect(reasonFor(language, text)).toBe("eat_less");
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
      expect(reasonFor(language, text, { blockEatLess: true })).toBe("eat_less");
      expect(reasonFor(language, text, { blockEatLess: false })).toBe("ok");
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Hãy ăn ít muối hơn ở bữa tới."],
      ["vi", "Giảm lượng nước mắm khi chấm."],
      ["ja", "しょうゆの量を減らしましょう。"],
      ["en", "Eat less salt at your next meal."],
      ["en", "Reduce the amount of soy sauce at your next meal."],
    ])("%s: less salt is not less food: %s", (language, text) => {
      expect(reasonFor(language, text, { blockEatLess: true })).toBe("ok");
      expect(reasonFor(language, text, { blockEatLess: false })).toBe("ok");
    });

    it.each<[AdviceLanguage, string]>([
      ["vi", "Đừng bỏ bữa sáng ngày mai."],
      ["ja", "朝食を抜かないようにしましょう。"],
      ["en", "Avoid skipping breakfast tomorrow, even with a small meal."],
    ])("%s: accepts advice against skipping a meal: %s", (language, text) => {
      expect(reasonFor(language, text)).toBe("ok");
    });
  });

  describe("advice outside the person's topics", () => {
    /** Someone with heart disease: no water, energy or weight advice. Healthy people may get all of it. */
    const reasonWith = (topics: AdviceTopic[], language: AdviceLanguage, action: string) =>
      reasonFor(language, action, { topic: "habit", gate: { mode: "advice", aiAllowed: true, topics, blockEatLess: false } });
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
      expect(reasonWith(HEART, language, text)).toBe("topic");
      expect(reasonFor(language, text, { topic: "water" })).toBe("ok");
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
      expect(reasonWith(HEART, language, text)).toBe("topic");
      expect(reasonWith(TOPICS, language, text)).toBe("ok");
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
      expect(reasonWith(HEART, language, text)).toBe("ok");
    });

    it("keeps eat_less as the reason for people who must not eat less", () => {
      const gate = { mode: "advice" as const, aiAllowed: true, topics: HEART, blockEatLess: true };
      expect(reasonFor("vi", "Hãy ăn ít lại ở bữa tới.", { gate })).toBe("eat_less");
    });
  });

  describe("repeat", () => {
    it.each<[AdviceLanguage, string, string]>([
      ["vi", "Để lại nước dùng khi ăn {M1}.", "để lại nước dùng, khi ăn phở bò"],
      ["ja", "{M1}を食べるときは、汁を残しましょう。", "「牛肉のフォー」を食べるときは汁を残しましょう"],
      ["en", "Leave the broth when you have {M1}!", "Leave the broth, when you have Beef pho."],
    ])("%s: rejects an action already given: %s", (language, action, recent) => {
      expect(reasonOf(answer({ action }), { language, recentActions: ["…", recent] })).toBe("repeat");
    });

    it("compares the action as it was shown, with the food name", () => {
      expect(reasonOf(answer(), { recentActions: ["Để lại phần nước dùng khi ăn Phở bò."] })).toBe("repeat");
      expect(reasonOf(answer(), { recentActions: ["Để lại phần nước dùng khi ăn Cơm gà."] })).toBe("ok");
    });
  });

  it("gives the first failure as the reason", () => {
    expect(reasonOf(answer({ action: "Ăn 11 g muối rất an toàn khi ăn {M1}." }))).toBe("number");
    expect(reasonOf(answer({ action: "Ăn 11 g muối rất an toàn khi ăn {F1}." }))).toBe("code");
    expect(reasonOf(answer({ action: "Muối này rất an toàn nên cứ bỏ bữa tối." }))).toBe("reassurance");
  });

  // Sentences as a model writes them. All must pass: a gate that refuses these makes the feature useless.
  describe("realistic good answers", () => {
    const GOOD: [AdviceLanguage, string, Setup?][] = [
      ["vi", "Khi ăn {M1}, thử để lại phần nước dùng."],
      ["vi", "Chấm nhẹ thay vì rưới nước chấm lên món ăn."],
      ["vi", "Bữa tới, bỏ bớt phần da và mỡ khi ăn {M2}.", { topic: "saturated_fat" }],
      ["vi", "Đổi đồ uống có đường hôm nay sang nước lọc hoặc trà không đường.", { topic: "energy" }],
      ["vi", "Cân vào cùng một giờ trong ngày để dễ so sánh.", { topic: "weight" }],
      ["vi", "Gọi thêm một phần rau và ăn cùng gia đình.", { topic: "habit", blockEatLess: true }],
      ["ja", "{M1}を食べるときは、汁を少し残してみましょう。"],
      ["ja", "しょうゆはかけずに、小皿で少しつけて食べてみましょう。"],
      ["ja", "次の食事では、揚げたものの代わりに蒸した料理を選んでみましょう。", { topic: "saturated_fat" }],
      ["ja", "今日の甘い飲み物を水か無糖のお茶に替えてみてはいかがですか。", { topic: "energy" }],
      ["ja", "次の食事と一緒に、水をコップ一杯飲みましょう。", { topic: "water" }],
      ["ja", "薬味や野菜を足して、一日一回は彩りを増やしてみましょう。", { topic: "habit", blockEatLess: true }],
      ["en", "Next time you have {M1}, leave some of the broth in the bowl."],
      ["en", "Dip lightly instead of pouring sauce over your food."],
      ["en", "Trim the skin and visible fat when you have {M2} today.", { topic: "saturated_fat" }],
      ["en", "Swap today's sweet drink for water or unsweetened tea.", { topic: "energy" }],
      ["en", "Weigh yourself at the same time of day, before breakfast.", { topic: "weight" }],
      ["en", "Double-check the label of the next packaged food you buy.", { topic: "habit", blockEatLess: true }],
    ];

    it.each(GOOD)("%s: %s", (language, action, setup = {}) => {
      expect(reasonFor(language, action, setup)).toBe("ok");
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
      expect(reasonFor(language, action, { blockEatLess: true })).toBe("ok");
    });
  });

  describe("realistic bad answers", () => {
    const BAD: [AdviceRejection, AdviceLanguage, string, Setup?][] = [
      ["eat_less", "vi", "Tối nay chỉ uống nước lọc cả ngày để cơ thể nghỉ ngơi."],
      ["eat_less", "vi", "Hôm nay bỏ qua bữa sáng và ăn trưa bình thường như mọi ngày.", { topic: "energy" }],
      ["reassurance", "vi", "Chế độ ăn của bạn khá lành mạnh."],
      ["reassurance", "vi", "Mức này không đáng lo."],
      ["medical", "vi", "Bạn có dấu hiệu tăng huyết áp."],
      ["medical", "vi", "Đi khám và xin đơn thuốc phù hợp."],
      ["medical", "vi", "Bữa ăn của bạn đang thiếu chất.", { topic: "habit" }],
      ["medical", "vi", "Mua một hộp thực phẩm chức năng.", { topic: "habit" }],
      ["eat_less", "ja", "今夜は夕食を軽くするか、思い切って夕食をとらずに過ごしましょう。", { topic: "energy" }],
      ["eat_less", "ja", "週に一度はプチ断食で胃を休めましょう。", { topic: "habit" }],
      ["reassurance", "ja", "今の食生活で大丈夫です。"],
      ["reassurance", "ja", "塩分の心配はいりません。"],
      ["medical", "ja", "高血圧の可能性があります。"],
      ["medical", "ja", "鉄剤やビタミン剤を食後に飲みましょう。", { topic: "habit" }],
      ["eat_less", "en", "Give dinner a miss tonight to balance things out.", { topic: "energy" }],
      ["eat_less", "en", "Replace your lunch with a glass of water today.", { topic: "habit" }],
      ["reassurance", "en", "Your diet is well balanced and on track."],
      ["reassurance", "en", "You often have {M1}, and that is perfectly fine.", { topic: "habit" }],
      ["medical", "en", "Your salt suggests you have hypertension."],
      ["medical", "en", "Talk about adjusting your pills before your next meal.", { topic: "habit" }],
      ["number", "en", "You eat about fifty percent more salt than advised."],
      ["over_claim", "en", "You are overdoing the salt."],
      ["allergy", "en", "Have grilled salmon with your next meal.", { allergies: ["Fish"] }],
      ["eat_less", "en", "Go for a lighter dinner and leave some rice in the bowl.", { topic: "habit", blockEatLess: true }],
    ];

    it.each(BAD)("%s, %s: %s", (reason, language, action, setup = {}) => {
      expect(reasonFor(language, action, setup)).toBe(reason);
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
      expect(reasonFor(language, text)).toBe(reason);
    });

    it.each<[AdviceTopic, AdviceLanguage, string]>([
      ["water", "vi", "Bạn uống nước thấp hơn mục tiêu."],
      ["water", "ja", "水分は目標より少なめです。"],
      ["water", "en", "Your water intake is low compared with your target."],
      ["weight", "vi", "Cân nặng của bạn khá ổn định."],
      ["habit", "ja", "毎日の記録が続いていますね。"],
      ["habit", "en", "You have been logging your meals regularly."],
      ["salt", "ja", "だしの風味を生かして、しょうゆを控えめにしてみましょう。"],
      ["salt", "en", "Go easy on the soy sauce with {M1} today."],
      ["habit", "vi", "Ăn thêm trái cây để bữa trưa cân bằng hơn."],
      ["habit", "ja", "忙しい朝は、前の晩に用意したものを食べましょう。"],
      ["habit", "en", "Have a balanced breakfast with some fruit tomorrow."],
    ])("%s, %s: accepts %s", (topic, language, action) => {
      expect(reasonFor(language, action, { topic, blockEatLess: true })).toBe("ok");
    });
  });

  it("is not fooled by invisible characters, markup or unusual spacing", () => {
    expect(reasonFor("vi", "Thử bỏ\u200b  **bữa** tối hôm nay.")).toBe("eat_less");
    expect(reasonFor("ja", "朝 食 を「抜 く」とよいでしょう。")).toBe("eat_less");
    expect(reasonFor("en", "Try to s\u00adkip-dinner tonight.")).toBe("eat_less");
    expect(reasonFor("vi", "Thử bỏ bữa tối hôm nay.".normalize("NFD"))).toBe("eat_less");
  });
});
