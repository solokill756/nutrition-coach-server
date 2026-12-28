import { phraseFact, phraseWeightJa } from "./phrases";
import { TOPIC_COPY } from "./topic-copy";
import type { AdviceData, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic, FactKind, LimitSource } from "./types";

/** Advice already shown. */
export type RecentAdvice = { dateKey: string; topic: AdviceTopic; action: string };

/** What the app says about a topic, above the action of the AI. */
type TopicText = { title: string; observation: string; factIds: string[] };

// Most important first. The calm topics take turns and only lead when nothing is over a limit.
const OVER_LIMIT_TOPICS: AdviceTopic[] = ["salt", "saturated_fat", "energy"];
const CALM_TOPICS: AdviceTopic[] = ["habit", "water", "weight"];
/** The figures a topic's sentence states: the average or change, then the limit it is compared with. */
const TOPIC_FACTS: Record<AdviceTopic, FactKind[]> = {
  salt: ["salt_avg", "salt_limit"],
  saturated_fat: ["sat_fat_avg", "sat_fat_limit"],
  energy: ["energy_avg", "energy_target"],
  weight: ["weight_change"],
  water: ["water_avg"],
  habit: [],
};
const STREAK_DAYS = [1, 2, 3];

const daysBefore = (todayKey: string, dateKey: string) =>
  Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${dateKey}T00:00:00Z`)) / 86_400_000);

const findFact = (data: AdviceData, kind: FactKind) => data.facts.find((fact) => fact.kind === kind);

/** What the gate allows, without weight for a person who lost weight fast. */
export const allowedTopics = (gate: AdviceGate, { weighIns }: AdviceData): AdviceTopic[] =>
  gate.topics.filter((topic) => !(topic === "weight" && weighIns.fastLoss));

/** The topics that may be shown today, best first. Empty only when the gate allows none. */
export function usableTopics(gate: AdviceGate, data: AdviceData, recent: RecentAdvice[], todayKey: string): AdviceTopic[] {
  // Today's own advice is left out, so that asking again on the same day gives the same answer.
  const earlier = recent.map(({ topic, dateKey }) => ({ topic, ago: daysBefore(todayKey, dateKey) })).filter(({ ago }) => ago > 0);
  const lastDay = (topic: AdviceTopic) => Math.min(...earlier.filter((advice) => advice.topic === topic).map(({ ago }) => ago), Infinity);
  const calm = [...CALM_TOPICS].sort((a, b) => (lastDay(a) === lastDay(b) ? 0 : lastDay(b) - lastDay(a)));
  const allowed = allowedTopics(gate, data);
  const usable = [...OVER_LIMIT_TOPICS, ...calm].filter((topic) => {
    const facts = TOPIC_FACTS[topic].map((kind) => findFact(data, kind));
    return allowed.includes(topic) && facts.every(Boolean) && (!OVER_LIMIT_TOPICS.includes(topic) || facts[0]?.over);
  });

  const isStreak = (topic: AdviceTopic) =>
    STREAK_DAYS.every((day) => earlier.some((advice) => advice.topic === topic && advice.ago === day));
  const others = usable.filter((topic) => !isStreak(topic));
  return others.length > 0 ? others : usable;
}

/** The title and the observation with the current figures. Throws when a figure the topic needs is missing. */
export function topicText(topic: AdviceTopic, data: AdviceData, language: AdviceLanguage): TopicText {
  const { title, observation, observationWithFood } = TOPIC_COPY[topic];
  const facts = TOPIC_FACTS[topic].map((kind) => {
    const fact = findFact(data, kind);
    if (!fact) throw new Error(`The topic ${topic} needs the figure ${kind}`);
    return fact;
  });
  const [avg, limit] = facts.map((fact) =>
    (language === "ja" && fact.kind === "weight_change" ? phraseWeightJa(fact) : phraseFact(fact, language, limitSourceOf(topic, data))));
  const food = observationWithFood && mainFood(topic, data.foods.filter(({ name }) => name[language].trim()));
  const words: Record<string, string | undefined> = { avg, limit, food: food?.name[language] };
  const template = (food && observationWithFood) || observation;
  return {
    title: title[language],
    // In one pass, so that a food name is never read as a placeholder.
    observation: template[language].replace(/\{(\w+)\}/g, (_code, key: string) => {
      const word = words[key];
      if (!word) throw new Error(`Nothing to fill in for {${key}} in the topic ${topic}`);
      return word;
    }),
    factIds: facts.map(({ id }) => id),
  };
}

export function limitSourceOf(topic: AdviceTopic, { limitSource }: AdviceData): LimitSource | null {
  if (topic === "salt") return limitSource.salt;
  return topic === "saturated_fat" ? limitSource.saturatedFat : null;
}

/** The food the observation names, if any. `foods` may lack the real top one, so its amounts are not compared here. */
function mainFood(topic: AdviceTopic, foods: AdviceFood[]): AdviceFood | undefined {
  if (topic !== "habit") return foods.find(({ topFor }) => topFor.some((top) => top === topic));
  // Logged once is not a habit.
  return foods.reduce<AdviceFood | undefined>((most, food) => (food.times > (most?.times ?? 1) ? food : most), undefined);
}
