import { type AdviceAiCalls, MAX_CALLS_PER_DAY } from "./advice-ai-call.service";
import { LIMIT_KINDS } from "./advice-facts";
import { ADVICE_ADULT_AGE, adviceGate, EAT_LESS_TOPICS } from "./advice-gate";
import { mentionsAllergen } from "./allergy-words";
import { allowedTopics, type FixedAdvice, limitSourceOf, type RecentAdvice } from "./fixed-advice";
import { phraseFigure } from "./phrases";
import type { AdviceData, AdviceFact, AdviceGate, AdviceLanguage, AdviceTopic, FactKind, LimitSource } from "./types";

export type AdviceFeedback = "helpful" | "not_for_me";
type FigureView = { kind: FactKind; text: string };
type FoodView = { name: string; saltG: number | null; saturatedFatG: number | null; calories: number };
export type AdviceSource = { title: string; url: string | null };

/** What the app receives. */
export type AdviceView = {
  id: number | null;
  origin: "ai" | "fixed" | "figures_only" | "not_enough_data";
  language: AdviceLanguage;
  dateKey: string;
  topic: AdviceTopic | null;
  title: string | null;
  observation: string | null;
  action: string | null;
  figures: FigureView[];
  foods: FoodView[];
  coverage: number | null;
  limitSource: LimitSource | null;
  sources: AdviceSource[];
  daysNeeded: number;
  hasAllergies: boolean;
  askDoctor: boolean;
  consent: boolean | null;
  /** Whether this person could get AI advice after agreeing to it, once the diary has enough full days. */
  aiAvailable: boolean;
  canGenerate: boolean;
  feedback: AdviceFeedback | null;
};

/** The advice as it was shown, stored so that AI advice reads the same later. */
export type AdviceContent = {
  title: string;
  observation: string;
  action: string;
  figures: FigureView[];
  foods: FoodView[];
  /** The foods the text itself names. */
  namedFoods: string[];
  coverage: number | null;
  limitSource: LimitSource | null;
  sources: AdviceSource[];
  /** Prepared advice this row held earlier the same day, before its topic had to change. */
  earlier?: Omit<RecentAdvice, "dateKey">[];
};

export type StoredAdvice = {
  id: number;
  dateKey: string;
  language: AdviceLanguage;
  origin: "ai" | "fixed";
  topic: AdviceTopic;
  actionKey: string | null;
  content: AdviceContent;
  diaryKey: string;
  profileKey: string;
  feedback: AdviceFeedback | null;
  createdAt: Date;
};

/** Everything that decides what one person sees today. `data.facts` only has the figures they may see. */
export type AdviceContext = {
  userId: number;
  language: AdviceLanguage;
  dateKey: string;
  data: AdviceData;
  gate: AdviceGate;
  consent: boolean | null;
  /** Newest first. */
  stored: StoredAdvice[];
  aiEnabled: boolean;
  aiCalls: AdviceAiCalls;
};

export const FULL_DAYS_NEEDED = 3;
const AI_REST_MS = 3 * 60 * 60 * 1000;

const COMPARISONS = new Set<FactKind>([...LIMIT_KINDS, "energy_left"]);
// These stay as they are all day, unless an earlier day, a limit or a target changed. A new meal moves none of them.
const LASTING_FIGURES = new Set<FactKind>([...LIMIT_KINDS, "salt_avg", "sat_fat_avg", "energy_avg", "water_avg"]);
// Food figures explain nothing about these.
const TOPICS_WITHOUT_FOODS = new Set<AdviceTopic>(["weight", "water"]);

const allergiesOf = ({ profile }: AdviceData) => profile.allergies.filter((allergy) => allergy.trim() !== "");

/** The figures a person may see. Without advice they are plain amounts, never compared with a limit. */
export function visibleFacts(facts: AdviceFact[], gate: AdviceGate): AdviceFact[] {
  if (gate.mode === "advice") return facts.filter(({ topic }) => gate.topics.includes(topic));
  return facts.filter(({ kind, topic }) => !COMPARISONS.has(kind) && !(gate.blockEatLess && EAT_LESS_TOPICS.has(topic)));
}

const figuresOf = (facts: AdviceFact[], data: AdviceData, language: AdviceLanguage): FigureView[] =>
  facts.map((fact) => ({ kind: fact.kind, text: phraseFigure(fact, language, limitSourceOf(fact.topic, data)) }));

/** Everything shown with one piece of advice, whoever wrote it. */
export function adviceContent(
  advice: Omit<FixedAdvice, "actionKey">, data: AdviceData, language: AdviceLanguage, sources: AdviceSource[] = [],
): AdviceContent {
  const { topic, title, observation, action, factIds, foodIds } = advice;
  const facts = data.facts.filter(({ id }) => factIds.includes(id));
  const named = data.foods.filter(({ id }) => foodIds.includes(id));
  const comparesNutrient = facts.some(({ kind }) => kind === "salt_limit" || kind === "sat_fat_limit");
  return {
    title,
    observation,
    action,
    figures: figuresOf(facts, data, language),
    foods: (TOPICS_WITHOUT_FOODS.has(topic) ? named : data.foods).map(({ name, saltG, saturatedFatG, calories }) =>
      ({ name: name[language], saltG, saturatedFatG, calories })),
    namedFoods: named.map(({ name }) => name[language]),
    coverage: coverageOf(topic, data),
    limitSource: comparesNutrient ? limitSourceOf(topic, data) : null,
    sources,
  };
}

function coverageOf(topic: AdviceTopic, { coverage }: AdviceData): number | null {
  if (topic === "salt") return coverage.salt;
  return topic === "saturated_fat" ? coverage.saturatedFat : null;
}

const isCurrentFood = (name: string, { data, language }: AdviceContext) =>
  data.foods.some((food) => food.name[language] === name);

/** Whether stored AI advice may be shown now. */
export const canShowAi = (advice: StoredAdvice, context: AdviceContext): boolean =>
  suitsPerson(advice, context) && matchesDiary(advice, context);

/** Whether the text is still true: its averages, limits and targets read the same, and the diary still has its foods. */
function matchesDiary({ topic, content }: StoredAdvice, { data, gate, language }: AdviceContext): boolean {
  const current = figuresOf(data.facts, data, language);
  return allowedTopics(gate, data).includes(topic)
    && content.figures.every(({ kind, text }) =>
      !LASTING_FIGURES.has(kind) || current.some((figure) => figure.kind === kind && figure.text === text))
    && content.namedFoods.every((name) => data.loggedNames[language].includes(name));
}

/**
 * Whether stored AI advice still suits the person. The current foods were checked against the allergies just now,
 * so for a person with an allergy a food that is no longer among them must not be named.
 */
function suitsPerson(advice: StoredAdvice, context: AdviceContext): boolean {
  const { data, gate, consent, language, dateKey, aiEnabled } = context;
  // The switch is also the emergency stop.
  if (!aiEnabled || consent !== true || !gate.aiAllowed) return false;
  if (advice.origin !== "ai" || advice.dateKey !== dateKey || advice.language !== language) return false;
  if (advice.profileKey !== data.profileKey) return false;

  const allergies = allergiesOf(data);
  if (allergies.length === 0) return true;
  const { title, observation, action, namedFoods } = advice.content;
  return namedFoods.every((name) => isCurrentFood(name, context))
    && ![title, observation, action, ...namedFoods].some((text) => mentionsAllergen(text, allergies));
}

/** Whether the AI may be asked now. */
export function canGenerate(context: AdviceContext): boolean {
  const { aiEnabled, gate, consent, data, stored, language, dateKey, aiCalls } = context;
  if (!aiEnabled || !gate.aiAllowed || consent !== true || data.fullDays < FULL_DAYS_NEEDED) return false;
  const now = Date.now();
  const isRested = (writtenAt: Date) => now - writtenAt.getTime() >= AI_REST_MS;
  const isOutdated = (writtenAt: Date, diaryKey: string) => isRested(writtenAt) && diaryKey !== data.diaryKey;

  const { used, isRunning, last } = aiCalls;
  if (isRunning || used >= MAX_CALLS_PER_DAY) return false;
  const shown = stored.find((advice) => canShowAi(advice, context));
  if (shown && !isOutdated(shown.createdAt, shown.diaryKey)) return false;
  // A call that died on the way may be repeated at once.
  if (!last || !last.isOver) return true;
  if (last.language !== language || isOutdated(last.at, last.diaryKey)) return true;
  // What the last call wrote may no longer be shown: at once when it stopped suiting the person, for example since an
  // allergy was added, and after the usual rest when only a figure or food changed. A failed call wrote nothing.
  return stored.some((advice) => advice.origin === "ai" && advice.dateKey === dateKey && advice.language === language
    && advice.createdAt >= last.at && (!suitsPerson(advice, context) || (isRested(last.at) && !canShowAi(advice, context))));
}

function emptyView(context: AdviceContext, origin: AdviceView["origin"]): AdviceView {
  const { language, dateKey, data, consent, aiEnabled, gate } = context;
  return {
    id: null, origin, language, dateKey, topic: null, title: null, observation: null, action: null, figures: [], foods: [],
    coverage: null, limitSource: null, sources: [], daysNeeded: 0, hasAllergies: allergiesOf(data).length > 0,
    askDoctor: false, consent, aiAvailable: aiEnabled && gate.aiAllowed, canGenerate: canGenerate(context), feedback: null,
  };
}

export function figuresOnlyView(context: AdviceContext): AdviceView {
  const { data, language } = context;
  // Would an adult with the same conditions get advice? If not, the conditions are a reason, whatever the age.
  const askDoctor = adviceGate({ ...data.profile, age: ADVICE_ADULT_AGE }).mode === "figures_only";
  return { ...emptyView(context, "figures_only"), figures: figuresOf(data.facts, data, language), askDoctor };
}

export function notEnoughDataView(context: AdviceContext): AdviceView {
  return { ...emptyView(context, "not_enough_data"), daysNeeded: FULL_DAYS_NEEDED - context.data.fullDays };
}

export function adviceView(
  context: AdviceContext,
  { id, origin, topic, content, feedback }: Pick<StoredAdvice, "origin" | "topic" | "content" | "feedback"> & { id: number | null },
): AdviceView {
  const { title, observation, action, figures, foods, coverage, limitSource, sources } = content;
  const view = emptyView(context, origin);
  return {
    ...view, id, topic, title, observation, action, figures, coverage, limitSource, sources, feedback,
    // The label of a food in stored advice may have changed since.
    foods: view.hasAllergies ? foods.filter(({ name }) => isCurrentFood(name, context)) : foods,
  };
}
