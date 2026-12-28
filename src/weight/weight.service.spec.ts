import { BadRequestException, NotFoundException } from "@nestjs/common";
import { NutritionCalculatorService } from "../nutrition/nutrition-calculator.service";
import { WeightService } from "./weight.service";

function createService() {
  const nutritionCalculator = {
    normalizeGoalType: jest.fn((v) => v),
    computeNutritionPlan: jest.fn(() => ({ tdee: 2000, targetCalories: 1800 })),
    macroBreakdownFromThresholds: jest.fn(() => null),
    macroBreakdownFromTargetCalories: jest.fn(() => ({ proteinG: 100, carbsG: 200, fatG: 60 })),
    macroBreakdownForGoal: jest.fn(() => ({ proteinG: 100, carbsG: 200, fatG: 60 })),
    buildDefaultThresholds: jest.fn(() => []),
  };

  const thresholdBuilder: any = {
    build: jest.fn().mockResolvedValue([]),
  };

  const thresholdPersistence: any = {
    replaceUserThresholds: jest.fn().mockResolvedValue(undefined),
  };

  const qb: any = {
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    clone: jest.fn(() => qb),
    getCount: jest.fn().mockResolvedValue(2),
    orderBy: jest.fn(() => qb),
    getOne: jest.fn().mockResolvedValue({
      id: 11, weightKg: "61.0", recordedAt: new Date("2026-06-01T10:00:00.000Z"), recordedOn: "2026-06-01",
    }),
    getMany: jest.fn().mockResolvedValue([
      { id: 10, weightKg: "60.0", recordedAt: new Date("2026-05-31T10:00:00.000Z"), recordedOn: "2026-05-31" },
      { id: 11, weightKg: "61.0", recordedAt: new Date("2026-06-01T10:00:00.000Z"), recordedOn: "2026-06-01" },
    ]),
    skip: jest.fn(() => qb),
    take: jest.fn(() => qb),
  };

  const weights = new Map<number, any>();
  const weightRepo: any = {
    createQueryBuilder: jest.fn(() => qb),
    findOne: jest.fn(),
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => {
      const row = { id: x.id ?? 99, ...x };
      weights.set(row.id, row);
      return row;
    }),
    // Newest first, as historyDescending asks for it.
    find: jest.fn(async () => [...weights.values()].sort((a, b) => b.recordedOn.localeCompare(a.recordedOn))),
    count: jest.fn().mockResolvedValue(0),
  };
  const userRepo: any = {
    findOne: jest.fn().mockResolvedValue({
      id: 1,
      weight: 60,
      startWeight: 85,
      delFlag: false,
    }),
    save: jest.fn(),
  };
  const goalRepo: any = {
    findOne: jest.fn().mockResolvedValue({ id: 1, userId: 1, isActive: true, goalType: "lose", targetCalories: 2000 }),
    save: jest.fn(),
  };
  const thresholdRepo: any = {
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
    save: jest.fn(),
    create: jest.fn((x) => x),
  };
  const healthRepo: any = {
    find: jest.fn().mockResolvedValue([]),
  };

  // Mock DataSource.transaction to call the callback with a mock EntityManager
  const mockManager: any = {
    getRepository: jest.fn((entity) => {
      if (entity.name === "WeightEntity") return weightRepo;
      if (entity.name === "AppUserEntity") return userRepo;
      if (entity.name === "UserGoalEntity") return goalRepo;
      if (entity.name === "UserNutritionalThresholdEntity") return thresholdRepo;
      if (entity.name === "UserHealthConditionEntity") return healthRepo;
      return weightRepo;
    }),
  };
  const dataSource: any = {
    transaction: jest.fn(async (fn: any) => fn(mockManager)),
  };

  const service = new WeightService(
    dataSource,
    nutritionCalculator as never,
    thresholdBuilder as never,
    thresholdPersistence as never,
    weightRepo,
    userRepo,
    goalRepo,
    thresholdRepo,
  );
  return {
    service, weightRepo, userRepo, goalRepo, qb, thresholdRepo, dataSource, mockManager,
    nutritionCalculator, thresholdBuilder, thresholdPersistence, weights,
  };
}

describe("WeightService", () => {
  it("toApiItem maps payload fields", () => {
    const { service } = createService();
    const out = service.toApiItem({
      id: 5,
      weightKg: "62.5",
      recordedAt: new Date("2026-05-31T00:00:00.000Z"),
      photoUrl: null,
    } as never);
    expect(out).toMatchObject({ id: 5, weightKg: 62.5 });
  });

  it("list returns items and stats", async () => {
    const { service } = createService();
    const result = await service.list(1, 1, 10);
    expect(result.total).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.stats.startValue).toBe(85);
    expect(result.stats.currentValue).toBe(61);
  });

  it("list uses profile weight as current when user has no weight logs", async () => {
    const { service, qb, weightRepo } = createService();
    qb.getCount.mockResolvedValueOnce(0);
    qb.getMany.mockResolvedValueOnce([]);
    weightRepo.createQueryBuilder.mockImplementationOnce(() => qb);
    weightRepo.createQueryBuilder.mockImplementationOnce(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    }));

    const result = await service.list(1, 1, 10);
    expect(result.items).toHaveLength(0);
    expect(result.stats).toEqual({
      startValue: 85,
      currentValue: 85,
      changeValue: 0,
      changePercentage: 0,
    });
  });

  it("getOne throws when row not found", async () => {
    const { service, weightRepo } = createService();
    weightRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.getOne(1, 123)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("saveEntry validates positive weight", async () => {
    const { service } = createService();
    await expect(
      service.saveEntry({
        userId: 1,
        weightKg: 0,
        recordedAt: new Date(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("saveEntry uses client calendar day for recordedOn", async () => {
    const { service, weightRepo } = createService();
    weightRepo.findOne.mockResolvedValueOnce(null);
    const recordedAt = new Date("2026-06-17T18:30:00.000Z");
    await service.saveEntry({
      userId: 1,
      weightKg: 60,
      recordedAt,
      tzOffsetMinutes: 420,
    });
    expect(weightRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ recordedOn: "2026-06-18" }),
    );
  });

  it("saveEntry creates new row when not existing", async () => {
    const { service, weightRepo, thresholdPersistence } = createService();
    weightRepo.findOne.mockResolvedValueOnce(null);
    const saved = await service.saveEntry({
      userId: 1,
      weightKg: 60,
      recordedAt: new Date("2026-05-31T09:00:00.000Z"),
    });
    expect(Number(saved.id)).toBeGreaterThan(0);
    expect(weightRepo.save).toHaveBeenCalled();
    expect(thresholdPersistence.replaceUserThresholds).toHaveBeenCalled();
  });

  it.each([
    { customCalories: true, expected: 2000 },
    { customCalories: false, expected: 1800 },
  ])("logging a weight with customCalories=$customCalories targets $expected", async ({ customCalories, expected }) => {
    const { service, weightRepo, goalRepo, nutritionCalculator, thresholdBuilder } = createService();
    weightRepo.findOne.mockResolvedValueOnce(null);
    goalRepo.findOne.mockResolvedValue({
      id: 1, userId: 1, isActive: true, goalType: "lose", targetCalories: 2000, customCalories,
    });

    await service.saveEntry({ userId: 1, weightKg: 62, recordedAt: new Date("2026-05-31T09:00:00.000Z") });

    expect(goalRepo.save).toHaveBeenCalledWith(expect.objectContaining({ targetCalories: expected, customCalories }));
    expect(nutritionCalculator.macroBreakdownForGoal).toHaveBeenCalledWith(
      expect.objectContaining({ targetCalories: expected }),
    );
    expect(thresholdBuilder.build).toHaveBeenCalledWith(
      expect.objectContaining({ targetCalories: expected }), expect.anything(),
    );
  });

  const person = { id: 1, delFlag: false, sex: "female", age: 30, height: 165, weight: 55, fitnessLevel: "moderate" };
  const logWeight = async (weightKg: number, user: object, goal: object) => {
    const calculator = new NutritionCalculatorService();
    const { service, weightRepo, userRepo, goalRepo, nutritionCalculator } = createService();
    nutritionCalculator.normalizeGoalType.mockImplementation((slug) => calculator.normalizeGoalType(slug));
    nutritionCalculator.computeNutritionPlan.mockImplementation(((input: never) => calculator.computeNutritionPlan(input)) as never);
    weightRepo.findOne.mockResolvedValue(null);
    userRepo.findOne.mockResolvedValue({ ...person, ...user });
    goalRepo.findOne.mockResolvedValue({ id: 1, userId: 1, isActive: true, goalType: "weight_loss", customCalories: false, ...goal });
    await service.saveEntry({ userId: 1, weightKg, recordedAt: new Date("2026-05-31T09:00:00.000Z") });
    const plan = calculator.computeNutritionPlan({
      gender: "female", heightCm: 165, activityLevel: "moderate", goalType: "maintenance", currentWeightKg: weightKg,
      ...person, ...user,
    });
    return { saved: goalRepo.save.mock.calls[0][0], maintain: plan.tdee };
  };

  it("gives the maintain target from the weight that brings someone under BMI 18.5, and keeps their goal", async () => {
    const { saved, maintain } = await logWeight(50, {}, { targetCalories: 1500 });
    expect(saved).toMatchObject({ goalType: "weight_loss", targetCalories: maintain });
    const above = await logWeight(51, {}, { targetCalories: maintain });
    expect(above.saved).toMatchObject({ goalType: "weight_loss", targetCalories: above.maintain - 500 });
  });

  it("replaces own calories under 18 and keeps those of an adult", async () => {
    const own = { targetCalories: 1300, customCalories: true };
    const teen = await logWeight(60, { age: 16 }, own);
    expect(teen.saved).toMatchObject({ targetCalories: teen.maintain, customCalories: false });
    expect((await logWeight(50, {}, own)).saved).toMatchObject(own);
  });

  it.each([
    ["an older day", "2026-05-01T09:00:00.000Z", 70],
    ["a newer day", "2026-06-02T09:00:00.000Z", 62],
  ])("a weight saved for %s builds the plan from the newest weight", async (_day, recordedAt, current) => {
    const { service, weightRepo, userRepo, weights, nutritionCalculator, thresholdBuilder } = createService();
    weights.set(1, { id: 1, userId: 1, weightKg: "70.00", recordedOn: "2026-06-01" });
    weightRepo.findOne.mockResolvedValue(null);

    await service.saveEntry({ userId: 1, weightKg: 62, recordedAt: new Date(recordedAt) });

    const input = expect.objectContaining({ currentWeightKg: current });
    expect(nutritionCalculator.computeNutritionPlan).toHaveBeenCalledWith(input);
    expect(nutritionCalculator.macroBreakdownForGoal).toHaveBeenCalledWith(input);
    expect(thresholdBuilder.build).toHaveBeenCalledWith(
      expect.objectContaining({ bodyWeightKg: current }), expect.anything(),
    );
    expect(userRepo.save).toHaveBeenCalledWith(expect.objectContaining({ weight: current }));
  });

  it("correcting an old weight keeps the newest one as the current weight", async () => {
    const { service, weightRepo, userRepo, weights } = createService();
    weights.set(1, { id: 1, userId: 1, weightKg: "70.00", recordedOn: "2026-06-01" });
    weightRepo.findOne.mockResolvedValue({
      id: 9, userId: 1, delFlag: false, weightKg: "59.00", recordedAt: new Date("2026-05-31T10:00:00.000Z"),
    });
    await service.update(1, 9, { weightKg: 60 });
    expect(userRepo.save).toHaveBeenCalledWith(expect.objectContaining({ weight: 70 }));
  });

  it("saveEntry update with existingId throws when missing", async () => {
    const { service, weightRepo } = createService();
    weightRepo.findOne.mockResolvedValueOnce(null);
    await expect(
      service.saveEntry({
        userId: 1,
        existingId: 77,
        weightKg: 60,
        recordedAt: new Date("2026-05-31T09:00:00.000Z"),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("recalculate throws when no active goal", async () => {
    const { service, goalRepo } = createService();
    goalRepo.findOne.mockResolvedValue(null);
    await expect(
      service.saveEntry({
        userId: 1,
        weightKg: 60,
        recordedAt: new Date("2026-05-31T09:00:00.000Z"),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("latestByDay returns latest map by day key", async () => {
    const { service, weightRepo } = createService();
    weightRepo.find.mockResolvedValueOnce([
      { recordedOn: "2026-05-31", weightKg: "60" },
      { recordedOn: "2026-05-31", weightKg: "61" },
      { recordedOn: "2026-06-01", weightKg: "62" },
    ]);
    const m = await service.latestByDay(1, "2026-05-31", "2026-06-01");
    expect(m.get("2026-05-31")).toBe(61);
    expect(m.get("2026-06-01")).toBe(62);
  });

  it("hasEntryOnDate returns boolean from count", async () => {
    const { service, weightRepo } = createService();
    weightRepo.count.mockResolvedValueOnce(1);
    await expect(service.hasEntryOnDate(1, "2026-05-31")).resolves.toBe(true);
  });

  it("create throws on invalid recordedAt", async () => {
    const { service } = createService();
    await expect(
      service.create(
        1,
        { weightKg: "60", recordedAt: "invalid-date" },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("update returns ok on success", async () => {
    const { service, weightRepo } = createService();
    weightRepo.findOne.mockResolvedValueOnce({
      id: 9,
      userId: 1,
      delFlag: false,
      weightKg: "59.0",
      recordedAt: new Date("2026-05-31T10:00:00.000Z"),
      recordedOn: "2026-05-31",
    });
    const out = await service.update(
      1,
      9,
      { weightKg: 60, recordedAt: "2026-06-01T10:00:00.000Z" },
    );
    expect(out).toEqual({ ok: true });
  });
});

/** Weight rows of one person with Postgres' row lock on the account. Statements are recorded in their order. */
function lockedAccount(active = true) {
  const { service, dataSource, weightRepo, userRepo, goalRepo, thresholdPersistence } = createService();
  const statements: string[] = [];
  const rows: any[] = [];
  let free: Promise<void> = Promise.resolve();
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  const record = (repo: any, method: string, name: string, run: (...args: any[]) => unknown) => {
    repo[method] = async (...args: any[]) => {
      statements.push(name);
      await pause();
      return run(...args);
    };
  };

  dataSource.transaction = async (work: (manager: unknown) => Promise<unknown>) => {
    let release = () => {};
    const manager = {
      getRepository: (entity: { name: string }) => {
        if (entity.name === "AppUserEntity") {
          return {
            ...userRepo,
            findOne: async ({ where, lock }: any) => {
              statements.push(lock?.mode === "pessimistic_write" ? "lock user" : "read user");
              if (lock?.mode === "pessimistic_write") {
                const before = free;
                free = new Promise((resolve) => (release = resolve));
                await before;
              }
              return active && where.id === 1 && where.delFlag === false ? { id: 1, weight: 60, startWeight: 85 } : null;
            },
          };
        }
        if (entity.name === "UserGoalEntity") return goalRepo;
        if (entity.name === "WeightEntity") return weightRepo;
        return { find: async () => [] };
      },
    };
    try {
      return await work(manager);
    } finally {
      release();
    }
  };
  record(userRepo, "save", "write user", () => undefined);
  record(goalRepo, "save", "write goal", () => undefined);
  record(thresholdPersistence, "replaceUserThresholds", "write limits", () => undefined);
  record(weightRepo, "findOne", "find weight", ({ where }: any) => {
    const row = rows.find((r) => (where.id ?? r.id) === r.id && (where.recordedOn ?? r.recordedOn) === r.recordedOn);
    return row ? { ...row } : null;
  });
  record(weightRepo, "save", "write weight", (row: any) => {
    const at = rows.findIndex((r) => r.id === row.id);
    const saved = { ...row, id: row.id ?? rows.length + 1 };
    if (at < 0) rows.push(saved); else rows[at] = saved;
    return saved;
  });
  weightRepo.find = async () => [...rows].sort((a, b) => b.recordedOn.localeCompare(a.recordedOn)).slice(0, 1);
  return { service, statements, rows };
}

describe("WeightService and the lock on the account", () => {
  const at = new Date("2026-12-27T08:00:00.000Z");
  const existing = () => ({ id: 1, userId: 1, delFlag: false, weightKg: "60.00", recordedOn: "2026-12-27", recordedAt: at });

  // Deleting an account locks the user first and the weights second. The other way round is a deadlock.
  it.each([
    ["a new weight", { weightKg: 61, recordedAt: at }],
    ["an edited weight", { weightKg: 61, existingId: 1 }],
  ])("locks the user once, before anything else, for %s", async (_name, entry) => {
    const { service, statements, rows } = lockedAccount();
    if ("existingId" in entry) rows.push(existing());
    await service.saveEntry({ userId: 1, ...entry });
    expect(statements).toEqual(["lock user", "find weight", "write weight", "write user", "write goal", "write limits"]);
    expect(rows).toEqual([expect.objectContaining({ weightKg: "61.00" })]);
  });

  it("keeps one row when several weights for one day arrive together", async () => {
    const { service, rows } = lockedAccount();
    await Promise.all([61, 62, 63].map((weightKg) => service.saveEntry({ userId: 1, weightKg, recordedAt: at })));
    expect(rows.map((row) => row.weightKg)).toEqual(["63.00"]);
  });

  it.each([
    ["a new weight", { weightKg: 61, recordedAt: at }],
    ["an edited weight", { weightKg: 61, existingId: 1 }],
  ])("answers 404 and writes nothing when the user is deleted: %s", async (_name, entry) => {
    const { service, statements, rows } = lockedAccount(false);
    rows.push(existing());
    await expect(service.saveEntry({ userId: 1, ...entry })).rejects.toMatchObject({
      status: 404, response: { errorKey: "auth.errors.userNotFound" },
    });
    expect(statements).toEqual(["lock user"]);
    expect(rows).toEqual([existing()]);
  });
});
