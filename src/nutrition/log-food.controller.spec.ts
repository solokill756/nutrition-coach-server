import { BadRequestException, ExecutionContext, INestApplication, Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AddressInfo } from "net";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { LogFoodController } from "./log-food.controller";
import { LogFoodService } from "./log-food.service";

jest.mock("../auth/jwt-auth.guard", () => ({
  JwtAuthGuard: class {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest().user = { userId: 1 };
      return true;
    }
  },
}));

const service = {
  update: jest.fn(async () => ({ id: 5, loggedAt: "2026-12-20T20:00:00.000Z" })),
  copy: jest.fn(async () => ({ ids: [8, 9] })),
  softDelete: jest.fn(async () => new Date("2026-12-20T20:00:00.000Z")),
  create: jest.fn(async () => ({ id: 6 })),
};
const events = { emitDiaryChanged: jest.fn() };

@Module({
  controllers: [LogFoodController],
  providers: [
    { provide: LogFoodService, useValue: service },
    { provide: DashboardEventBus, useValue: events },
  ],
})
class TestModule {}

describe("LogFoodController", () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    // Same options as main.ts.
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, transform: true, forbidNonWhitelisted: true,
      exceptionFactory: () => new BadRequestException(),
    }));
    await app.listen(0, "127.0.0.1");
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/LogFood`;
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const send = (method: string, path: string, body?: unknown, tz = "420") =>
    fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json", "x-tz-offset-minutes": tz },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("edits an entry and announces the entry's own day in the client's time zone", async () => {
    const response = await send("PATCH", "/5", { meal: "lunch", numberOfServings: 1.5, servingSize: 50 });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: 5 });
    expect(service.update).toHaveBeenCalledWith(1, 5, { meal: "lunch", numberOfServings: 1.5, servingSize: 50 });
    expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, "2026-12-21");
  });

  it.each([
    [{ loggedOn: "2026-12-20" }],
    [{ loggedOn: "2026-12-20", LoggedAt: "2026-12-19T20:00:00.000Z" }],
    [{ loggedOn: "2026-12-20T10:00:00.000Z" }],
  ])("announces the day a new entry is logged on: %j", async (day) => {
    const response = await send("POST", "", { meal: "lunch", type: "quick_add", calories: 100, ...day });

    expect(response.status).toBe(201);
    expect(events.emitDiaryChanged.mock.calls).toEqual([[1, "2026-12-20"]]);
  });

  it("announces the deleted entry's day, not today", async () => {
    const response = await send("DELETE", "/5", undefined, "0");

    expect(response.status).toBe(200);
    expect(service.softDelete).toHaveBeenCalledWith(1, 5);
    expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, "2026-12-20");
  });

  it.each([
    { numberOfServings: 0 }, { numberOfServings: -1 }, { numberOfServings: 1001 }, { numberOfServings: 0.001 },
    { numberOfServings: "2" }, { servingSize: 0 }, { servingSize: -5 }, { servingSize: 1e9 },
    { meal: "brunch" }, { calories: 1 },
  ])("refuses the edit %j", async (body) => {
    expect((await send("PATCH", "/5", body)).status).toBe(400);
    expect(service.update).not.toHaveBeenCalled();
  });

  it.each(["abc", "0", "-1", "1.5", "1e3", "99999999999999999999"])("refuses the id %s", async (id) => {
    expect((await send("PATCH", `/${id}`, { meal: "lunch" })).status).toBe(400);
    expect((await send("DELETE", `/${id}`)).status).toBe(400);
    expect(service.update).not.toHaveBeenCalled();
    expect(service.softDelete).not.toHaveBeenCalled();
  });

  const copy = { ids: [3, 4], loggedOn: "2026-12-27", requestId: "6f1f7a3e-0b0e-4c55-9d2a-000000000001" };

  it("copies entries and announces the target day", async () => {
    const response = await send("POST", "/copy", { ...copy, meal: "dinner" });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ids: [8, 9] });
    expect(service.copy).toHaveBeenCalledWith(1, { ...copy, meal: "dinner" });
    expect(service.create).not.toHaveBeenCalled();
    expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, "2026-12-27");
  });

  it.each([
    { ids: [] }, { ids: Array.from({ length: 51 }, (_, i) => i + 1) }, { ids: [1, 1] }, { ids: [0] },
    { ids: [1.5] }, { ids: [1e300] }, { ids: ["1"] }, { ids: 1 }, { ids: undefined },
    { loggedOn: "2026-02-30" }, { loggedOn: "2026-12-27T10:00:00Z" }, { loggedOn: "20261227" }, { loggedOn: undefined },
    { requestId: "abc" }, { requestId: undefined }, { meal: "brunch" },
  ])("refuses the copy with %j", async (over) => {
    expect((await send("POST", "/copy", { ...copy, ...over })).status).toBe(400);
    expect(service.copy).not.toHaveBeenCalled();
  });

  const entry = { meal: "lunch", loggedOn: "2026-12-20", type: "quick_add", calories: 100 };

  it("takes a request id with a new entry", async () => {
    const requestId = copy.requestId;
    expect((await send("POST", "", { ...entry, requestId })).status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(1, { ...entry, requestId });
  });

  it.each(["abc", 1, ""])("refuses a new entry with the request id %j", async (requestId) => {
    expect((await send("POST", "", { ...entry, requestId })).status).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
  });
});
