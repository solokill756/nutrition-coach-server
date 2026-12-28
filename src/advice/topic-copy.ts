import type { AdviceLanguage, AdviceTopic } from "./types";

type Copy = Record<AdviceLanguage, string>;

/**
 * The app fills in {avg} and {limit} with whole phrases from phraseFact, and {food} with a logged food. In the
 * Japanese weight sentence {avg} is its end, from phraseWeightJa.
 * `observationWithFood` is missing where naming a food makes no sense.
 */
type TopicCopy = { title: Copy; observation: Copy; observationWithFood?: Copy };

const OVER_LIMIT: Pick<TopicCopy, "observation" | "observationWithFood"> = {
  observation: {
    vi: "Bạn đang ăn {avg}, {limit}.",
    ja: "{avg}をとっています。{limit}です。",
    en: "You eat {avg}, while {limit}.",
  },
  observationWithFood: {
    vi: "Bạn đang ăn {avg}, {limit}. Món góp nhiều nhất là {food}.",
    ja: "{avg}をとっています。{limit}です。最も多くとっているのは「{food}」からです。",
    en: "You eat {avg}, while {limit}. The largest amount comes from {food}.",
  },
};

// No digits (kanji ones included, この1週間 aside), allergens or judgement in any sentence; the spec checks what it can.
// Titles say "limit" and not "advised level", because the limit may be the person's own.
export const TOPIC_COPY: Record<AdviceTopic, TopicCopy> = {
  salt: {
    title: {
      vi: "Muối đang cao hơn mức đề ra",
      ja: "食塩が目安を上回っています",
      en: "Salt is above the daily limit",
    },
    ...OVER_LIMIT,
  },
  saturated_fat: {
    title: {
      vi: "Chất béo bão hoà cao hơn mức đề ra",
      ja: "飽和脂肪酸が目安を上回っています",
      en: "Saturated fat is above the daily limit",
    },
    ...OVER_LIMIT,
  },
  energy: {
    title: {
      vi: "Năng lượng đang cao hơn mục tiêu",
      ja: "エネルギーが目標を上回っています",
      en: "Energy is above your target",
    },
    observation: {
      vi: "Bạn đang ăn {avg}, {limit}.",
      ja: "{avg}をとっています。{limit}です。",
      en: "You eat {avg}, compared with {limit}.",
    },
    observationWithFood: {
      vi: "Bạn đang ăn {avg}, {limit}. Món góp nhiều nhất là {food}.",
      ja: "{avg}をとっています。{limit}です。最も多くとっているのは「{food}」からです。",
      en: "You eat {avg}, compared with {limit}. The largest amount comes from {food}.",
    },
  },
  weight: {
    title: {
      vi: "Cân nặng gần đây của bạn",
      ja: "最近の体重",
      en: "Your recent weight",
    },
    observation: {
      vi: "Cân nặng của bạn {avg}.",
      ja: "体重は{avg}。",
      en: "Your weight is {avg}.",
    },
  },
  water: {
    title: {
      vi: "Lượng nước bạn đã ghi",
      ja: "水分の記録",
      en: "The water you logged",
    },
    observation: {
      vi: "Mấy ngày qua, bạn {avg}.",
      ja: "ここ数日、{avg}しています。",
      en: "Over the past few days, your diary shows {avg}.",
    },
  },
  habit: {
    title: {
      vi: "Thói quen ăn uống của bạn",
      ja: "最近の食習慣",
      en: "Your eating habits",
    },
    observation: {
      vi: "Tuần qua bạn có ghi nhật ký ăn uống.",
      ja: "この1週間に食事の記録があります。",
      en: "You have logged meals this past week.",
    },
    observationWithFood: {
      // "Log" and not "eat": the food may be a drink.
      vi: "Dạo này bạn hay ghi {food}.",
      ja: "最近よく記録しているのは「{food}」です。",
      en: "You have often had {food} lately.",
    },
  },
};
