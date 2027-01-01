import { BadGatewayException, ConflictException, NotFoundException } from "@nestjs/common";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { RECIPE_COMMUNITY_ACCESS_WHERE, RecipeBuilderService } from "./recipe-builder.service";
import { buildLlmUserProfile, formatLlmUserBlock } from "../nutrition/llm-user-profile";
import { sampleRecipeContext } from "../nutrition/__fixtures__/llm-context.fixture";

function createService() {
  const userReferenceService: any = {
    retrieve: jest.fn().mockResolvedValue({ text: "None.", used: [] }),
  };
  const ollamaService: any = { chat: jest.fn() };
  const config: any = { get: jest.fn() };
  const userContextService: any = { assembleRecipeGenerationContext: jest.fn() };
  const stapleFoodService: any = { listWithFood: jest.fn().mockResolvedValue([]) };
  const foodService: any = { searchFood: jest.fn().mockResolvedValue(null) };
  const mealsService: any = {
    create: jest.fn().mockResolvedValue({ id: 123 }),
    addItem: jest.fn().mockResolvedValue(undefined),
    getById: jest.fn().mockResolvedValue({ id: 123 }),
  };

  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    addOrderBy: jest.fn(() => qb),
    getOne: jest.fn(),
    getMany: jest.fn().mockResolvedValue([]),
  };

  const recipeRepo: any = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    save: jest.fn(async (x) => ({ id: x.id ?? 1, ...x })),
    create: jest.fn((x) => x),
    createQueryBuilder: jest.fn(() => qb),
  };
  const recipeIngredientRepo: any = {
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue([]),
    create: jest.fn((x) => x),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const recipeStepRepo: any = {
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue([]),
    create: jest.fn((x) => x),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const foodRepo: any = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
  };
  const labelRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const conditionRepo: any = { find: jest.fn().mockResolvedValue([]) };

  const service = new RecipeBuilderService(
    userReferenceService,
    ollamaService,
    config,
    userContextService,
    stapleFoodService,
    foodService,
    mealsService,
    recipeRepo,
    recipeIngredientRepo,
    recipeStepRepo,
    foodRepo,
    labelRepo,
    conditionRepo,
  );
  return {
    service,
    labelRepo,
    conditionRepo,
    mealsService,
    userReferenceService,
    ollamaService,
    userContextService,
    stapleFoodService,
    recipeRepo,
    recipeIngredientRepo,
    recipeStepRepo,
    foodRepo,
    mealsService,
    qb,
  };
}

function makeRecipeCtx(overrides: any = {}) {
  return {
    userId: 1,
    dateKey: "2026-06-23",
    mealSlot: "lunch",
    recentLogHistoryDays: 7,
    profile: {},
    goalsDetailed: [],
    healthDetailed: [],
    thresholds: [],
    conditionRelatedThresholds: [],
    recentHistory: [],
    recentRecipeLogs: [],
    todayIntake: {
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
      totalSodium: 0,
      totalSugar: 0,
      totalSaturatedFat: 0,
      totalCholesterol: 0,
      totalPotassium: 0,
      totalFiber: 0,
      totalPhosphorus: 0,
    },
    dailyTargetCalories: 2000,
    remaining: {
      calories: 2000,
      sodiumMg: 2000,
      carbsG: 250,
      proteinG: 120,
      fatG: 60,
      sugarG: 40,
      saturatedFatG: 20,
      cholesterolMg: 300,
      potassiumMgMinRemaining: 0,
      fiberGMinRemaining: null,
      phosphorusMg: null,
    },
    ...overrides,
  };
}

describe("RecipeBuilderService", () => {
  it("parseRecipeAiResponse throws for invalid json", () => {
    const { service } = createService();
    expect(() => (service as any).parseRecipeAiResponse("xxx")).toThrow(BadGatewayException);
  });

  it("parseRecipeAiResponse turns the model's written times into whole minutes", () => {
    const { service } = createService();
    const { recipe } = (service as any).parseRecipeAiResponse(
      JSON.stringify({
        recipe: {
          name: "Apple porridge",
          preparationTime: "10 minutes",
          cookingTime: "1 hour",
          steps: [
            { order: 1, instruction: "Dice.", duration: "2 minutes" },
            { order: 2, instruction: "Simmer.", duration: 5 },
            { order: 3, instruction: "Serve.", duration: "until thick" },
          ],
        },
      }),
    );
    expect(recipe.preparationTime).toBe(10);
    expect(recipe.cookingTime).toBe(60);
    expect(recipe.steps.map((s: { duration?: number }) => s.duration)).toEqual([2, 5, undefined]);
  });

  it("parseRecipeAiResponse defaults unreadable recipe times to 0", () => {
    const { service } = createService();
    const { recipe } = (service as any).parseRecipeAiResponse(
      JSON.stringify({ recipe: { name: "X", preparationTime: "quick", steps: "none" } }),
    );
    expect(recipe.preparationTime).toBe(0);
    expect(recipe.cookingTime).toBe(0);
    expect(recipe.steps).toEqual([]);
  });

  it("safeParse returns object or empty", () => {
    const { service } = createService();
    expect((service as any).safeParse("{\"a\":1}")).toEqual({ a: 1 });
    expect((service as any).safeParse("bad")).toEqual({});
  });

  it("toCreateRecipeDto normalizes values", () => {
    const { service } = createService();
    const dto = (service as any).toCreateRecipeDto({
      name: "  My Recipe ",
      description: " d ",
      servings: 2,
      preparationTime: 10,
      cookingTime: 20,
      difficulty: "invalid",
      ingredients: [{ name: "egg", amount: 1, unit: "piece" }],
      steps: [{ order: 0, instruction: "", duration: -2 }],
      nutritionPerServing: {},
    });
    expect(dto.name).toBe("My Recipe");
    expect(dto.difficulty).toBe("easy");
    expect(dto.steps[0].order).toBe(1);
  });

  it("sanitizeStapleIngredients keeps only allowed staples", () => {
    const { service } = createService();
    const recipe: any = { ingredients: [{ name: "Egg", foodId: 1 }, { name: "X", foodId: 99 }] };
    (service as any).sanitizeStapleIngredients(
      recipe,
      new Set([1]),
      [{ id: 1, foodName: "Egg" }],
    );
    expect(recipe.ingredients).toHaveLength(1);
    expect(recipe.ingredients[0].foodId).toBe(1);
  });

  it("applyCatalogUnitsToIngredients fills amount/unit/amount_g", () => {
    const { service } = createService();
    const recipe: any = { ingredients: [{ foodId: 2, amount: 1 }] };
    (service as any).applyCatalogUnitsToIngredients(recipe, [
      { id: 2, servingSize: 100, servingUnit: "g" },
    ]);
    expect(recipe.ingredients[0].unit).toBe("100 g");
    expect(recipe.ingredients[0].amount_g).toBe(100);
  });

  it("clampRecipeToRemainingBudgets adjusts ingredients", () => {
    const { service } = createService();
    const recipe: any = {
      ingredients: [{ amount_g: 100, amount: 1 }],
      nutritionPerServing: { calories: 500, sodium: 1000, carbs: 50, protein: 30, fat: 20, saturatedFat: 8, cholesterol: 300 },
    };
    const warnings: string[] = [];
    const status = (service as any).clampRecipeToRemainingBudgets(recipe, { calories: 200, sodiumMg: 300 }, warnings);
    expect(status).toBe("adjusted");
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("verifyBudget returns warning when still over cap", () => {
    const { service } = createService();
    const status = (service as any).verifyBudget(
      { nutritionPerServing: { calories: 300 } },
      { calories: 100 },
      [],
    );
    expect(status).toBe("warning");
  });

  it("validateNutritionAgainstThresholds emits warnings", () => {
    const { service } = createService();
    const warnings = (service as any).validateNutritionAgainstThresholds(
      { nutritionPerServing: { sodium: 5000, carbs: 200, calories: 1000, saturatedFat: 30, cholesterol: 400, potassium: 10 } },
      { thresholds: [{ nutrient: "sodium", maxAmount: 2000 }, { nutrient: "potassium", minAmount: 1000 }] },
    );
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("getRecipeById throws not found", async () => {
    const { service, qb } = createService();
    qb.getOne.mockResolvedValueOnce(null);
    await expect(service.getRecipeById(1, 2)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("createRecipe and update/delete/convert flows", async () => {
    const { service, recipeRepo, recipeIngredientRepo, recipeStepRepo, mealsService, qb } = createService();
    const recipeObj = {
      id: 1,
      userId: 1,
      delFlag: false,
      name: "R",
      servings: 1,
      source: JSON.stringify({}),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    recipeRepo.findOne.mockResolvedValue(recipeObj);
    qb.getOne.mockResolvedValue(recipeObj);

    recipeIngredientRepo.find.mockResolvedValue([
      { position: 1, quantityRaw: JSON.stringify({ name: "egg", quantity: 1, unit: "g", calories: 10 }) },
    ]);
    recipeStepRepo.find.mockResolvedValue([{ stepNo: 1, instruction: "x", durationMinutes: 1, tips: null }]);

    const dto: any = {
      name: "abc",
      servings: 1,
      ingredients: [{ name: "egg", quantity: 1, unit: "g" }],
      steps: [{ order: 1, instruction: "cook" }],
      prepMinutes: 10,
      cookMinutes: 10,
      difficulty: "easy",
    };
    await service.createRecipe(1, dto);
    await service.updateRecipe(1, 1, dto);
    const del = await service.deleteRecipe(1, 1);
    expect(del.statusCode).toBe(200);
    await service.convertToMeal(1, 1);
    expect(mealsService.create).toHaveBeenCalled();
  });

  it("listRecipes and getRecipeById support community sharing", async () => {
    const { service, recipeRepo, qb } = createService();
    
    // Test listing community recipes
    await service.listRecipes(1, undefined, { includeCommunity: true });
    expect(recipeRepo.createQueryBuilder).toHaveBeenCalled();
    expect(qb.where).toHaveBeenCalledWith(
      RECIPE_COMMUNITY_ACCESS_WHERE,
      { userId: 1 }
    );

    // Test getRecipeById allows other users if shared
    const sharedRecipe = {
      id: 5,
      userId: 2, // Different user
      name: "Shared Salad",
      servings: 2,
      source: JSON.stringify({ shareWith: 2 }),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    qb.getOne.mockResolvedValueOnce(sharedRecipe);
    const result = await service.getRecipeById(1, 5); // User 1 accesses User 2's recipe
    expect(result.id).toBe(5);
  });
});

describe("RecipeBuilderService saved recipes and the reader's conditions", () => {
  const PROTEIN = "Protein is 42% below this meal's target (22 g vs 38 g).";
  const CARBS = "Carbs is 25% above this meal's target (94 g vs 75 g).";
  const POTASSIUM = "Potassium is low for this dinner: 900 mg vs about 1,410 mg (30% of your 4,700 mg daily target).";
  const meta = { score: 0.8, warnings: [POTASSIUM, PROTEIN, CARBS], safetyWarnings: [POTASSIUM] };

  // The recipe belongs to user 2 and is shared; user 1 reads it.
  const saved = (source: object = meta) => {
    const created = createService();
    const row = { id: 5, userId: 2, name: "Soup", servings: 1, source: JSON.stringify({ shareWith: 3, ...source }), delFlag: false };
    created.recipeRepo.find.mockResolvedValue([row]);
    (created.recipeRepo.createQueryBuilder() as any).getOne.mockResolvedValue(row);
    (created.recipeRepo.createQueryBuilder() as any).getMany.mockResolvedValue([row]);
    return { ...created, row };
  };

  it.each(["kidney_disease", "thyroid"])("leaves out what general levels say about protein and potassium with %s", async (conditionName) => {
    const { service, conditionRepo, recipeRepo } = saved();
    conditionRepo.find.mockResolvedValue([{ conditionName }]);
    const shown = { score: null, warnings: [CARBS], safetyWarnings: [] };
    expect(await service.getRecipeById(1, 5)).toMatchObject(shown);
    expect(await service.listRecipes(1)).toMatchObject([shown]);
    expect(await service.listRecipes(1, undefined, { includeCommunity: true })).toMatchObject([shown]);
    expect(conditionRepo.find).toHaveBeenCalledWith({ where: { userId: 1, isActive: true } });
    expect(recipeRepo.save).not.toHaveBeenCalled();
  });

  it("shows everything to a reader without these conditions", async () => {
    const { service, conditionRepo } = saved();
    conditionRepo.find.mockResolvedValue([{ conditionName: "hypertension" }]);
    expect(await service.getRecipeById(1, 5)).toMatchObject(meta);
  });

  it("keeps a score that was made without a protein target", async () => {
    const { service, conditionRepo } = saved({ score: 0.9, nutritionTarget: { calories: 600, protein: null, carbs: 75, fat: 17 } });
    conditionRepo.find.mockResolvedValue([{ conditionName: "kidney_disease" }]);
    expect((await service.getRecipeById(1, 5)).score).toBe(0.9);
  });

  // The web and the Flutter app write the safety warnings of an AI recipe into the description when they save one.
  const HEAD = "Light and warming.\n\nAssistant recommendations:\nAdd herbs at the end.";
  const NOTICES = "Recipe generation notices:\n- Scaled to fit.";
  const SODIUM = "Caution: Recipe sodium (900mg) exceeds your limit of 700mg.";
  const FLUTTER = "Light and warming.\n\n────────────────────────────\n\nAssistant Recommendations\n\nAdd herbs at the end.";
  const FLUTTER_NOTICES = "Recipe Generation Notices\n\n• Scaled to fit.";
  const OLD_POTASSIUM = "Caution: Recipe potassium (900mg) is below your daily target of 4700mg.";
  const typed = "My mother's soup.\n\n\nSafety warnings:\n\n- Protein is what makes it filling\n- Potassium is low in this soup\n"
    + "- Potassium is low for this dinner, says my doctor\nPotassium is low: 900 mg vs your 4,700 mg daily target.  ";
  it.each([
    ["one hidden warning", `${HEAD}\n\nSafety warnings:\n- ${POTASSIUM}`, HEAD],
    ["one hidden warning before notices", `${HEAD}\n\nSafety warnings:\n- ${POTASSIUM}\n\n${NOTICES}`, `${HEAD}\n\n${NOTICES}`],
    ["a hidden and another warning", `${HEAD}\n\nSafety warnings:\n- ${POTASSIUM}\n- ${SODIUM}\n\n${NOTICES}`,
      `${HEAD}\n\nSafety warnings:\n- ${SODIUM}\n\n${NOTICES}`],
    ["a protein warning and nothing else", `Safety warnings:\n- ${PROTEIN}`, ""],
    ["the heading right under other text", `Soup.\nSafety warnings:\n- ${PROTEIN}`, "Soup."],
    ["one hidden warning from Flutter", `${FLUTTER}\n\nSafety Warnings\n\n• ${OLD_POTASSIUM}`, FLUTTER],
    ["one hidden warning from Flutter before notices", `${FLUTTER}\n\nSafety Warnings\n\n• ${OLD_POTASSIUM}\n\n${FLUTTER_NOTICES}`,
      `${FLUTTER}\n\n${FLUTTER_NOTICES}`],
    ["a hidden and another warning from Flutter", `${FLUTTER}\n\nSafety Warnings\n\n• ${OLD_POTASSIUM}\n• ${SODIUM}\n\n${FLUTTER_NOTICES}`,
      `${FLUTTER}\n\nSafety Warnings\n\n• ${SODIUM}\n\n${FLUTTER_NOTICES}`],
    ["text that a person typed", typed, typed],
  ])("cleans a description with %s", async (_name, description, shown) => {
    const { service, conditionRepo, mealsService, recipeRepo } = saved({ description });
    expect((await service.getRecipeById(1, 5)).description).toBe(description);
    conditionRepo.find.mockResolvedValue([{ conditionName: "kidney_disease" }]);
    expect((await service.getRecipeById(1, 5)).description).toBe(shown);
    await service.convertToMeal(1, 5);
    expect(mealsService.create).toHaveBeenCalledWith(1, expect.objectContaining({ directions: shown.trim() }));
    expect(recipeRepo.save).not.toHaveBeenCalled();
  });

  it("lets nobody edit the recipe of someone else", async () => {
    const { service, conditionRepo, recipeRepo } = saved();
    conditionRepo.find.mockResolvedValue([{ conditionName: "kidney_disease" }]);
    recipeRepo.findOne.mockImplementation(async ({ where }: any) => (where.userId === 2 ? { id: 5, userId: 2 } : null));
    await expect(service.updateRecipe(1, 5, { name: "Soup", steps: [], ingredients: [] } as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(recipeRepo.save).not.toHaveBeenCalled();
  });

  it("asks for the conditions once for a whole list", async () => {
    const { service, conditionRepo, recipeRepo, row } = saved();
    recipeRepo.find.mockResolvedValue([row, row, row]);
    expect(await service.listRecipes(1)).toHaveLength(3);
    expect(conditionRepo.find).toHaveBeenCalledTimes(1);
  });
});

describe("RecipeBuilderService AI safeguards", () => {
  it("returns a structured recipe from selected staple foods (title, ingredients, steps)", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(makeRecipeCtx());
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: {
          name: "Chicken Bowl",
          servings: 1,
          ingredients: [{ foodId: 10, amount: 1 }],
          steps: [{ order: 1, instruction: "cook" }],
        },
        recommendation: "",
      }),
    );

    const result = await service.generateRecipe(
      { mealSlot: "lunch", foodIds: [10] } as any,
      1,
    );

    expect(result).toMatchObject({
      recipe: expect.objectContaining({
        name: expect.any(String),
        ingredients: expect.any(Array),
        steps: expect.any(Array),
      }),
    });
  });

  it.each([
    ["scanned by someone whose account is gone", null, true, false],
    ["scanned by someone else", 2, true, false],
    ["scanned by the caller", 1, true, true],
    ["from the catalog", null, false, true],
  ])("decides whether a food %s may be used", async (_name, owner, scanned, allowed) => {
    const { service, userContextService, foodRepo, labelRepo } = createService();
    // pg returns a bigint as a string.
    foodRepo.find.mockResolvedValue([{ id: "10", userId: owner, foodName: "x" }]);
    labelRepo.find.mockResolvedValue(scanned ? [{ foodId: "10" }] : []);
    userContextService.assembleRecipeGenerationContext.mockRejectedValue(new Error("food accepted"));
    await expect(service.generateRecipe({ mealSlot: "lunch", foodIds: [10] } as any, 1))
      .rejects.toThrow(allowed ? "food accepted" : "not available for your account");
  });

  it("converts a recipe to a meal without the foods that no longer exist", async () => {
    const { service, foodRepo, mealsService } = createService();
    jest.spyOn(service, "getRecipeById").mockResolvedValue({
      name: "Soup", ingredients: [{ foodId: 10, quantity: 2 }, { foodId: 11, quantity: 1 }, { foodId: null }],
    } as never);
    foodRepo.find.mockResolvedValue([{ id: "10" }]);
    await service.convertToMeal(1, 1);
    expect(mealsService.addItem.mock.calls).toEqual([[1, 123, { foodId: 10, quantity: 2, unit: undefined }]]);
  });

  it("asks only for real food ids, before it creates the meal", async () => {
    const { service, foodRepo, mealsService } = createService();
    jest.spyOn(service, "getRecipeById").mockResolvedValue({
      name: "Soup",
      ingredients: [10, "11", "abc", NaN, 0, -3, 1.5, 1e300, null, undefined].map((foodId) => ({ foodId, quantity: 1 })),
    } as never);
    foodRepo.find.mockResolvedValue([{ id: "10" }, { id: "11" }]);
    await service.convertToMeal(1, 1);
    expect(foodRepo.find.mock.calls[0][0].where.id.value).toEqual([10, 11]);
    expect(mealsService.addItem.mock.calls.map(([, , item]: any[]) => item.foodId)).toEqual([10, 11]);

    mealsService.create.mockClear();
    foodRepo.find.mockRejectedValue(new Error("connection lost"));
    await expect(service.convertToMeal(1, 1)).rejects.toThrow("connection lost");
    expect(mealsService.create).not.toHaveBeenCalled();
  });

  it("passes the client tz offset to the recipe generation context", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(makeRecipeCtx());
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: {
          name: "Chicken Bowl",
          servings: 1,
          ingredients: [{ foodId: 10, amount: 1 }],
          steps: [{ order: 1, instruction: "cook" }],
        },
        recommendation: "",
      }),
    );

    await service.generateRecipe({ mealSlot: "lunch", foodIds: [10] } as any, 1, -420);

    expect(userContextService.assembleRecipeGenerationContext).toHaveBeenCalledWith(
      1,
      expect.any(String),
      "lunch",
      -420,
    );
  });

  it("recalculates nutrition from food data instead of trusting raw AI placeholder", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(makeRecipeCtx());
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: {
          name: "Chicken Bowl",
          servings: 1,
          ingredients: [{ foodId: 10, amount: 1 }],
          steps: [{ order: 1, instruction: "cook" }],
          nutritionPerServing: { calories: 9999 },
        },
        recommendation: "",
      }),
    );

    const result = await service.generateRecipe(
      { mealSlot: "lunch", foodIds: [10] } as any,
      1,
    );

    expect(JSON.stringify(result.recipe.nutritionPerServing)).not.toContain("9999");
  });

  it("handles missing RAG context without an unhandled crash", async () => {
    const { service, ollamaService, userReferenceService, userContextService, stapleFoodService, foodRepo } = createService();
    userReferenceService.retrieve.mockResolvedValueOnce({ text: "None.", used: [] });
    const stapleFood = { id: 10, foodName: "Egg", calories: 70, protein: 6, carbs: 1, fat: 5, sodium: 60, fiber: 0, servingSize: 50, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(makeRecipeCtx());
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: {
          name: "Simple Egg",
          servings: 1,
          ingredients: [{ foodId: 10, amount: 1 }],
          steps: [{ order: 1, instruction: "boil" }],
        },
        recommendation: "",
      }),
    );

    const result = await service.generateRecipe(
      { mealSlot: "lunch", foodIds: [10] } as any,
      1,
    );

    expect(result).toMatchObject({
      recipe: expect.objectContaining({ name: expect.any(String) }),
    });
    expect(result.evidence).toEqual([]);
  });

  it("returns a numeric nutrition score and target for an authenticated recipe", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(makeRecipeCtx());
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: {
          name: "Chicken Bowl",
          servings: 1,
          ingredients: [{ foodId: 10, amount: 1 }],
          steps: [{ order: 1, instruction: "cook" }],
        },
        recommendation: "",
      }),
    );

    const result = await service.generateRecipe(
      { mealSlot: "lunch", foodIds: [10] } as any,
      1,
    );

    expect(typeof result.score).toBe("number");
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
    expect(result.nutritionTarget).toMatchObject({
      calories: expect.any(Number),
      protein: expect.any(Number),
      carbs: expect.any(Number),
      fat: expect.any(Number),
    });
  });
});

describe("RecipeBuilderService meal targets and prompt", () => {
  it("judges potassium against the meal's share of the daily target", () => {
    const { service } = createService();
    const check = (potassium: number) =>
      (service as any).validateNutritionAgainstThresholds(
        { nutritionPerServing: { potassium } },
        { thresholds: [{ nutrient: "potassium", minAmount: 4700 }] },
        "dinner",
      );
    // Dinner is 30% of the day: about 1,410 mg of 4,700 mg.
    expect(check(1728)).toEqual([]);
    expect(check(900)).toEqual([
      "Potassium is low for this dinner: 900 mg vs about 1,410 mg (30% of your 4,700 mg daily target).",
    ]);
  });

  it("gives the AI no protein to aim for with kidney disease, only the ceiling", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Rice", calories: 200, protein: 1, carbs: 45, fat: 0, sodium: 0, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(
      makeRecipeCtx({ healthDetailed: [{ conditionName: "kidney_disease" }] }),
    );
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(JSON.stringify({
      recipe: { name: "Rice Bowl", servings: 1, ingredients: [{ foodId: 10, amount: 1 }], steps: [{ order: 1, instruction: "cook" }] },
      recommendation: "",
    }));

    const result = await service.generateRecipe({ mealSlot: "dinner", foodIds: [10] } as any, 1);

    const prompt = ollamaService.chat.mock.calls.at(-1)[0][1].content as string;
    expect(prompt).toContain("Aim for ONE serving of this dinner at about 600 kcal, 75 g carbs, 17 g fat (stay within ±15%).");
    expect(prompt).toContain("Protein left today (a ceiling, not a target): ~120 g.");
    expect(result.nutritionTarget?.protein).toBeNull();
    expect(result.scoreWarnings?.filter((warning: string) => warning.startsWith("Protein"))).toEqual([]);
  });

  it("tells the AI this meal's targets and sends a lean prompt", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(
      makeRecipeCtx({
        todayIntake: { ...makeRecipeCtx().todayIntake, totalCalories: 1200 },
        remaining: { ...makeRecipeCtx().remaining, calories: 800 },
      }),
    );
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: { name: "Chicken Bowl", servings: 1, ingredients: [{ foodId: 10, amount: 1 }], steps: [{ order: 1, instruction: "cook" }] },
        recommendation: "",
      }),
    );

    await service.generateRecipe({ mealSlot: "dinner", foodIds: [10] } as any, 1);

    const [system, user] = ollamaService.chat.mock.calls.at(-1)[0] as { content: string }[];
    const prompt = `${system.content}\n${user.content}`;
    // 2000 kcal/day, dinner 30%: 600 kcal, 38 g protein, 75 g carbs, 17 g fat.
    expect(user.content).toContain(
      "Aim for ONE serving of this dinner at about 600 kcal, 38 g protein, 75 g carbs, 17 g fat (stay within ±15%).",
    );
    // 800 kcal left today must not shrink dinner to 800 × 30% = 240.
    expect(user.content).toContain("Hard max kcal for ONE serving of this meal slot: ~600 kcal.");
    expect(user.content).toContain("Protein left today (a ceiling, not a target): ~120 g.");
    expect(user.content).not.toContain("Max protein (g) per serving");
    expect(prompt).not.toContain("food_id");
    expect(prompt).not.toContain("catalogUnitLabel");
    expect(prompt.match(/catalog reference portions/g)).toHaveLength(1);
    // JSON blocks are compact, not indented.
    expect(user.content).not.toMatch(/\n {2}"/);
  });

  it("sends the shared profile and whole references instead of the full generation context", async () => {
    const { service, ollamaService, userReferenceService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(
      makeRecipeCtx({
        profile: { age: 52, sex: "male", weight: 80, goalWeight: 75, height: 172, dietType: "omnivore", allergies: ["peanut"], fitnessLevel: "light" },
        goalsDetailed: [{ id: 3, goalType: "lose_weight", targetCalories: 1800, startDate: new Date(), endDate: null }],
        healthDetailed: [{ conditionName: "hypertension" }],
        thresholds: [{ nutrient: "fiber", minAmount: 25, maxAmount: null, unit: "g" }],
        conditionRelatedThresholds: [{ nutrient: "sodium", minAmount: null, maxAmount: 1500, unit: "mg" }],
        recentRecipeLogs: [{ recipeName: "Pho bo", recipeId: 4, loggedAt: new Date(), mealType: "lunch" }],
      }),
    );
    const longTable = Array.from({ length: 30 }, (_, i) => `Nhóm ${i}; Natri: tối đa 1.500 mg/ngày`).join("\n");
    const ref = {
      id: "c1", source: "moh.pdf", title: "Hướng dẫn › Tăng huyết áp", content: longTable,
      domain: "conditions", score: 0.9, page: 7, blockKind: "table", link: "https://moh.example/g.pdf",
    };
    userReferenceService.retrieve.mockResolvedValueOnce({
      text: `[1] Hướng dẫn › Tăng huyết áp (page 7; table; source: https://moh.example/g.pdf)
${longTable}`,
      used: [ref],
    });
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: { name: "Chicken Bowl", servings: 1, ingredients: [{ foodId: 10, amount: 1 }], steps: [{ order: 1, instruction: "cook" }] },
        recommendation: "",
      }),
    );

    const result = await service.generateRecipe({ mealSlot: "dinner", foodIds: [10] } as any, 1);

    const [, user] = ollamaService.chat.mock.calls.at(-1)[0] as { content: string }[];
    expect(user.content).toContain('"age":52');
    expect(user.content).toContain('"allergies":["peanut"]');
    expect(user.content).toContain('Recent recipes (avoid repeating): ["Pho bo"]');
    for (const dropped of ["userId", "todayIntake", "goalsDetailed", "recentHistory", "mealSplits", "dailyTargetCalories"]) {
      expect(user.content).not.toContain(`"${dropped}"`);
    }
    expect(user.content).toContain(`[1] Hướng dẫn › Tăng huyết áp (page 7; table; source: https://moh.example/g.pdf)\n${longTable}`);
    expect(result.evidence.map((e: { id: string }) => e.id)).toEqual(["c1"]);
  });

  it("judges potassium against the user's own share for the meal", () => {
    const { service } = createService();
    const warnings = (service as any).validateNutritionAgainstThresholds(
      { nutritionPerServing: { potassium: 1500 } },
      { thresholds: [{ nutrient: "potassium", minAmount: 4700 }] },
      "dinner",
      0.4,
    );
    expect(warnings).toEqual([
      "Potassium is low for this dinner: 1,500 mg vs about 1,880 mg (40% of your 4,700 mg daily target).",
    ]);
  });

  it("warns when a 0% meal falls back to the default share", async () => {
    const { service, ollamaService, userContextService, stapleFoodService, foodRepo } = createService();
    const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
    stapleFoodService.listWithFood.mockResolvedValue([stapleFood]);
    userContextService.assembleRecipeGenerationContext.mockResolvedValue(
      makeRecipeCtx({ mealSplits: { breakfast: 0.3, lunch: 0.4, dinner: 0.3, snack: 0 } }),
    );
    foodRepo.find.mockResolvedValue([stapleFood]);
    foodRepo.findOne.mockResolvedValue(stapleFood);
    ollamaService.chat.mockResolvedValueOnce(
      JSON.stringify({
        recipe: { name: "Snack", servings: 1, ingredients: [{ foodId: 10, amount: 1 }], steps: [{ order: 1, instruction: "eat" }] },
        recommendation: "",
      }),
    );
    const result = await service.generateRecipe({ mealSlot: "snack", foodIds: [10] } as any, 1);
    expect(result.generationWarnings).toContain(
      "You set snacks to 0% of your day; this recipe uses the default 10%.",
    );
    const [, user] = ollamaService.chat.mock.calls.at(-1)[0] as { content: string }[];
    expect(user.content).toContain("Aim for ONE serving of this snack at about 200 kcal");
  });

  it("clampRecipeToRemainingBudgets scales for phosphorus", () => {
    const { service } = createService();
    const recipe: any = { ingredients: [{ amount_g: 100, amount: 1 }], nutritionPerServing: { calories: 100, phosphorusMg: 400 } };
    const warnings: string[] = [];
    expect((service as any).clampRecipeToRemainingBudgets(recipe, { phosphorusMg: 200 }, warnings)).toBe("adjusted");
    expect(recipe.ingredients[0].amount_g).toBe(50);
  });

  it("verifyBudget warns when phosphorus still exceeds remaining", () => {
    const { service } = createService();
    expect((service as any).verifyBudget({ nutritionPerServing: { phosphorusMg: 400 } }, { phosphorusMg: 200 }, [])).toBe("warning");
  });
});

describe("RecipeBuilderService shared user block and references", () => {
  const stapleFood = { id: 10, foodName: "Chicken", calories: 200, protein: 30, carbs: 0, fat: 8, sodium: 70, fiber: 0, servingSize: 100, servingUnit: "g" };
  const ref: any = { id: "c1", source: "s.pdf", title: "T", content: "x", domain: "conditions", score: 0.9, link: "l" };

  function setup(staple: any = stapleFood, ctx: any = sampleRecipeContext()) {
    const h = createService();
    h.stapleFoodService.listWithFood.mockResolvedValue([staple]);
    h.userContextService.assembleRecipeGenerationContext.mockResolvedValue(ctx);
    h.foodRepo.find.mockResolvedValue([staple]);
    h.foodRepo.findOne.mockResolvedValue(staple);
    h.ollamaService.chat.mockResolvedValue(
      JSON.stringify({
        recipe: { name: "R", servings: 1, ingredients: [{ foodId: staple.id, amount: 1 }], steps: [{ order: 1, instruction: "cook" }] },
        recommendation: "",
      }),
    );
    return h;
  }

  it("user prompt contains the shared user block", async () => {
    const ctx = sampleRecipeContext();
    const { service, ollamaService } = setup(stapleFood, ctx);
    await service.generateRecipe({ mealSlot: "lunch", foodIds: [10] } as any, 1);
    const [, user] = ollamaService.chat.mock.calls.at(-1)[0] as { content: string }[];
    expect(user.content).toContain(formatLlmUserBlock(buildLlmUserProfile(ctx)));
  });

  it("retrieves references once when none are given", async () => {
    const { service, userReferenceService } = setup();
    await service.generateRecipe({ mealSlot: "lunch", foodIds: [10] } as any, 1);
    expect(userReferenceService.retrieve).toHaveBeenCalledTimes(1);
    expect(userReferenceService.retrieve).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "recipe_generation" }),
    );
  });

  it("reuses given references", async () => {
    const { service, userReferenceService, ollamaService } = setup();
    const response = await service.generateRecipe({ mealSlot: "lunch", foodIds: [10] } as any, 1, 0, {
      references: { text: "[1] Ref", used: [ref] },
    });
    expect(userReferenceService.retrieve).not.toHaveBeenCalled();
    const [, user] = ollamaService.chat.mock.calls.at(-1)[0] as { content: string }[];
    expect(user.content).toContain("[1] Ref");
    expect(response.evidence[0].id).toBe(ref.id);
  });

  it("warns but keeps allergen staples", async () => {
    const egg = { ...stapleFood, id: 11, foodName: "Trứng gà" };
    const { service } = setup(egg);
    const response = await service.generateRecipe({ mealSlot: "lunch", foodIds: [11] } as any, 1);
    expect(response.recipe.ingredients.map((i: any) => i.foodId)).toContain(11);
    expect(response.safetyWarnings).toContain('"Trứng gà" may contain Eggs, which you are allergic to.');
  });
});

describe("RecipeBuilderService nutrition enrichment", () => {
  it("looks an ingredient without a catalog food up as the recipe's user, not among the shop foods", async () => {
    const { service } = createService();
    const foodService = (service as any).foodService;

    await (service as any).enrichRecipeWithRealNutrition({ ingredients: [{ name: "nori", amount: 1 }] }, 7);

    expect(foodService.searchFood).toHaveBeenCalledWith("nori", 7, false, { forRecipe: true });
  });
});

describe("RecipeBuilderService with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";
  const draft: any = {
    name: "Pho", servings: 1, prepMinutes: 10, cookMinutes: 10, difficulty: "easy", requestId,
    ingredients: [{ foodId: 10, name: "Noodles", quantity: 1, unit: "g" }], steps: [{ order: 1, instruction: "cook" }],
  };

  function setup() {
    const recipes: any[] = [];
    const ingredients: any[] = [];
    const steps: any[] = [];
    const meals: any[] = [];
    let running = 0;
    // One connection runs a transaction, and pg warns when it gets a second query before the first one is done.
    const alone = <T>(read: () => T) => async () => {
      running += 1;
      if (running > 1) throw new Error("two queries at once in one transaction");
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
      return read();
    };
    const query: any = { where: () => query, andWhere: () => query, getOne: async () => recipes.at(-1) ?? null };
    const create = (row: any) => row;
    const recipeRepo: any = onlyInTransaction({
      create, createQueryBuilder: () => query,
      save: async (row: any) => { const saved = { ...row, id: recipes.length + 1 }; recipes.push(saved); return saved; },
    });
    const ingredientRepo = onlyInTransaction({
      create, delete: async () => undefined, find: alone(() => ingredients),
      save: async (rows: any[]) => { ingredients.push(...rows); return rows; },
    });
    const stepRepo = onlyInTransaction({
      create, delete: async () => undefined, find: alone(() => steps),
      save: async (rows: any[]) => { steps.push(...rows); return rows; },
    });
    const foodRepo = onlyInTransaction({ find: async () => [{ id: "10", foodName: "Noodles" }] });
    const labelRepo = onlyInTransaction({});
    const mealsService: any = onlyInTransaction({
      create: async (_userId: number, meal: any) => { meals.push({ ...meal, id: 20 + meals.length, items: [] }); return meals.at(-1); },
      addItem: async (_userId: number, id: number, item: any) => meals.find((meal) => meal.id === id).items.push(item),
      getById: async (_userId: number, id: number) => meals.find((meal) => meal.id === id),
    });
    const conditions: { conditionName: string }[] = [];
    const conditionRepo: any = { inside: { find: async () => conditions }, outside: { find: async () => conditions } };
    const repos: any[] = [recipeRepo, ingredientRepo, stepRepo, foodRepo, labelRepo, conditionRepo];
    const db = requestDb({ inTransaction: (repo) => repos.find(({ outside }) => outside === repo).inside });
    recipeRepo.inside.manager = db.manager;
    const none: any = {};
    const service = new RecipeBuilderService(
      none, none, none, none, none, none, { within: () => mealsService.inside } as any,
      recipeRepo.outside, ingredientRepo.outside as any, stepRepo.outside as any, foodRepo.outside as any, labelRepo.outside as any,
      conditionRepo.outside,
    );
    return { service, recipes, ingredients, meals, conditions };
  }

  it("makes one recipe and answers the repeat as the first time", async () => {
    const { service, recipes, ingredients } = setup();
    const [first, second] = await Promise.all([service.createRecipe(1, draft), service.createRecipe(1, draft)]);
    expect(first).toMatchObject({ id: 1, name: "Pho", ingredients: [{ foodId: 10 }] });
    expect(second).toEqual(JSON.parse(JSON.stringify(first)));
    expect(recipes).toHaveLength(1);
    expect(ingredients).toHaveLength(1);
    await expect(service.createRecipe(1, { ...draft, name: "Other" })).rejects.toBeInstanceOf(ConflictException);
  });

  it("answers a repeat with the conditions the reader has by then", async () => {
    const { service, conditions } = setup();
    const warnings = ["Protein is 42% below this meal's target (22 g vs 38 g)."];
    const send = () => service.createRecipe(1, { ...draft, score: 0.8, warnings });
    expect(await send()).toMatchObject({ score: 0.8, warnings });
    conditions.push({ conditionName: "kidney_disease" });
    expect(await send()).toMatchObject({ score: null, warnings: [] });
    conditions.pop();
    expect(await send()).toMatchObject({ score: 0.8, warnings });
  });

  it("makes one meal of a recipe and answers the repeat with it", async () => {
    const { service, meals } = setup();
    await service.createRecipe(1, draft);
    const again = "6f1f7a3e-0b0e-4c55-9d2a-000000000002";
    const answers = await Promise.all([service.convertToMeal(1, 1, again), service.convertToMeal(1, 1, again)]);
    expect(answers[1]).toEqual(JSON.parse(JSON.stringify(answers[0])));
    expect(meals).toEqual([expect.objectContaining({ name: "Recipe: Pho", items: [expect.objectContaining({ foodId: 10 })] })]);
    await expect(service.convertToMeal(1, 2, again)).rejects.toBeInstanceOf(ConflictException);
  });
});
