import { BadRequestException, ConflictException } from "@nestjs/common";
import { onlyInTransaction, requestDb } from "../common/database/__fixtures__/request-db";
import { WaterLogService } from "./water-log.service";

function createService() {
  const waterRepo: any = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn(async (x) => x),
    create: jest.fn((x) => x),
  };
  const hydrationTargetService: any = {
    getTargetMlForUser: jest.fn().mockResolvedValue(2000),
  };
  waterRepo.manager = requestDb().manager;
  const service = new WaterLogService(waterRepo, hydrationTargetService);
  return { service, waterRepo };
}

describe("WaterLogService", () => {
  it("getDay returns payload", async () => {
    const { service, waterRepo } = createService();
    waterRepo.findOne.mockResolvedValueOnce({ amountMl: "500" });
    const out = await service.getDay(1, "2026-05-31");
    expect(out.amountMl).toBe(500);
    expect(out.targetMl).toBe(2000);
  });

  it("addAmount validates range", async () => {
    const { service } = createService();
    await expect(service.addAmount(1, 20)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("addAmount creates when no row and updates when row exists", async () => {
    const { service, waterRepo } = createService();
    waterRepo.findOne.mockResolvedValueOnce(null);
    const c = await service.addAmount(1, 200, "2026-05-31");
    expect(c.todayTotalMl).toBe(200);
    waterRepo.findOne.mockResolvedValueOnce({ amountMl: "300" });
    const u = await service.addAmount(1, 200, "2026-05-31");
    expect(u.todayTotalMl).toBe(500);
  });

  it("setDayTotal validates range", async () => {
    const { service } = createService();
    await expect(service.setDayTotal(1, "2026-05-31", 30000)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("history validates date range and maps rows", async () => {
    const { service, waterRepo } = createService();
    await expect(service.history(1, "2026-06-01", "2026-05-01")).rejects.toBeInstanceOf(BadRequestException);
    waterRepo.find.mockResolvedValueOnce([{ date: "2026-05-31", amountMl: "777" }]);
    const rows = await service.history(1, "2026-05-01", "2026-05-31");
    expect(rows[0].amountMl).toBe(777);
  });
});

describe("WaterLogService.addAmount with a request id", () => {
  const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";
  const DAY = "2026-12-27";

  function setup() {
    const rows: any[] = [];
    const repo: any = onlyInTransaction({
      findOne: async ({ where }: any) => {
        const row = rows.find(({ userId, date }) => userId === where.userId && date === where.date);
        await new Promise((resolve) => setImmediate(resolve));
        return row ? { ...row } : null;
      },
      create: (row: any) => row,
      save: async (row: any) => {
        if (row.id === undefined) rows.push({ ...row, id: rows.length + 1 });
        else rows[row.id - 1] = row;
        return row;
      },
    });
    const db = requestDb({ inTransaction: () => repo.inside });
    repo.inside.manager = db.manager;
    const service = new WaterLogService(repo.outside, {} as any);
    return { service, ml: () => rows.reduce((sum, { amountMl }) => sum + Number(amountMl), 0), rows };
  }

  it("adds once and answers the repeat with the first total", async () => {
    const { service, ml } = setup();
    const add = (id: string) => service.addAmount(1, 200, DAY, 540, id);
    const answers = await Promise.all([add(requestId), add(requestId)]);
    expect(answers).toEqual(Array(2).fill({ success: true, todayTotalMl: 200 }));
    await expect(add("6f1f7a3e-0b0e-4c55-9d2a-000000000002")).resolves.toEqual({ success: true, todayTotalMl: 400 });
    await expect(add(requestId)).resolves.toEqual({ success: true, todayTotalMl: 200 });
    expect(ml()).toBe(400);
  });

  it("does not bring water back that was cleared before the repeat", async () => {
    const { service, ml, rows } = setup();
    await service.addAmount(1, 200, DAY, 540, requestId);
    rows.length = 0;
    await service.addAmount(1, 200, DAY, 540, requestId);
    expect(ml()).toBe(0);
  });

  it.each([
    ["with ids", [requestId, "6f1f7a3e-0b0e-4c55-9d2a-000000000002", "6f1f7a3e-0b0e-4c55-9d2a-000000000003"]],
    ["without an id", [undefined, undefined, undefined]],
    ["with and without an id", [requestId, undefined, "6f1f7a3e-0b0e-4c55-9d2a-000000000002"]],
  ])("counts every one of several adds at the same moment, %s", async (_name, ids) => {
    const { service, ml } = setup();
    const answers = await Promise.all(ids.map((id) => service.addAmount(1, 200, DAY, 540, id)));
    expect(answers.map(({ todayTotalMl }) => todayTotalMl).sort()).toEqual([200, 400, 600]);
    expect(ml()).toBe(600);
  });

  it("makes one row of a day when water is added and set at the same moment", async () => {
    const { service, ml, rows } = setup();
    await Promise.all([service.addAmount(1, 200, DAY, 540), service.setDayTotal(1, DAY, 1000, 540)]);
    expect(rows).toHaveLength(1);
    expect([1000, 1200]).toContain(ml());
  });

  it("makes one row of a day when it is set twice at the same moment", async () => {
    const { service, ml, rows } = setup();
    await Promise.all([service.setDayTotal(1, DAY, 500, 540), service.setDayTotal(1, DAY, 1000, 540)]);
    expect(rows).toHaveLength(1);
    expect([500, 1000]).toContain(ml());
  });

  it("refuses a used id for another amount or day", async () => {
    const { service, ml } = setup();
    await service.addAmount(1, 200, DAY, 540, requestId);
    await expect(service.addAmount(1, 300, DAY, 540, requestId)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.addAmount(1, 200, "2026-12-26", 540, requestId)).rejects.toBeInstanceOf(ConflictException);
    expect(ml()).toBe(200);
  });
});
