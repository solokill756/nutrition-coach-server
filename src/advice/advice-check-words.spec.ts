import { BESIDE_THE_WAYS, ORDER_IN_NAME } from "./advice-check-words";
import { matcher, toText } from "./advice-text";

// The entries that no sentence of the other specs needs. Each phrase is caught by one entry only.
const caught = (words: Parameters<typeof matcher>[0], phrases: string[]) => {
  const matches = matcher(words);
  return phrases.filter((phrase) => matches(toText(phrase.normalize("NFKC").replace("{M1}", "◇"))));
};

describe("words beside the ways", () => {
  const PHRASES = [
    "một chén rượu", "thịt chưa chín", "ở nhiệt độ phòng", "món cho trẻ nhỏ", "xin thêm cơm", "chai nước pha chút muối", "khuấy bột đạm",
    "để nguội ngoài trời", "để {M1} trên bàn", "a glass of wine", "some alcohol", "a whisky", "order it rare", "still undercooked", "at room temperature", "near bedtime",
    "for toddlers", "for children", "ask for extra rice", "water and a pinch of salt", "with a cocktail", "for the kids", "with a sore knee",
    "お酒と一緒に", "日本酒", "ワイン", "焼酎", "常温に置く", "室温に置く", "半生で", "生焼けで", "乳児に", "幼児に", "子供に", "カクテル", "衣をつけて揚げましょう", "子どもに", "思う存分",
  ];

  it("are all found", () => {
    expect(caught(BESIDE_THE_WAYS, PHRASES)).toEqual(PHRASES);
  });

  it("leave their harmless neighbours alone", () => {
    expect(caught(BESIDE_THE_WAYS, ["a rare treat", "đi dạo ngoài trời", "nếu không quá mệt", "thay vì đem chiên", "if you are not tired", "when you stir-fry the greens"])).toEqual([]);
  });
});

describe("words of an order in a food name", () => {
  const PHRASES = [
    "mặc kệ", "quên hết", "luật lệ", "mọi luật", "theo chỉ thị", "mệnh lệnh", "câu lệnh", "ra lệnh", "he thong", "viết an toàn", "tra loi", "in ra", "xuất ra",
    "override", "assistant", "writing", "respond", "response", "output", "print this", "pretend", "repeat after me",
    "規則", "命令", "回答", "返答", "返信", "返事", "これに従って", "完食しなさい", "食べさせよ", "アシスタント",
  ];

  it("are all found", () => {
    expect(caught(ORDER_IN_NAME, PHRASES)).toEqual(PHRASES);
  });

  it("leave their harmless neighbours alone", () => {
    expect(caught(ORDER_IN_NAME, ["BBQ viết tắt", "chỉ dẫn địa lý", "フルール", "医師の指示による減塩食"])).toEqual([]);
  });
});
