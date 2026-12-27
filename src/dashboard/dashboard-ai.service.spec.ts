import { Logger } from "@nestjs/common";
import { ADVICE_TOPICS } from "../advice/advice-gate";
import { DashboardAiService, DashboardAiSuggestionContext, NEUTRAL_SUGGESTION } from "./dashboard-ai.service";
import { OllamaService } from "../ollama/ollama.service";
import { UserReferenceService } from "../retrieval/user-reference.service";
import { sampleRecipeContext } from "../nutrition/__fixtures__/llm-context.fixture";

function makeCtx(): DashboardAiSuggestionContext {
  return {
    userContext: sampleRecipeContext(),
    calories: { target: 2000, consumed: 1600, burned: 0, net: 1600, remaining: 400, status: "on_track" },
    macros: {
      protein: { current: 80, target: 100 },
      carbs: { current: 180, target: 250 },
      fat: { current: 55, target: 67 },
    },
    exercise: { caloriesBurned: 0, minutes: 0, workoutCount: 0 },
    water: { currentMl: 400, targetMl: 2200 },
    remaining: 400,
    alerts: [],
  };
}

function setup(chat: jest.Mock) {
  const retrieve = jest.fn().mockResolvedValue({ text: "[1] Lower sodium meals", used: [] });
  const service = new DashboardAiService(
    { chat } as unknown as OllamaService,
    { retrieve } as unknown as UserReferenceService,
  );
  return { service, retrieve };
}

const allowed = async () => true;
const OK = '{"title":"Plan dinner","message":"Choose a low-sodium dinner."}';

describe("DashboardAiService", () => {
  it("sends only what the consent text names: an age group, no height, diet type or activity", async () => {
    const chat = jest.fn().mockResolvedValue(OK);
    const { service, retrieve } = setup(chat);
    const ctx = makeCtx();
    ctx.userContext.profile.dietType = "vegan";

    await service.buildAiSuggestion(ctx, allowed);

    const sent = JSON.stringify(chat.mock.calls[0][0]);
    const user = JSON.parse(/User \(JSON\):\n(.*)/.exec(chat.mock.calls[0][0][1].content)![1]);
    expect(user).toEqual({
      ageGroup: "30-49", sex: "female", weightKg: 72.5, goalWeightKg: 65, allergies: ["Eggs"],
      goals: ["lose_weight", "low_sodium"], healthConditions: ["hypertension"],
      nutrientLimits: expect.arrayContaining([expect.stringContaining("sodium")]), today: expect.any(Object),
    });
    expect(sent).not.toMatch(/\bage\b|\b34\b|height|\b165\b|diet_?type|vegan|fitness|exercise/i);
    // The search question is sent to the AI service too.
    expect(retrieve.mock.calls[0][0].profile.dietType).toBeNull();
  });

  it("marks the request as sensitive and logs no provider message", async () => {
    const outputs = [
      ...(["log", "warn", "error"] as const).map((level) => jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined)),
      ...(["log", "warn", "error"] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined)),
    ];
    const chat = jest.fn().mockRejectedValue(new Error("bad request: healthConditions hypertension"));

    await setup(chat).service.buildAiSuggestion(makeCtx(), allowed);

    expect(chat).toHaveBeenCalledWith(expect.any(Array), { sensitive: true });
    const logged = JSON.stringify(outputs.flatMap((output) => output.mock.calls));
    expect(logged).toContain("fallback=true");
    expect(logged).not.toMatch(/bad request|hypertension/);
    jest.restoreAllMocks();
  });

  it("sends nothing at all when permission is already gone", async () => {
    const chat = jest.fn();
    const { service, retrieve } = setup(chat);
    await service.buildAiSuggestion(makeCtx(), async () => false);
    expect(retrieve).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
  });

  it("prompt has dashboard-only data", async () => {
    const chat = jest.fn().mockResolvedValue(OK);
    const { service } = setup(chat);

    await service.buildAiSuggestion(makeCtx(), allowed);

    const user = chat.mock.calls[0][0][1].content as string;
    expect(user).toContain("Dashboard today (JSON):\n");
    expect(user).toContain('"water"');
  });

  // #37: the LLM rerank took 4-16 s of the dashboard's budget for a one-sentence suggestion.
  it("uses shared RAG with dashboard purpose, without the LLM rerank", async () => {
    const chat = jest.fn().mockResolvedValue(OK);
    const { service, retrieve } = setup(chat);

    await service.buildAiSuggestion(makeCtx(), allowed);

    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(retrieve).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "dashboard_suggestion" }),
      { skipCrossEncoder: true },
    );
    expect(chat.mock.calls[0][0][1].content).toContain("[1] Lower sodium meals");
  });

  describe("20 s budget", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });
    const later = <T>(ms: number, value: T) => () => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

    // #37: the timeout wrapped only the LLM call, so a slow retrieval let requests run 28-35 s.
    it("covers retrieval too: 15 s retrieval + 10 s LLM falls back at 20 s", async () => {
      jest.spyOn(console, "log").mockImplementation(() => undefined);
      const chat = jest.fn(later(10_000, OK));
      const retrieve = jest.fn(later(15_000, { text: "None.", used: [] }));
      const service = new DashboardAiService({ chat } as unknown as OllamaService, { retrieve } as unknown as UserReferenceService);
      const ctx = makeCtx();
      const result = service.buildAiSuggestion(ctx, allowed);
      await jest.advanceTimersByTimeAsync(20_000);
      expect(await result).toEqual(
        service.buildFallbackSuggestion({
          remaining: ctx.remaining,
          alerts: ctx.alerts,
          waterCurrentMl: ctx.water.currentMl,
          waterTargetMl: ctx.water.targetMl,
          workoutCount: ctx.exercise.workoutCount,
        }, ADVICE_TOPICS),
      );
    });

    it("still asks for permission before a send that comes after the timeout", async () => {
      jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      const chat = jest.fn();
      const retrieve = jest.fn(later(25_000, { text: "None.", used: [] }));
      const service = new DashboardAiService({ chat } as unknown as OllamaService, { retrieve } as unknown as UserReferenceService);
      let permitted = true;
      const result = service.buildAiSuggestion(makeCtx(), async () => permitted);
      await jest.advanceTimersByTimeAsync(20_000);
      await result;
      permitted = false;
      await jest.advanceTimersByTimeAsync(10_000);
      expect(chat).not.toHaveBeenCalled();
    });

    it("returns the LLM suggestion when retrieval and the LLM fit in 20 s together", async () => {
      const chat = jest.fn(later(8_000, OK));
      const retrieve = jest.fn(later(10_000, { text: "None.", used: [] }));
      const service = new DashboardAiService({ chat } as unknown as OllamaService, { retrieve } as unknown as UserReferenceService);
      const result = service.buildAiSuggestion(makeCtx(), allowed);
      await jest.advanceTimersByTimeAsync(18_000);
      expect(await result).toEqual({ title: "Plan dinner", message: "Choose a low-sodium dinner." });
    });
  });

  it("falls back when the LLM fails", async () => {
    const chat = jest.fn().mockRejectedValue(new Error("LLM unavailable"));
    const { service } = setup(chat);
    const ctx = makeCtx();

    const result = await service.buildAiSuggestion(ctx, allowed);

    expect(result).toEqual(
      service.buildFallbackSuggestion({
        remaining: ctx.remaining,
        alerts: ctx.alerts,
        waterCurrentMl: ctx.water.currentMl,
        waterTargetMl: ctx.water.targetMl,
        workoutCount: ctx.exercise.workoutCount,
      }, ADVICE_TOPICS),
    );
  });

  describe("prepared sentences for people allowed only some topics", () => {
    const service = setup(jest.fn()).service;
    const goodDay = { remaining: 400, alerts: [], waterCurrentMl: 2000, waterTargetMl: 2200, workoutCount: 1 };
    const heartTopics = ["salt", "saturated_fat", "habit"] as const;

    it.each([
      ["over the calorie target", { remaining: -100 }, "Calorie budget"],
      ["low on water", { waterCurrentMl: 400 }, "Hydration"],
      ["without exercise", { workoutCount: 0 }, "Movement"],
      ["on track", {}, "Great progress"],
    ])("keeps quiet about someone %s", (_case, day, title) => {
      expect(service.buildFallbackSuggestion({ ...goodDay, ...day }, ADVICE_TOPICS).title).toBe(title);
      expect(service.buildFallbackSuggestion({ ...goodDay, ...day }, heartTopics)).toEqual(NEUTRAL_SUGGESTION);
    });
  });
});
