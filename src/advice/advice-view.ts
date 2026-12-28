import { type AdviceAiCalls, MAX_CALLS_PER_DAY } from "./advice-ai-call.service";
import { LIMIT_KINDS } from "./advice-facts";
import { ADULT_AGE } from "../nutrition/safe-targets";
import { adviceGate, EAT_LESS_TOPICS } from "./advice-gate";
import { adviceQuestion } from "./advice-question";
import { allowedTopics, limitSourceOf, type RecentAdvice, topicText, usableTopics } from "./advice-topics";
import { mentionsAllergen } from "./allergy-words";
import { phraseFigure } from "./phrases";
import type { AdviceData, AdviceFact, AdviceGate, AdviceLanguage, AdviceTopic, FactKind, LimitSource } from "./types";

/**
 * Where the AI stands with the advice of today. null: the advice is there, or the AI is not to be asked.
 * `due`: the app asks for it by itself. `failed`: the last turn gave nothing, and only the person may ask again.
 * `used_up`: there is no turn left today.
 */
export type AiState = "due" | "running" | "failed" | "used_up" | null;
type FigureView = { kind: FactKind; text: string };
type FoodView = { name: string; saltG: number | null; saturatedFatG: number | null; calories: number };

/** What the app receives. */
export type AdviceView = {
  id: number | null;
  origin: "ai" | "figures_only" | "not_enough_data";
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
  /** Always empty. Installed apps still read it. */
  sources: [];
  daysNeeded: number;
  hasAllergies: boolean;
  askDoctor: boolean;
  consent: boolean | null;
  /** Whether this person could get AI advice after agreeing to it, once the diary has enough full days. */
  aiAvailable: boolean;
  aiState: AiState;
  /** Whether `aiState` is `due`, for installed apps that do not know the state. */
  canGenerate: boolean;
};

/** What AI adds to the words of the app. `namedFoods` are the foods in the action, by their names in the diary. */
export type AiAction = { topic: AdviceTopic; action: string; namedFoods: string[] };

/** The advice as it was shown. Later only the parts of AiAction are read again: the rest follows the current data. */
export type AdviceContent = {
  title: string;
  observation: string;
  action: string;
  figures: FigureView[];
  foods: FoodView[];
  namedFoods: string[];
  coverage: number | null;
  limitSource: LimitSource | null;
};

export type StoredAdvice = {
  id: number;
  dateKey: string;
  language: AdviceLanguage;
  /** "fixed": a sentence of the app itself, from an earlier version. Never shown any more. */
  origin: "ai" | "fixed";
  topic: AdviceTopic;
  content: AdviceContent;
  profileKey: string;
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

const COMPARISONS = new Set<FactKind>([...LIMIT_KINDS, "energy_left"]);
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

/** The action of AI below the words of the app, which state the current figures. The topic must be a usable one. */
export function aiContent({ topic, action, namedFoods }: AiAction, data: AdviceData, language: AdviceLanguage): AdviceContent {
  const { title, observation, factIds } = topicText(topic, data, language);
  const facts = data.facts.filter(({ id }) => factIds.includes(id));
  const comparesNutrient = facts.some(({ kind }) => kind === "salt_limit" || kind === "sat_fat_limit");
  return {
    title,
    observation,
    action,
    figures: figuresOf(facts, data, language),
    foods: TOPICS_WITHOUT_FOODS.has(topic) ? [] : data.foods.map(({ name, saltG, saturatedFatG, calories }) =>
      ({ name: name[language], saltG, saturatedFatG, calories })),
    namedFoods,
    coverage: coverageOf(topic, data),
    limitSource: comparesNutrient ? limitSourceOf(topic, data) : null,
  };
}

function coverageOf(topic: AdviceTopic, { coverage }: AdviceData): number | null {
  if (topic === "salt") return coverage.salt;
  return topic === "saturated_fat" ? coverage.saturatedFat : null;
}

/** What was shown before, for choosing something else. */
export const recentAdvice = (stored: StoredAdvice[]): RecentAdvice[] =>
  stored.map(({ dateKey, topic, content }) => ({ dateKey, topic, action: content.action }));

/** What the AI would be asked now, or null when it has nothing to choose from. */
export const questionNow = ({ gate, data, stored, dateKey }: AdviceContext) =>
  adviceQuestion(gate, data, recentAdvice(stored), dateKey);

/** Whether stored AI advice may be shown now. */
export const canShowAi = (advice: StoredAdvice, context: AdviceContext): boolean =>
  suitsPerson(advice, context) && matchesDiary(advice, context);

/** Whether its topic is still one for today, and its food still in the diary and one that may be named. */
const matchesDiary = ({ topic, content }: StoredAdvice, { data, gate, language, dateKey }: AdviceContext): boolean =>
  usableTopics(gate, data, [], dateKey).includes(topic)
    && content.namedFoods.every((name) => data.safeNames[language].includes(name));

/** Whether stored AI advice still suits the person. */
function suitsPerson(advice: StoredAdvice, context: AdviceContext): boolean {
  const { data, gate, consent, language, dateKey, aiEnabled } = context;
  // The switch is also the emergency stop.
  if (!aiEnabled || consent !== true || !gate.aiAllowed) return false;
  if (advice.origin !== "ai" || advice.dateKey !== dateKey || advice.language !== language) return false;
  if (advice.profileKey !== data.profileKey) return false;

  const { action, namedFoods } = advice.content;
  return ![action, ...namedFoods].some((text) => mentionsAllergen(text, allergiesOf(data)));
}

export function aiState(context: AdviceContext): AiState {
  const { aiEnabled, gate, consent, data, stored, language, dateKey, aiCalls: { used, isRunning, last } } = context;
  if (!aiEnabled || !gate.aiAllowed || consent !== true || data.fullDays < FULL_DAYS_NEEDED) return null;
  if (stored.some((advice) => canShowAi(advice, context)) || !questionNow(context)) return null;
  if (isRunning) return "running";
  if (used >= MAX_CALLS_PER_DAY) return "used_up";
  // A turn that is not over died on the way, and nobody was told that it failed.
  if (!last || !last.isOver || last.language !== language) return "due";
  // What the last turn wrote may not be shown any more, for example since an allergy was added.
  const hasWritten = stored.some((advice) => advice.origin === "ai" && advice.dateKey === dateKey && advice.language === language
    && advice.createdAt >= last.at);
  return hasWritten ? "due" : "failed";
}

function emptyView(context: AdviceContext, origin: AdviceView["origin"]): AdviceView {
  const { language, dateKey, data, consent, aiEnabled, gate } = context;
  const state = aiState(context);
  return {
    id: null, origin, language, dateKey, topic: null, title: null, observation: null, action: null, figures: [], foods: [],
    coverage: null, limitSource: null, sources: [], daysNeeded: 0, hasAllergies: allergiesOf(data).length > 0,
    askDoctor: false, consent, aiAvailable: aiEnabled && gate.aiAllowed, aiState: state, canGenerate: state === "due",
  };
}

/** For a person who gets no advice at all, and for anyone else while there is none from the AI. */
export function figuresOnlyView(context: AdviceContext): AdviceView {
  const { data, gate, language } = context;
  const allowed = allowedTopics(gate, data);
  const facts = gate.mode === "advice" ? data.facts.filter(({ topic }) => allowed.includes(topic)) : data.facts;
  // Would an adult with the same conditions get advice? If not, the conditions are a reason, whatever the age.
  const askDoctor = adviceGate({ ...data.profile, age: ADULT_AGE }).mode === "figures_only";
  return { ...emptyView(context, "figures_only"), figures: figuresOf(facts, data, language), askDoctor };
}

export function notEnoughDataView(context: AdviceContext): AdviceView {
  return { ...emptyView(context, "not_enough_data"), daysNeeded: FULL_DAYS_NEEDED - context.data.fullDays };
}

export function adviceView(context: AdviceContext, { id, topic, content }: StoredAdvice): AdviceView {
  const { data, language } = context;
  const { title, observation, action, figures, foods, coverage, limitSource } = aiContent({ ...content, topic }, data, language);
  return { ...emptyView(context, "ai"), id, topic, title, observation, action, figures, foods, coverage, limitSource };
}
