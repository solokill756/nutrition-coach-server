import { FIXED_COPY } from "./fixed-copy";
import { phraseFact, phraseWeightJa } from "./phrases";
import type { AdviceData, AdviceFood, AdviceGate, AdviceLanguage, AdviceTopic, FactKind, LimitSource } from "./types";

/** Advice already shown. `actionKey` is null when AI wrote it. */
export type RecentAdvice = {
  dateKey: string;
  topic: AdviceTopic;
  actionKey: string | null;
  action: string;
  feedback: "helpful" | "not_for_me" | null;
};

/** What the app says about a topic, whoever writes the action. */
export type TopicText = { topic: AdviceTopic; title: string; observation: string; factIds: string[] };
type FixedAdvice = TopicText & { actionKey: string; action: string };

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
export const ACTION_REST_DAYS = 7;
export const REJECTED_DAYS = 28;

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

const lastUsed = (recent: RecentAdvice[], todayKey: string, actionKey: string) =>
  lastShown(recent, todayKey, (advice) => advice.actionKey === actionKey);

const findFact = (data: AdviceData, kind: FactKind) => data.facts.find((fact) => fact.kind === kind);

/** What the gate allows, without weight for a person who lost weight fast. */
const allowedTopics = (gate: AdviceGate, { weighIns }: AdviceData): AdviceTopic[] =>
  gate.topics.filter((topic) => !(topic === "weight" && weighIns.fastLoss));

/** The prepared actions that suit the person today. */
export const actionKeysOf = (topic: AdviceTopic, { weighIns }: AdviceData): string[] =>
  Object.keys(FIXED_COPY[topic].actions).filter((key) => !(key === "weight_weekly" && weighIns.today));

/** The topics that may be shown today, best first. Empty only when the gate allows none. */
export function usableTopics(gate: AdviceGate, data: AdviceData, recent: RecentAdvice[], todayKey: string): AdviceTopic[] {
  const lastDay = (topic: AdviceTopic) => lastShown(recent, todayKey, (advice) => advice.topic === topic);
  const calm = [...CALM_TOPICS].sort((a, b) => (lastDay(a) === lastDay(b) ? 0 : lastDay(b) - lastDay(a)));
  const allowed = allowedTopics(gate, data);
  const usable = [...OVER_LIMIT_TOPICS, ...calm].filter((topic) => {
    const facts = TOPIC_FACTS[topic].map((kind) => findFact(data, kind));
    return allowed.includes(topic) && facts.every(Boolean) && (!OVER_LIMIT_TOPICS.includes(topic) || facts[0]?.over);
  });

  const isStreak = (topic: AdviceTopic) => STREAK_DAYS.every((ago) =>
    recent.some((advice) => advice.topic === topic && daysBefore(todayKey, advice.dateKey) === ago));
  const others = usable.filter((topic) => !isStreak(topic));
  // Repeating a topic is better than repeating an action within a week or bringing back a rejected one.
  const canReplace = others.some((topic) => actionKeysOf(topic, data).some((key) =>
    lastUsed(recent, todayKey, key) >= ACTION_REST_DAYS && !isRejected(recent, todayKey, key)));
  return canReplace ? others : usable;
}

/** Picks prepared advice from `topics`, best first. The same input always gives the same answer. */
export function pickFixedAdvice(
  topics: AdviceTopic[], data: AdviceData, recent: RecentAdvice[], language: AdviceLanguage, todayKey: string,
): FixedAdvice {
  const candidates = topics.flatMap((topic) =>
    actionKeysOf(topic, data).map((actionKey) => ({
      topic,
      actionKey,
      lastDay: lastUsed(recent, todayKey, actionKey),
      rejected: isRejected(recent, todayKey, actionKey),
    })));
  if (candidates.length === 0) throw new Error("No advice topic to choose from");

  const leastRecent = (list: typeof candidates) =>
    list.reduce<(typeof candidates)[number] | undefined>((best, next) => (best && best.lastDay >= next.lastDay ? best : next), undefined);
  const wanted = candidates.filter(({ rejected }) => !rejected);
  const rested = wanted.filter(({ lastDay }) => lastDay >= ACTION_REST_DAYS);
  const { topic, actionKey } =
    leastRecent(rested.filter((candidate) => candidate.topic === rested[0].topic)) ?? leastRecent(wanted) ?? leastRecent(candidates)!;

  return buildFixedAdvice(topic, actionKey, data, language);
}

/** One chosen action below the current figures. Throws when a figure the topic needs is missing. */
export function buildFixedAdvice(
  topic: AdviceTopic, actionKey: string, data: AdviceData, language: AdviceLanguage,
): FixedAdvice {
  const action = FIXED_COPY[topic].actions[actionKey];
  if (!action) throw new Error(`No action ${actionKey} for the topic ${topic}`);
  return { ...topicText(topic, data, language), actionKey, action: action[language] };
}

/** The title and the observation with the current figures. Throws when a figure the topic needs is missing. */
export function topicText(topic: AdviceTopic, data: AdviceData, language: AdviceLanguage): TopicText {
  const { title, observation, observationWithFood } = FIXED_COPY[topic];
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
    topic,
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
