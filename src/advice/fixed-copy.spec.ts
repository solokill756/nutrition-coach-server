import { ADVICE_TOPICS } from "./advice-gate";
import { mentionsAllergen } from "./allergy-words";
import { FIXED_COPY } from "./fixed-copy";
import type { AdviceLanguage } from "./types";

const LANGUAGES: AdviceLanguage[] = ["vi", "ja", "en"];
const ALL_ALLERGIES = [
  "Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame", "Buckwheat (soba)",
];
const FORBIDDEN = ["thiếu", "tốt", "an toàn", "不足", "安全", "deficien", "safe"];
const OVER_LIMIT_TOPICS = ["salt", "saturated_fat", "energy"];

const ACTIONS_VI: Record<string, Record<string, string>> = {
  salt: {
    salt_broth: "Khi ăn món nước, để lại phần nước dùng.",
    salt_dip: "Chấm nhẹ thay vì rưới nước sốt lên món ăn.",
    salt_label: "Khi mua đồ đóng gói, so dòng 食塩相当量 (muối) tính trên cùng một lượng và chọn gói có số thấp hơn.",
  },
  saturated_fat: {
    fat_cooking: "Chọn món luộc, hấp hoặc nướng ở bữa tới.",
    fat_trim: "Bỏ bớt phần mỡ và da khi ăn thịt.",
    fat_label: "Nếu nhãn có dòng 飽和脂肪酸 (chất béo bão hoà), so các gói tính trên cùng một lượng và chọn gói có số thấp hơn.",
  },
  energy: {
    energy_drink: "Đổi đồ uống có đường hôm nay sang nước lọc hoặc trà không đường.",
    energy_vegetables: "Thêm một phần rau vào bữa tới và ăn rau trước.",
    energy_slow: "Ăn chậm lại và dừng khi vừa no.",
  },
  weight: {
    weight_same_time: "Cân vào cùng một giờ trong ngày để dễ so sánh.",
    weight_weekly: "Ghi cân nặng tuần này khi tiện.",
    weight_walk: "Đi bộ một quãng ngắn sau bữa tới nếu bạn thấy khoẻ.",
  },
  water: {
    water_meal: "Uống một cốc nước cùng bữa tới.",
    water_bottle: "Để một chai nước ở chỗ dễ thấy.",
    water_tea: "Chọn trà không đường khi mua đồ uống.",
  },
  habit: {
    habit_vegetables: "Thêm một phần rau vào bữa tới.",
    habit_log: "Ghi món ngay sau khi ăn để số liệu sát hơn.",
    habit_scan: "Đọc nhãn món đóng gói tiếp theo để biết lượng muối.",
    habit_regular: "Ăn các bữa hôm nay vào giờ quen thuộc của bạn.",
    habit_side: "Khi chọn món, ưu tiên suất có rau đi kèm.",
    habit_focus: "Ăn một bữa hôm nay mà không nhìn điện thoại.",
    habit_tomorrow: "Chuẩn bị sẵn một món quen cho bữa sáng mai.",
  },
};

const sentences = LANGUAGES.flatMap((language) =>
  ADVICE_TOPICS.flatMap((topic) => {
    const { title, observation, observationWithFood, actions } = FIXED_COPY[topic];
    return [
      [language, `${topic} title`, title[language]],
      [language, `${topic} observation`, observation[language]],
      ...(observationWithFood ? [[language, `${topic} observation with food`, observationWithFood[language]]] : []),
      ...Object.entries(actions).map(([key, action]) => [language, key, action[language]]),
    ] as [AdviceLanguage, string, string][];
  }));

describe("FIXED_COPY", () => {
  it.each(sentences)("%s %s keeps the wording rules", (language, _name, text) => {
    const words = text.replace(/\{(avg|limit|food)\}/g, "");
    expect(words.trim()).not.toBe("");
    expect(words).not.toMatch(/[{}]/);
    expect(mentionsAllergen(words, ALL_ALLERGIES)).toBe(false);
    // "Tuần qua" has no number, but この1週間 is how Japanese says it.
    expect(words.replace("この1週間", "")).not.toMatch(/\p{N}/u);
    expect(FORBIDDEN.filter((word) => words.toLowerCase().includes(word))).toEqual([]);
    // 一品 or 一杯 is a number too.
    if (language === "ja") expect(words).not.toMatch(/[〇一二三四五六七八九十百千]/);
  });

  it("uses the agreed Vietnamese actions", () => {
    const actual = Object.fromEntries(ADVICE_TOPICS.map((topic) => [
      topic,
      Object.fromEntries(Object.entries(FIXED_COPY[topic].actions).map(([key, action]) => [key, action.vi])),
    ]));
    expect(actual).toEqual(ACTIONS_VI);
  });

  it("compares labels for the same amount", () => {
    for (const action of [FIXED_COPY.salt.actions.salt_label, FIXED_COPY.saturated_fat.actions.fat_label]) {
      expect(action).toEqual({
        vi: expect.stringContaining("tính trên cùng một lượng"),
        ja: expect.stringContaining("同じ量あたりで"),
        en: expect.stringContaining("for the same amount"),
      });
    }
  });

  it.each(LANGUAGES)("fits every %s title in 40 characters", (language) => {
    expect(ADVICE_TOPICS.map((topic) => FIXED_COPY[topic].title[language]).filter((title) => title.length > 40)).toEqual([]);
  });

  it.each(LANGUAGES)("never repeats a %s title or action", (language) => {
    const texts = sentences.filter(([own, name]) => own === language && !name.includes("observation")).map(([, , text]) => text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it.each(LANGUAGES)("compares with a limit only in the %s over-limit topics", (language) => {
    for (const topic of ADVICE_TOPICS) {
      const { observation, observationWithFood } = FIXED_COPY[topic];
      expect([topic, observation[language].includes("{limit}")]).toEqual([topic, OVER_LIMIT_TOPICS.includes(topic)]);
      expect(observation[language]).not.toContain("{food}");
      if (observationWithFood) expect(observationWithFood[language]).toContain("{food}");
    }
  });

  it.each(ADVICE_TOPICS)("ends %s sentences politely in Japanese", (topic) => {
    const { observation, observationWithFood, actions } = FIXED_COPY[topic];
    for (const text of [observation, observationWithFood, ...Object.values(actions)]) {
      // The app fills in the verb of the weight sentence.
      if (text) expect(text.ja.replace("体重は{avg}", "体重は減っています")).toMatch(/(です|ます|ましょう)。$/);
    }
  });
});
