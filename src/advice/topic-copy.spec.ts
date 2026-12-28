import { ADVICE_TOPICS } from "./advice-gate";
import { mentionsAllergen } from "./allergy-words";
import { TOPIC_COPY } from "./topic-copy";
import type { AdviceLanguage } from "./types";

const LANGUAGES: AdviceLanguage[] = ["vi", "ja", "en"];
const ALL_ALLERGIES = [
  "Peanuts", "Tree nuts", "Milk or lactose", "Eggs", "Fish", "Shellfish", "Soy", "Wheat or gluten", "Sesame", "Buckwheat (soba)",
];
const FORBIDDEN = ["thiếu", "tốt", "an toàn", "不足", "安全", "deficien", "safe"];
const OVER_LIMIT_TOPICS = ["salt", "saturated_fat", "energy"];

const sentences = LANGUAGES.flatMap((language) =>
  ADVICE_TOPICS.flatMap((topic) => {
    const { title, observation, observationWithFood } = TOPIC_COPY[topic];
    return [
      [language, `${topic} title`, title[language]],
      [language, `${topic} observation`, observation[language]],
      ...(observationWithFood ? [[language, `${topic} observation with food`, observationWithFood[language]]] : []),
    ] as [AdviceLanguage, string, string][];
  }));

describe("TOPIC_COPY", () => {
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

  it.each(LANGUAGES)("fits every %s title in 40 characters", (language) => {
    expect(ADVICE_TOPICS.map((topic) => TOPIC_COPY[topic].title[language]).filter((title) => title.length > 40)).toEqual([]);
  });

  it.each(LANGUAGES)("never repeats a %s title", (language) => {
    const texts = sentences.filter(([own, name]) => own === language && !name.includes("observation")).map(([, , text]) => text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it.each(LANGUAGES)("compares with a limit only in the %s over-limit topics", (language) => {
    for (const topic of ADVICE_TOPICS) {
      const { observation, observationWithFood } = TOPIC_COPY[topic];
      expect([topic, observation[language].includes("{limit}")]).toEqual([topic, OVER_LIMIT_TOPICS.includes(topic)]);
      expect(observation[language]).not.toContain("{food}");
      if (observationWithFood) expect(observationWithFood[language]).toContain("{food}");
    }
  });

  it.each(ADVICE_TOPICS)("ends %s sentences politely in Japanese", (topic) => {
    const { observation, observationWithFood } = TOPIC_COPY[topic];
    for (const text of [observation, observationWithFood]) {
      // The app fills in the verb of the weight sentence.
      if (text) expect(text.ja.replace("体重は{avg}", "体重は減っています")).toMatch(/(です|ます|ましょう)。$/);
    }
  });
});
