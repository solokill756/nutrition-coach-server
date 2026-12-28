import type { EntityManager } from "typeorm";
import { REJECTED_DAYS } from "./fixed-advice";

/** Deletes the rows of a person that are too old to be read again. Call it only after the same transaction has locked the person's "AppUser" row. */
export async function deleteOldAdvice(manager: EntityManager, userId: number, todayKey: string): Promise<void> {
  for (const table of ["Advice", "AdviceAiCall"]) {
    await manager.query(`DELETE FROM "${table}" WHERE "UserId" = $1 AND "DateKey" < $2::date - ${REJECTED_DAYS}`, [userId, todayKey]);
  }
}

/** Deletes everything stored about a person's advice, for account deletion. */
export async function eraseAdvice(manager: EntityManager, userId: number): Promise<void> {
  await manager.query(`DELETE FROM "Advice" WHERE "UserId" = $1`, [userId]);
  await manager.query(`DELETE FROM "AdviceAiCall" WHERE "UserId" = $1`, [userId]);
  await manager.query(`DELETE FROM "AdviceConsent" WHERE "UserId" = $1`, [userId]);
}
