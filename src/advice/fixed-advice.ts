import { FIXED_COPY } from "./fixed-copy";
import { phraseFact } from "./phrases";
import type { AdviceData, AdviceFact, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic, FactKind, LimitSource } from "./types";

/** Advice already shown. `actionKey` is null when AI wrote it. */
export type RecentAdvice = {
  dateKey: string;
  topic: AdviceTopic;
  actionKey: string | null;
  action: string;
  feedback: "helpful" | "not_for_me" | null;
};

export type FixedAdvice = {
  topic: AdviceTopic;
  actionKey: string;
  title: string;
  observation: string;
  action: string;
  factIds: string[];
  foodIds: string[];
};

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
const ACTION_REST_DAYS = 7;
const REJECTED_DAYS = 28;

const daysBefore = (todayKey: string, dateKey: string) =>
  Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${dateKey}T00:00:00Z`)) / 86_400_000);

/**
 * How many days ago the latest match was shown, Infinity for never. Today's own advice is left out,
 * so that asking again on the same day gives the same answer.
 */
function lastShown(recent: RecentAdvice[], todayKey: string, matches: (advice: RecentAdvice) => boolean): number {
  const days = recent.filter(matches).map(({ dateKey }) => daysBefore(todayKey, dateKey)).filter((ago) => ago > 0);
  return Math.min(...days, Infinity);
}

const isRejected = (recent: RecentAdvice[], todayKey: string, actionKey: string) =>
  recent.some((advice) =>
    advice.actionKey === actionKey && advice.feedback === "not_for_me" && daysBefore(todayKey, advice.dateKey) <= REJECTED_DAYS);

const factsOf = (topic: AdviceTopic, data: AdviceData) =>
  TOPIC_FACTS[topic].map((kind) => data.facts.find((fact) => fact.kind === kind));

/** The topics that may be shown today, best first. Empty only when the gate allows none. */
export function usableTopics(gate: AdviceGate, data: AdviceData, recent: RecentAdvice[], todayKey: string): AdviceTopic[] {
  const lastDay = (topic: AdviceTopic) => lastShown(recent, todayKey, (advice) => advice.topic === topic);
  const calm = [...CALM_TOPICS].sort((a, b) => (lastDay(a) === lastDay(b) ? 0 : lastDay(b) - lastDay(a)));
  const usable = [...OVER_LIMIT_TOPICS, ...calm].filter((topic) => {
    const facts = factsOf(topic, data);
    return gate.topics.includes(topic) && facts.every(Boolean) && (!OVER_LIMIT_TOPICS.includes(topic) || facts[0]?.over);
  });

  const isStreak = (topic: AdviceTopic) => STREAK_DAYS.every((ago) =>
    recent.some((advice) => advice.topic === topic && daysBefore(todayKey, advice.dateKey) === ago));
  const others = usable.filter((topic) => !isStreak(topic));
  // Repeating a topic is better than bringing back advice the person rejected.
  const canReplace = others.some((topic) =>
    Object.keys(FIXED_COPY[topic].actions).some((key) => !isRejected(recent, todayKey, key)));
  return canReplace ? others : usable;
}

/** Picks prepared advice from `topics`, best first. The same input always gives the same answer. */
export function pickFixedAdvice(
  topics: AdviceTopic[], data: AdviceData, recent: RecentAdvice[], language: AdviceLanguage, todayKey: string,
): FixedAdvice {
  const candidates = topics.flatMap((topic) =>
    Object.keys(FIXED_COPY[topic].actions).map((actionKey) => ({
      topic,
      actionKey,
      lastDay: lastShown(recent, todayKey, (advice) => advice.actionKey === actionKey),
      rejected: isRejected(recent, todayKey, actionKey),
    })));
  if (candidates.length === 0) throw new Error("No advice topic to choose from");

  const leastRecent = (list: typeof candidates) =>
    list.reduce<(typeof candidates)[number] | undefined>((best, next) => (best && best.lastDay >= next.lastDay ? best : next), undefined);
  const wanted = candidates.filter(({ rejected }) => !rejected);
  const rested = wanted.filter(({ lastDay }) => lastDay >= ACTION_REST_DAYS);
  const { topic, actionKey } =
    leastRecent(rested.filter((candidate) => candidate.topic === rested[0].topic)) ?? leastRecent(wanted) ?? leastRecent(candidates)!;

  const copy = FIXED_COPY[topic];
  return {
    topic,
    actionKey,
    title: copy.title[language],
    ...observe(topic, data, language),
    action: copy.actions[actionKey][language],
  };
}

function observe(topic: AdviceTopic, data: AdviceData, language: AdviceLanguage) {
  const { observation, observationWithFood } = FIXED_COPY[topic];
  const facts = factsOf(topic, data).filter((fact): fact is AdviceFact => fact !== undefined);
  const food = observationWithFood && mainFood(topic, data.foods);
  const [avg, limit] = facts.map((fact) => phraseFact(fact, language, limitSourceOf(topic, data)));
  const words: Record<string, string | undefined> = { avg, limit, food: food?.name[language] };
  const template = (food && observationWithFood) || observation;
  return {
    // In one pass, so that a food name is never read as a placeholder.
    observation: template[language].replace(/\{(\w+)\}/g, (_code, key: string) => words[key] ?? ""),
    factIds: facts.map(({ id }) => id),
    foodIds: food ? [food.id] : [],
  };
}

function limitSourceOf(topic: AdviceTopic, { limitSource }: AdviceData): LimitSource | null {
  if (topic === "salt") return limitSource.salt;
  return topic === "saturated_fat" ? limitSource.saturatedFat : null;
}

/** The food the observation names, or undefined when no food has a known amount. */
function mainFood(topic: AdviceTopic, foods: AdviceFood[]): AdviceFood | undefined {
  const amount = (food: AdviceFood): number => {
    if (topic === "salt") return food.saltG ?? 0;
    if (topic === "saturated_fat") return food.saturatedFatG ?? 0;
    if (topic === "energy") return food.calories;
    // Logged once is not a habit.
    return food.times > 1 ? food.times : 0;
  };
  return foods.reduce<AdviceFood | undefined>((top, food) => (amount(food) > (top ? amount(top) : 0) ? food : top), undefined);
}
