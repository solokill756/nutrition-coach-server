import type { EntityManager } from "typeorm";

/** Deletes everything stored about a person's advice, for account deletion. */
export async function eraseAdvice(manager: EntityManager, userId: number): Promise<void> {
  await manager.query(`DELETE FROM "Advice" WHERE "UserId" = $1`, [userId]);
  await manager.query(`DELETE FROM "AdviceAiCall" WHERE "UserId" = $1`, [userId]);
  await manager.query(`DELETE FROM "AdviceConsent" WHERE "UserId" = $1`, [userId]);
}
