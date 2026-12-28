import { ADVICE_TOPICS } from "../advice/advice-gate";
import type { DashboardAlert } from "./dashboard-alert.service";
import { DashboardAiService, NEUTRAL_SUGGESTION } from "./dashboard-ai.service";

describe("DashboardAiService prepared sentences", () => {
  const service = new DashboardAiService();
  const goodDay = { remaining: 400, alerts: [] as DashboardAlert[], waterCurrentMl: 2000, waterTargetMl: 2200, workoutCount: 1 };
  const heartTopics = ["salt", "saturated_fat", "habit"] as const;

  it.each([
    ["over the calorie target", { remaining: -100 }, "Calorie budget"],
    ["low on water", { waterCurrentMl: 400 }, "Hydration"],
    ["without exercise", { workoutCount: 0 }, "Movement"],
    ["on track", {}, "Great progress"],
  ])("keeps quiet about someone %s unless every topic is allowed", (_case, day, title) => {
    expect(service.buildFallbackSuggestion({ ...goodDay, ...day }, ADVICE_TOPICS).title).toBe(title);
    expect(service.buildFallbackSuggestion({ ...goodDay, ...day }, heartTopics)).toEqual(NEUTRAL_SUGGESTION);
  });

  it.each(["warning", "critical"] as const)("does not praise a day with a %s alert", (severity) => {
    const alerts = [{ nutrientType: "saturatedFat", severity }] as DashboardAlert[];
    expect(service.buildFallbackSuggestion({ ...goodDay, alerts }, ADVICE_TOPICS)).toEqual(NEUTRAL_SUGGESTION);
  });
});
