import { NotFoundException } from "@nestjs/common";
import type { DataSource } from "typeorm";
import { AdviceConsentService } from "./advice-consent.service";

const DELETED_USER = 9;

/** Stands in for the tables: a plain INSERT of an existing user fails, as its primary key would. */
function build() {
  const rows = new Map<number, boolean>();
  const query = jest.fn(async (sql: string, [userId, allowed]: [number, boolean]) => {
    if (sql.startsWith("SELECT")) return rows.has(userId) ? [{ Allowed: rows.get(userId) }] : [];
    if (rows.has(userId) && !/ON CONFLICT \("UserId"\) DO UPDATE/.test(sql)) throw new Error("duplicate key");
    const checksUser = /SELECT "Id", \$2::boolean FROM "AppUser" WHERE "Id" = \$1 AND "DelFlag" = false FOR SHARE/.test(sql);
    if (userId === DELETED_USER && checksUser) return [];
    rows.set(userId, allowed);
    return /RETURNING/.test(sql) ? [{ UserId: String(userId) }] : [];
  });
  return { service: new AdviceConsentService({ query } as unknown as DataSource), rows };
}

describe("AdviceConsentService", () => {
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

  it("saves nothing for a deleted account", async () => {
    const { service, rows } = build();
    await expect(service.set(DELETED_USER, true)).rejects.toThrow(NotFoundException);
    expect(rows.size).toBe(0);
  });
});
