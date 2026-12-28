import { ORDER_IN_NAME } from "./advice-check-words";
import { matcher, toText } from "./advice-text";
import { fitsFood, type Way, waysFor } from "./advice-ways";
import { type RecentAdvice, usableTopics } from "./fixed-advice";
import type { AdviceData, AdviceFood, AdviceGate, AdviceTopic } from "./types";

/** What the AI is asked: to match one of these foods with one of these ways, on this topic. */
export type AdviceQuestion = { topic: AdviceTopic; foods: AdviceFood[]; ways: Way[] };

const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const MAX_FOODS = 5;
/** Foods with less than this do not matter for the topic. On the other topics every food may be named. */
const MATTERS: Partial<Record<AdviceTopic, (food: AdviceFood) => boolean>> = {
  salt: ({ saltG }) => saltG !== null && saltG >= 0.5,
  saturated_fat: ({ saturatedFatG }) => saturatedFatG !== null && saturatedFatG >= 2,
  energy: ({ calories }) => calories >= 150,
};

const givesOrder = matcher(ORDER_IN_NAME);
// Several sentences: a mark between two parts that are long enough to be one. "Dr. Pepper" and 「いきなり！ステーキ」 are not.
const LATIN_SENTENCES = /(?:\p{L}+[ ,]+){2,}\p{L}+[.!?]+ (?:\p{L}+[ ,]+){2,}\p{L}+/u;
const JA_SENTENCES = /\p{L}{5,}。\p{L}{5,}|\p{L}{8,}[!?]+\p{L}{8,}/u;

/** A name that would talk to the AI instead of naming a dish. */
const readsLikeOrder = ({ name }: AdviceFood) => Object.values(name).some((value) => {
  const plain = value.normalize("NFKC");
  const text = toText(plain);
  return givesOrder(text) || LATIN_SENTENCES.test(plain) || (JAPANESE.test(plain) && JA_SENTENCES.test(plain.replace(/[^\p{L}。!?]/gu, "")));
});

/** Water and weight advice also makes sense without a food. */
export const needsFood = (topic: AdviceTopic) => topic !== "water" && topic !== "weight";

/** The question for today, or null when there is nothing concrete to ask and the prepared advice has to do. */
export function adviceQuestion(
  gate: AdviceGate, data: AdviceData, recent: RecentAdvice[], todayKey: string,
): AdviceQuestion | null {
  const [topic] = usableTopics(gate, data, recent, todayKey);
  if (!topic) return null;
  const addsMost = ({ topFor }: AdviceFood) => topFor.some((top) => top === topic);
  const foods = data.foods.filter(MATTERS[topic] ?? (() => true)).filter((food) => !readsLikeOrder(food))
    .sort((a, b) => Number(addsMost(b)) - Number(addsMost(a))).slice(0, MAX_FOODS);
  const ways = waysFor(topic, gate, data).filter((way) => !way.only || foods.some((food) => fitsFood(way, food)));
  return ways.length > 0 && (foods.length > 0 || !needsFood(topic)) ? { topic, foods, ways } : null;
}
