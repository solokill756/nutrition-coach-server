import { ADVICE_ADULT_AGE, adviceGate, EAT_LESS_TOPICS } from "./advice-gate";
import { mentionsAllergen } from "./allergy-words";
import { type FixedAdvice, limitSourceOf, type RecentAdvice } from "./fixed-advice";
import { phraseFact } from "./phrases";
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
  /** Whether this person would get AI advice after agreeing to it. */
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
  profileKey: string;
  feedback: AdviceFeedback | null;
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
};

export const FULL_DAYS_NEEDED = 3;

const COMPARISONS = new Set<FactKind>(["salt_limit", "sat_fat_limit", "energy_target", "energy_left", "water_target"]);
// Food figures explain nothing about these.
const TOPICS_WITHOUT_FOODS = new Set<AdviceTopic>(["weight", "water"]);

const allergiesOf = ({ profile }: AdviceData) => profile.allergies.filter((allergy) => allergy.trim() !== "");

/** The figures a person may see. Without advice they are plain amounts, never compared with a limit. */
export function visibleFacts(facts: AdviceFact[], gate: AdviceGate): AdviceFact[] {
  if (gate.mode === "advice") return facts.filter(({ topic }) => gate.topics.includes(topic));
  return facts.filter(({ kind, topic }) => !COMPARISONS.has(kind) && !(gate.blockEatLess && EAT_LESS_TOPICS.has(topic)));
}

const figuresOf = (facts: AdviceFact[], data: AdviceData, language: AdviceLanguage): FigureView[] =>
  facts.map((fact) => ({ kind: fact.kind, text: phraseFact(fact, language, limitSourceOf(fact.topic, data)) }));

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

/**
 * Whether stored AI advice still suits the person. The current foods were checked against the allergies just now,
 * so for a person with an allergy a food that is no longer among them must not be named.
 */
export function canShowAi(advice: StoredAdvice, context: AdviceContext): boolean {
  const { data, gate, consent, language, dateKey } = context;
  if (consent !== true || !gate.aiAllowed) return false;
  if (advice.origin !== "ai" || advice.dateKey !== dateKey || advice.language !== language) return false;
  if (advice.profileKey !== data.profileKey) return false;

  const allergies = allergiesOf(data);
  if (allergies.length === 0) return true;
  const { title, observation, action, namedFoods } = advice.content;
  return namedFoods.every((name) => isCurrentFood(name, context))
    && ![title, observation, action, ...namedFoods].some((text) => mentionsAllergen(text, allergies));
}

function emptyView({ language, dateKey, data, consent }: AdviceContext, origin: AdviceView["origin"]): AdviceView {
  return {
    id: null, origin, language, dateKey, topic: null, title: null, observation: null, action: null, figures: [], foods: [],
    coverage: null, limitSource: null, sources: [], daysNeeded: 0, hasAllergies: allergiesOf(data).length > 0,
    askDoctor: false, consent, aiAvailable: false, canGenerate: false, feedback: null,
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
