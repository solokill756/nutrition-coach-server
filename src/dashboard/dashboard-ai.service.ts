import { Injectable } from "@nestjs/common";
import { ADVICE_TOPICS } from "../advice/advice-gate";
import type { AdviceTopic } from "../advice/types";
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

/** Prepared text only. The AI writes the eating advice (AdviceModule) and nothing here. */
@Injectable()
export class DashboardAiService {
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

    // Praise covers the whole day, so it needs every topic and no alert.
    if (topics.length < ADVICE_TOPICS.length || alerts.length > 0) return NEUTRAL_SUGGESTION;

    return {
      title: "Great progress",
      message: "You are on track today. Keep balanced meals and stay hydrated.",
    };
  }
}
