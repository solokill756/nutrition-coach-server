import type { DataSource } from "typeorm";
import { DashboardEventBus, DiaryChangedEvent } from "../dashboard/dashboard-event-bus";
import { AdviceConsentService } from "./advice-consent.service";

/** Stands in for the table: a plain INSERT of an existing user fails, as its primary key would. */
function build() {
  const rows = new Map<number, boolean>();
  const query = jest.fn(async (sql: string, [userId, allowed]: [number, boolean]) => {
    if (sql.startsWith("SELECT")) return rows.has(userId) ? [{ Allowed: rows.get(userId) }] : [];
    if (rows.has(userId) && !/ON CONFLICT \("UserId"\) DO UPDATE/.test(sql)) throw new Error("duplicate key");
    rows.set(userId, allowed);
    return [];
  });
  const events: { event: DiaryChangedEvent; saved: boolean | undefined }[] = [];
  const bus = new DashboardEventBus();
  bus.onDiaryChanged((event) => events.push({ event, saved: rows.get(event.userId) }));
  return { service: new AdviceConsentService({ query } as unknown as DataSource, bus), rows, events, query };
}

describe("AdviceConsentService", () => {
  afterEach(() => jest.useRealTimers());

  it("answers null before the person was asked", async () => {
    await expect(build().service.get(7)).resolves.toBeNull();
  });

  it("keeps one answer per person, the latest", async () => {
    const { service, rows } = build();
    await service.set(7, true);
    await expect(service.get(7)).resolves.toBe(true);
    await service.set(7, false);
    await expect(service.get(7)).resolves.toBe(false);
    expect(rows.size).toBe(1);
    await expect(service.get(8)).resolves.toBeNull();
  });

  it("drops the cached suggestions of every date once the answer is saved", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-27T03:00:00Z") });
    const { service, events } = build();
    await service.set(7, false);
    expect(events).toEqual([{ event: { userId: 7, dateKey: "2026-12-27", allDates: true }, saved: false }]);
  });

  it("does not announce an answer that was not saved", async () => {
    const { service, events, query } = build();
    query.mockRejectedValueOnce(new Error("connection lost"));
    await expect(service.set(7, true)).rejects.toThrow("connection lost");
    expect(events).toEqual([]);
  });
});
