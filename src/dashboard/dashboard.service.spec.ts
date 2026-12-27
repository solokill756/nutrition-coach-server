import { Logger } from "@nestjs/common";
import { AdviceConsentService } from "../advice/advice-consent.service";
import { AdviceProfileService } from "../advice/advice-profile.service";
import { DashboardService } from "./dashboard.service";
import { DashboardAlertService } from "./dashboard-alert.service";
import { DashboardAiService } from "./dashboard-ai.service";
import { OllamaService } from "../ollama/ollama.service";
import { UserReferenceService } from "../retrieval/user-reference.service";
import { UserContextService } from "../nutrition/user-context.service";
import { sampleRecipeContext } from "../nutrition/__fixtures__/llm-context.fixture";
import { DashboardEventBus } from "./dashboard-event-bus";

function createQueryBuilderMock() {
  const qb = {
    select: jest.fn(() => qb),
    addSelect: jest.fn(() => qb),
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    getRawOne: jest.fn().mockResolvedValue({ sumCal: "0", sumMin: "0", cnt: "0" }),
  };
  return qb;
}

function createService(chat: jest.Mock<Promise<string>, [{ role: "system" | "user" | "assistant"; content: string }[]]>) {
  // What the advice gate reads; a test changes these to change who is asking.
  const person = {
    age: 34 as number | null, height: 165 as number | null, weight: 60 as number | null,
    caloriesEaten: 1600, sodiumEatenMg: 2500,
    conditions: [] as string[], allergies: [] as string[], consent: true as boolean | null,
  };
  const userRepo = {
    findOne: jest.fn(async () => ({
      id: 1,
      displayName: "Alex",
      avatarUrl: null,
      age: person.age,
      sex: "female",
      weight: person.weight,
      height: person.height,
      goalWeight: 58,
      fitnessLevel: "beginner",
      allergies: person.allergies,
    })),
  };
  const goalRepo = {
    findOne: jest.fn().mockResolvedValue({ targetCalories: 2000 }),
  };
  const conditionRepo = {
    find: jest.fn(async () => person.conditions.map((conditionName) => ({ conditionName, isActive: true }))),
  };
  const exerciseQueryBuilder = createQueryBuilderMock();
  const exerciseLogRepo = {
    createQueryBuilder: jest.fn(() => exerciseQueryBuilder),
  };
  const waterRepo = {
    findOne: jest.fn().mockResolvedValue({ amountMl: 400 }),
  };
  const logFoodRepo = {
    count: jest.fn().mockResolvedValue(1),
  };
  const thresholdRepo = {
    find: jest.fn().mockResolvedValue([
      { nutrient: "sodium", maxAmount: 1500, minAmount: 500, unit: "mg", isActive: true },
    ]),
  };
  const diaryService = {
    getDay: jest.fn(async () => ({
      totalCalories: person.caloriesEaten,
      totalProtein: 80,
      totalCarbs: 180,
      totalFat: 55,
      totalSodiumMg: person.sodiumEatenMg,
    })),
  };
  const nutritionCalculator = {
    macroBreakdownFromThresholds: jest.fn().mockReturnValue(null),
    macroBreakdownFromTargetCalories: jest.fn().mockReturnValue({
      proteinG: 100,
      carbsG: 250,
      fatG: 67,
    }),
  };
  const weightService = {
    hasEntryOnDate: jest.fn().mockResolvedValue(false),
    historyDescending: jest.fn().mockResolvedValue([]),
  };
  const hydrationTargetService = {
    calculateForProfile: jest.fn().mockReturnValue(2200),
  };
  const ollamaService = { chat } as unknown as OllamaService;
  const userReferenceService = {
    retrieve: jest.fn().mockResolvedValue({ text: "[1] Lower sodium meals (source: nutrition-guideline)", used: [] }),
  } as unknown as UserReferenceService;
  const userContext = sampleRecipeContext();
  const userContextService = {
    assembleRecipeGenerationContext: jest.fn().mockResolvedValue(userContext),
  } as unknown as UserContextService;
  const dashboardAiService = new DashboardAiService(ollamaService, userReferenceService);
  const eventBus = new DashboardEventBus();

  const service = new DashboardService(
    userRepo as never,
    goalRepo as never,
    conditionRepo as never,
    exerciseLogRepo as never,
    waterRepo as never,
    logFoodRepo as never,
    thresholdRepo as never,
    diaryService as never,
    nutritionCalculator as never,
    weightService as never,
    hydrationTargetService as never,
    new DashboardAlertService(),
    userContextService,
    dashboardAiService,
    eventBus,
    new AdviceProfileService(userRepo as never, conditionRepo as never, weightService as never),
    { get: jest.fn(async () => person.consent) } as unknown as AdviceConsentService,
  );

  return {
    service,
    person,
    chat,
    userContext,
    userReferenceService: userReferenceService as unknown as { retrieve: jest.Mock },
    userContextService: userContextService as unknown as { assembleRecipeGenerationContext: jest.Mock },
    dashboardAiService,
    eventBus,
  };
}

describe("DashboardService AI suggestion", () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it("adds healthNutrients and keeps macros and micronutrients", async () => {
    const { service } = createService(jest.fn());
    const result = await service.getTodayDashboard(1, "2026-05-22");
    expect(result.healthNutrients.sodium).toEqual({ current: 2500, min: null, max: 1500, unit: "mg" });
    expect(result.macros.protein).toBeDefined();
    expect(result.micronutrients).toBeDefined();
  });

  it("does not block the dashboard payload on the LLM suggestion", async () => {
    const { service, chat } = createService(
      jest.fn().mockResolvedValue('{"title":"Plan dinner","message":"Choose a low-sodium dinner and drink water with it."}'),
    );

    const result = await service.getTodayDashboard(1, "2026-05-22");

    expect(chat).not.toHaveBeenCalled();
    expect(result.aiSuggestion).toEqual({
      title: "Dinner suggestion",
      message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
    });
  });

  it("uses the AI JSON suggestion from the suggestion endpoint path", async () => {
    const { service, chat, userReferenceService } = createService(
      jest.fn().mockResolvedValue('{"title":"Plan dinner","message":"Choose a low-sodium dinner and drink water with it."}'),
    );

    const result = await service.getTodaySuggestion(1, "2026-05-22");

    expect(chat).toHaveBeenCalledTimes(1);
    expect(userReferenceService.retrieve).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "dashboard_suggestion" }),
      { skipCrossEncoder: true },
    );
    const messages = chat.mock.calls[0][0];
    expect(messages[1].content).toContain("Retrieved reference snippets");
    expect(messages[1].content).toContain("Lower sodium meals");
    expect(result).toEqual({
      title: "Plan dinner",
      message: "Choose a low-sodium dinner and drink water with it.",
    });
  });

  it("getTodaySuggestion builds context from UserContextService", async () => {
    const { service, userContext, userContextService, dashboardAiService } = createService(
      jest.fn().mockResolvedValue('{"title":"Plan dinner","message":"Choose a low-sodium dinner."}'),
    );
    const buildSpy = jest.spyOn(dashboardAiService, "buildAiSuggestion");

    await service.getTodaySuggestion(1, "2026-05-22", 420);

    expect(userContextService.assembleRecipeGenerationContext).toHaveBeenCalledWith(1, "2026-05-22", "breakfast", 420);
    expect(buildSpy.mock.calls[0][0].userContext).toBe(userContext);
  });

  it("refreshes suggestions after a profile change and does not cache an in-flight stale response", async () => {
    const { service, eventBus, dashboardAiService } = createService(jest.fn());
    const fresh = { title: "New profile", message: "Use the current profile." };
    const stale = { title: "Old profile", message: "Use the previous profile." };
    let finishStale!: (value: typeof stale) => void;
    const oldResponse = new Promise<typeof stale>((resolve) => { finishStale = resolve; });
    jest.spyOn(dashboardAiService, "buildAiSuggestion")
      .mockReturnValueOnce(oldResponse)
      .mockResolvedValue(fresh);

    const pending = service.getTodaySuggestion(1, "2026-05-22");
    await new Promise<void>((resolve) => setImmediate(resolve));
    eventBus.emitDiaryChanged(1, "2026-05-23", { allDates: true });
    expect(await service.getTodaySuggestion(1, "2026-05-22")).toEqual(fresh);
    finishStale(stale);
    await pending;
    expect(await service.getTodaySuggestion(1, "2026-05-22")).toEqual(fresh);
  });

  it("sends the coach the user block (age group) and dashboard data, no name or alert bookkeeping", async () => {
    const { service, chat } = createService(
      jest.fn().mockResolvedValue('{"title":"Plan dinner","message":"Choose a low-sodium dinner."}'),
    );

    await service.getTodaySuggestion(1, "2026-05-22");

    const prompt = chat.mock.calls[0][0][1].content;
    expect(prompt).toContain('"ageGroup":"30-49"');
    expect(prompt).toContain('"nutrient":"sodium"');
    expect(prompt).not.toContain("Alex");
    expect(prompt).not.toContain("isRead");
    expect(prompt).not.toContain("score:");
    expect(prompt).toContain("[1] Lower sodium meals (source: nutrition-guideline)");
  });

  it("falls back to rule-based suggestion when the LLM fails", async () => {
    const { service } = createService(jest.fn().mockRejectedValue(new Error("LLM unavailable")));

    const result = await service.getTodaySuggestion(1, "2026-05-22");

    expect(result).toEqual({
      title: "Dinner suggestion",
      message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
    });
  });

  it("falls back to rule-based suggestion when the LLM returns invalid JSON", async () => {
    const { service } = createService(jest.fn().mockResolvedValue("Try a salad today."));

    const result = await service.getTodaySuggestion(1, "2026-05-22");

    expect(result).toEqual({
      title: "Dinner suggestion",
      message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
    });
  });

  it("normalizes and trims long AI suggestion text", async () => {
    const { service } = createService(
      jest.fn().mockResolvedValue(
        JSON.stringify({
          title: "A very long dashboard nutrition suggestion title",
          message:
            "Choose a simple low-sodium dinner with lean protein, vegetables, and water, then keep the next snack light so today stays balanced and manageable for your nutrition goals.",
        }),
      ),
    );

    const result = await service.getTodaySuggestion(1, "2026-05-22");

    expect(result.title.length).toBeLessThanOrEqual(40);
    expect(result.message.length).toBeLessThanOrEqual(180);
  });
});

describe("DashboardService AI suggestion gate", () => {
  const AI = { title: "Plan dinner", message: "Choose a low-sodium dinner and drink water with it." };
  const PREPARED = {
    title: "Dinner suggestion",
    message: "Choose a low-sodium dinner tonight because your sodium intake is high.",
  };
  const NEUTRAL = { title: "Daily summary", message: "Ask your doctor or dietitian which targets suit you." };
  type Person = ReturnType<typeof createService>["person"];

  beforeEach(() => jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  const setup = (changes: Partial<Person> = {}) => {
    const created = createService(jest.fn().mockResolvedValue(JSON.stringify(AI)));
    Object.assign(created.person, changes);
    return created;
  };
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  it.each<[string, Partial<Person>, object]>([
    ["was not asked for consent", { consent: null }, PREPARED],
    ["refused", { consent: false }, PREPARED],
    ["declared hypertension", { conditions: ["hypertension"] }, PREPARED],
    ["has an allergy the app cannot check", { allergies: ["dâu tây"] }, PREPARED],
    ["has an allergy the app knows, as nothing checks the answer here", { allergies: ["Shellfish"] }, PREPARED],
    ["declared kidney disease", { conditions: ["kidney_disease"] }, NEUTRAL],
    ["is 17", { age: 17 }, NEUTRAL],
    ["gave no age", { age: null }, NEUTRAL],
  ])("never calls the AI for someone who %s", async (_case, changes, expected) => {
    const { service, chat, userReferenceService } = setup(changes);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(expected);
    expect(chat).not.toHaveBeenCalled();
    expect(userReferenceService.retrieve).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Person>]>([
    ["declared kidney disease", { conditions: ["kidney_disease"] }],
    ["is 17", { age: 17 }],
    ["gave no age", { age: null }],
  ])("shows no comparison on the dashboard to someone who %s", async (_case, changes) => {
    const { service } = setup(changes);
    expect((await service.getTodayDashboard(1, "2026-05-22")).aiSuggestion).toEqual(NEUTRAL);
  });

  // The prepared sentences would say "lighter next meal" or "on track".
  it.each<[string, Partial<Person>]>([
    ["is underweight and over the target", { weight: 45, caloriesEaten: 2500 }],
    ["is underweight and under the target", { weight: 45 }],
    ["gave no height and is over the target", { height: null, caloriesEaten: 2500 }],
    ["gave no weight and is over the target", { weight: null, caloriesEaten: 2500 }],
    ["is underweight, over the target and declared hypertension",
      { weight: 45, caloriesEaten: 2500, conditions: ["hypertension"] }],
  ])("gives only the neutral text to someone who %s", async (_case, changes) => {
    const { service, chat } = setup(changes);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(NEUTRAL);
    expect((await service.getTodayDashboard(1, "2026-05-22")).aiSuggestion).toEqual(NEUTRAL);
    expect(chat).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Person>, object]>([
    ["heart disease and over the calorie target",
      { conditions: ["heart_disease"], caloriesEaten: 2500, sodiumEatenMg: 500 }, NEUTRAL],
    ["heart disease and low on water", { conditions: ["heart_disease"], sodiumEatenMg: 500 }, NEUTRAL],
    ["hypertension and high sodium", { conditions: ["hypertension"] }, PREPARED],
    ["hypertension, high sodium and over the calorie target",
      { conditions: ["hypertension"], caloriesEaten: 2500 }, PREPARED],
  ])("keeps the prepared text to the allowed topics with %s", async (_case, changes, expected) => {
    const { service } = setup(changes);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(expected);
    expect((await service.getTodayDashboard(1, "2026-05-22")).aiSuggestion).toEqual(expected);
  });

  it("still suggests a lighter meal to someone of normal weight over the target", async () => {
    const { service } = setup({ caloriesEaten: 2500, consent: false });
    const lighter = { title: "Calorie budget", message: "You exceeded your calorie target. Consider a lighter next meal." };
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(lighter);
    expect((await service.getTodayDashboard(1, "2026-05-22")).aiSuggestion).toEqual(lighter);
  });

  it("caches the AI suggestion of someone who agreed", async () => {
    const { service, chat } = setup();
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(AI);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(AI);
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Partial<Person>, object]>([
    ["consent is withdrawn", { consent: false }, PREPARED],
    ["kidney disease is declared", { conditions: ["kidney_disease"] }, NEUTRAL],
  ])("stops serving a cached AI suggestion once %s", async (_case, changes, expected) => {
    const { service, person } = setup();
    await service.getTodaySuggestion(1, "2026-05-22");
    Object.assign(person, changes);
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(expected);
  });

  it.each<[string, Partial<Person>, object]>([
    ["consent is withdrawn", { consent: false }, PREPARED],
    ["kidney disease is declared", { conditions: ["kidney_disease"] }, NEUTRAL],
  ])("sends nothing to the AI when %s while references are being read", async (_case, changes, expected) => {
    const { service, person, chat, userReferenceService } = setup();
    let finish!: (references: object) => void;
    userReferenceService.retrieve.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

    const running = service.getTodaySuggestion(1, "2026-05-22");
    await flush();
    expect(userReferenceService.retrieve).toHaveBeenCalledTimes(1);
    Object.assign(person, changes);
    finish({ text: "None.", used: [] });

    await expect(running).resolves.toEqual(expected);
    expect(chat).not.toHaveBeenCalled();
  });

  it("returns no AI answer after consent is withdrawn, to the running request or to a new one", async () => {
    const { service, person, chat } = setup();
    let answer!: (raw: string) => void;
    chat.mockReturnValue(new Promise((resolve) => { answer = resolve; }));

    const running = service.getTodaySuggestion(1, "2026-05-22");
    const joined = service.getTodaySuggestion(1, "2026-05-22");
    await flush();
    expect(chat).toHaveBeenCalledTimes(1);
    person.consent = false;
    // Answers without waiting for the AI.
    await expect(service.getTodaySuggestion(1, "2026-05-22")).resolves.toEqual(PREPARED);

    answer(JSON.stringify(AI));
    await expect(running).resolves.toEqual(PREPARED);
    await expect(joined).resolves.toEqual(PREPARED);
  });
});
