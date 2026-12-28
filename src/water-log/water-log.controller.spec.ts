import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { WaterLogController } from "./water-log.controller";

describe("WaterLogController", () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    [{ amountMl: 200 }, "2026-12-28"],
    [{ amountMl: 200, date: "2026-12-25" }, "2026-12-25"],
  ])("clears the cache of the person's own day after adding %j", async (body, dateKey) => {
    // 00:30 of the next day in Japan.
    jest.useFakeTimers({ now: new Date("2026-12-27T15:30:00Z") });
    const events: unknown[] = [];
    const bus = new DashboardEventBus();
    bus.onDiaryChanged((event) => events.push(event));
    const controller = new WaterLogController({ addAmount: async () => ({}) } as never, bus);
    await controller.add({ user: { userId: 7 }, headers: { "x-tz-offset-minutes": "540" } } as never, body);
    expect(events).toEqual([{ userId: 7, dateKey }]);
  });

  it("passes the request id on", async () => {
    const addAmount = jest.fn(async () => ({}));
    const controller = new WaterLogController({ addAmount } as never, new DashboardEventBus());
    const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";
    await controller.add({ user: { userId: 7 }, headers: {} } as never, { amountMl: 200, date: "2026-12-25", requestId });
    expect(addAmount).toHaveBeenCalledWith(7, 200, "2026-12-25", 0, requestId);
  });
});
