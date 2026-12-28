import { BadRequestException } from "@nestjs/common";
import { diaryBestStreak, diaryCurrentStreak, ProgressService } from "./progress.service";

describe("ProgressService streak helpers", () => {
  it("diaryCurrentStreak counts backward from anchor", () => {
    const m = new Map<string, boolean>([
      ["2026-05-10", true],
      ["2026-05-11", true],
      ["2026-05-12", false],
      ["2026-05-13", true],
    ]);
    expect(diaryCurrentStreak(m, "2026-05-13", "2026-05-01")).toBe(1);
    expect(diaryCurrentStreak(m, "2026-05-11", "2026-05-01")).toBe(2);
  });

  it("diaryBestStreak finds longest run", () => {
    const m = new Map<string, boolean>([
      ["2026-05-01", true],
      ["2026-05-02", true],
      ["2026-05-04", true],
      ["2026-05-05", true],
      ["2026-05-06", true],
    ]);
    expect(diaryBestStreak(m)).toBe(3);
  });
});

function createProgressService() {
  const diaryService: any = {
    getRange: jest.fn().mockResolvedValue([
      { date: "2026-05-30", totalCalories: 2000, exerciseCaloriesBurned: 300, totalSodiumMg: 1200, itemCount: 2 },
      { date: "2026-05-31", totalCalories: 2200, exerciseCaloriesBurned: 100, totalSodiumMg: 0, itemCount: 0 },
    ]),
  };
  const waterRepo: any = {
    find: jest.fn().mockResolvedValue([
      { date: "2026-05-30", amountMl: 1800 },
      { date: "2026-05-31", amountMl: 1000 },
    ]),
  };
  const statusRepo: any = {
    find: jest.fn().mockResolvedValue([
      { date: "2026-05-30", isCompleted: true },
      { date: "2026-05-31", isCompleted: true },
    ]),
  };
  const goalRepo: any = {
    findOne: jest.fn().mockResolvedValue({ targetCalories: 2300 }),
  };
  const weightService: any = {
    latestByDay: jest.fn().mockResolvedValue(new Map([["2026-05-31", 61.2]])),
  };
  const hydrationTargetService: any = {
    getTargetMlForUser: jest.fn().mockResolvedValue(2000),
  };

  const service = new ProgressService(
    diaryService,
    waterRepo,
    statusRepo,
    goalRepo,
    weightService,
    hydrationTargetService,
  );

  return { service, diaryService, hydrationTargetService };
}

describe("ProgressService getTrends", () => {
  it("throws for invalid date format", async () => {
    const { service } = createProgressService();
    await expect(service.getTrends(1, "2026/05/01", "2026-05-31")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("throws when from > to", async () => {
    const { service } = createProgressService();
    await expect(service.getTrends(1, "2026-06-01", "2026-05-31")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("builds trend rows and summary", async () => {
    const { service } = createProgressService();
    const out = await service.getTrends(1, "2026-05-30", "2026-05-31");

    expect(out.days).toHaveLength(2);
    expect(out.days[0]).toMatchObject({
      date: "2026-05-30",
      caloriesIn: 2000,
      caloriesBurned: 300,
      netCalories: 1700,
      waterMl: 1800,
      diaryCompleted: true,
      calorieTarget: 2300,
    });
    expect(out.days[0]).toMatchObject({ sodiumMg: 1200, loggedItems: 2 });
    expect(out.days[1]).toMatchObject({ sodiumMg: 0, loggedItems: 0 });
    expect(out.days[1].weightKg).toBe(61.2);
    expect(out.summary).toEqual({ adherenceScore: 88, currentStreak: 2, bestStreak: 2 });
  });

  it("scores someone without a water target on the other points", async () => {
    const { service, hydrationTargetService } = createProgressService();
    hydrationTargetService.getTargetMlForUser.mockResolvedValue(0);
    const out = await service.getTrends(1, "2026-05-30", "2026-05-31");
    expect(out.summary.adherenceScore).toBe(100);
  });

  it("rounds a fractional sodium total to whole milligrams", async () => {
    const { service, diaryService } = createProgressService();
    const day = { totalCalories: 2000, exerciseCaloriesBurned: 0, itemCount: 3 };
    diaryService.getRange.mockResolvedValue([
      { ...day, date: "2026-05-30", totalSodiumMg: 1200.5000000000002 },
      { ...day, date: "2026-05-31", totalSodiumMg: 799.49 },
    ]);
    const out = await service.getTrends(1, "2026-05-30", "2026-05-31");
    expect(out.days.map((row) => row.sodiumMg)).toEqual([1201, 799]);
  });
});
