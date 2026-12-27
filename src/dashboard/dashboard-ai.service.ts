import { Injectable, Logger } from "@nestjs/common";
import { ADVICE_TOPICS } from "../advice/advice-gate";
import { ageGroup } from "../advice/age-group";
import type { AdviceTopic } from "../advice/types";
import { OllamaService } from "../ollama/ollama.service";
import { UserReferenceService } from "../retrieval/user-reference.service";
import { ragQueryInputFromContext } from "../retrieval/personalized-rag-query";
import type { RecipeGenerationContext } from "../nutrition/user-context.service";
import { buildLlmUserProfile } from "../nutrition/llm-user-profile";
import { DashboardAlert } from "./dashboard-alert.service";

export type DashboardAiSuggestion = {
  title: string;
  message: string;
};

/** For people with no prepared sentence on a topic they are allowed: no comparison with a target. */
export const NEUTRAL_SUGGESTION: DashboardAiSuggestion = {
  title: "Daily summary",
  message: "Ask your doctor or dietitian which targets suit you.",
};

export type DashboardAiSuggestionContext = {
  userContext: RecipeGenerationContext;
  calories: {
    target: number;
    consumed: number;
    burned: number;
    net: number;
    remaining: number;
    status: string;
  };
  macros: {
    protein: { current: number; target: number };
    carbs: { current: number; target: number };
    fat: { current: number; target: number };
  };
  exercise: {
    caloriesBurned: number;
    minutes: number;
    workoutCount: number;
  };
  water: {
    currentMl: number;
    targetMl: number;
  };
  remaining: number;
  alerts: DashboardAlert[];
};

const AI_SUGGESTION_TIMEOUT_MS = 20000;
const AI_SUGGESTION_TITLE_MAX = 40;
const AI_SUGGESTION_MESSAGE_MAX = 180;

@Injectable()
export class DashboardAiService {
  private readonly logger = new Logger(DashboardAiService.name);

  constructor(
    private readonly ollamaService: OllamaService,
    private readonly userReferenceService: UserReferenceService,
  ) {}

  /**
   * `maySend` is asked right before each step that sends data to the AI service, because consent or the
   * profile can change during the slow reads.
   */
  async buildAiSuggestion(
    ctx: DashboardAiSuggestionContext, maySend: () => Promise<boolean>,
  ): Promise<DashboardAiSuggestion> {
    const fallback = this.buildFallbackSuggestion({
      remaining: ctx.remaining,
      alerts: ctx.alerts,
      waterCurrentMl: ctx.water.currentMl,
      waterTargetMl: ctx.water.targetMl,
      workoutCount: ctx.exercise.workoutCount,
    }, ADVICE_TOPICS);
    // One budget for retrieval and the LLM call: past it the fallback is returned right away.
    const startedAt = Date.now();
    let usedFallback = false;
    try {
      const raw = await this.withTimeout(this.requestSuggestion(ctx, maySend), AI_SUGGESTION_TIMEOUT_MS);
      const parsed = raw == null ? null : this.parseAiSuggestion(raw);
      usedFallback = parsed == null;
      return parsed ?? fallback;
    } catch {
      usedFallback = true;
      // No error message: the provider may repeat the prompt in it.
      this.logger.warn("AI suggestion failed. Using the prepared text.");
      return fallback;
    } finally {
      this.logger.log(`[DASHBOARD-AI] latencyMs=${Date.now() - startedAt} fallback=${usedFallback}`);
    }
  }

  /**
   * Retrieval plus the LLM call; not cancelled when the budget runs out, its result is just ignored.
   * null: permission is gone, so nothing was sent.
   */
  private async requestSuggestion(
    ctx: DashboardAiSuggestionContext, maySend: () => Promise<boolean>,
  ): Promise<string | null> {
    // Retrieval can ask the AI service to rephrase the search question.
    if (!(await maySend())) return null;
    const query = ragQueryInputFromContext(ctx.userContext, "dashboard_suggestion");
    // No LLM rerank: it took 4-16 s of the budget for a one-sentence suggestion (#37).
    const references = await this.userReferenceService.retrieve(
      { ...query, profile: { ...query.profile, dietType: null } },
      { skipCrossEncoder: true },
    );
    const systemPrompt = [
      "You are a concise nutrition coach for a daily dashboard.",
      "Return JSON only with exactly this shape: {\"title\":\"short title\",\"message\":\"one practical sentence\"}.",
      "Do not include markdown, code fences, medical diagnosis, treatment advice, or medication advice.",
      "Keep the title under 40 characters and the message under 180 characters.",
      "Base the suggestion only on the dashboard summary and retrieved reference snippets provided by the server.",
      "Do not state any number that is not in the dashboard summary or the references.",
      "If references are empty or not relevant, use only the dashboard summary.",
    ].join("\n");

    const userPrompt = [
      "Create one practical suggestion for today from this dashboard context.",
      this.formatUser(ctx.userContext),
      // Compact JSON: indentation is pure token overhead for the model.
      `Dashboard today (JSON):\n${JSON.stringify({
        calories: ctx.calories,
        macros: ctx.macros,
        water: ctx.water,
        alerts: ctx.alerts.map((a) => ({
          nutrient: a.nutrientType,
          severity: a.severity,
          current: a.current,
          limit: a.limit,
          unit: a.unit,
          percent: a.percent,
        })),
      })}`,
      `Retrieved reference snippets:\n${references.text}`,
    ].join("\n\n");

    if (!(await maySend())) return null;
    return this.ollamaService.chat([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ], { sensitive: true });
  }

  /** Only what the consent text names, so less than the recipe prompts send. */
  private formatUser(context: RecipeGenerationContext): string {
    const user = buildLlmUserProfile(context);
    return `User (JSON):\n${JSON.stringify({
      ageGroup: ageGroup(user.age),
      sex: user.sex,
      weightKg: user.weightKg,
      goalWeightKg: user.goalWeightKg,
      allergies: user.allergies,
      goals: user.goals,
      healthConditions: user.healthConditions,
      nutrientLimits: user.nutrientLimits,
      today: user.today,
    })}`;
  }

  /** The first prepared sentence that fits the day and is about an allowed topic. */
  buildFallbackSuggestion(ctx: {
    remaining: number;
    alerts: DashboardAlert[];
    waterCurrentMl: number;
    waterTargetMl: number;
    workoutCount: number;
  }, topics: readonly AdviceTopic[]): DashboardAiSuggestion {
    const { remaining, alerts, waterCurrentMl, waterTargetMl, workoutCount } = ctx;

    if (topics.includes("energy") && remaining < 0) {
      return {
        title: "Calorie budget",
        message: "You exceeded your calorie target. Consider a lighter next meal.",
      };
    }

    const sodiumRed = alerts.some(
      (a) => a.severity === "critical" && a.nutrientType === "sodium",
    );
    if (topics.includes("salt") && sodiumRed) {
      return {
        title: "Dinner suggestion",
        message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
      };
    }

    if (topics.includes("water") && waterTargetMl > 0 && waterCurrentMl < waterTargetMl * 0.5) {
      return {
        title: "Hydration",
        message: "You are under half your water goal. Drink a glass of water soon.",
      };
    }

    // The new advice also counts a walk as advice about weight.
    if (topics.includes("weight") && workoutCount === 0) {
      return {
        title: "Movement",
        message: "No exercise logged today yet. A short walk can help energy and mood.",
      };
    }

    // Praise covers the whole day, so it needs every topic.
    if (topics.length < ADVICE_TOPICS.length) return NEUTRAL_SUGGESTION;

    return {
      title: "Great progress",
      message: "You are on track today. Keep balanced meals and stay hydrated.",
    };
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`AI suggestion timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeoutHandle != null) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  private parseAiSuggestion(raw: string): DashboardAiSuggestion | null {
    const jsonText = this.extractJsonObject(raw);
    if (jsonText == null) {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(jsonText);
      if (!this.isRecord(parsed)) {
        return null;
      }

      const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
      const message = typeof parsed.message === "string" ? parsed.message.trim() : "";
      if (!title || !message) {
        return null;
      }

      return {
        title: this.truncateForSuggestion(title, AI_SUGGESTION_TITLE_MAX),
        message: this.truncateForSuggestion(message, AI_SUGGESTION_MESSAGE_MAX),
      };
    } catch {
      return null;
    }
  }

  private extractJsonObject(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) {
      return null;
    }

    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const candidate = fenced?.[1]?.trim() ?? trimmed;
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) {
      return null;
    }
    return candidate.slice(start, end + 1);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private truncateForSuggestion(value: string, maxLength: number): string {
    const normalized = value.replace(/\s+/g, " ").trim();
    if (normalized.length <= maxLength) {
      return normalized;
    }
    return normalized.slice(0, maxLength).trimEnd();
  }
}
