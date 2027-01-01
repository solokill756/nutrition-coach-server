import { createHash } from "node:crypto";
import { ConflictException, NotFoundException } from "@nestjs/common";
import type { EntityManager } from "typeorm";

/** Holds the account until the transaction ends, so it cannot be deleted while entries are added to it. */
const LOCK_ACTIVE_USER = `SELECT "Id" FROM "AppUser" WHERE "Id" = $1 AND "DelFlag" = false FOR SHARE`;

// Only for a new id: a repeat that forgot old ids could wait for another one that waits for it.
const PURGE = `DELETE FROM "LogFoodCopy" WHERE "UserId" = $1 AND "CreatedAt" < now() - interval '2 days'`;
// A second request with the same id waits here until the first one commits or rolls back.
const CLAIM = `INSERT INTO "LogFoodCopy" ("UserId", "RequestId", "Kind", "Content", "Ids") VALUES ($1, $2, $3, $4, '[]')
  ON CONFLICT ("UserId", "RequestId") DO NOTHING RETURNING "RequestId"`;
const STORED = `SELECT "Kind", "Content", "Ids" FROM "LogFoodCopy" WHERE "UserId" = $1 AND "RequestId" = $2`;
const STORE = `UPDATE "LogFoodCopy" SET "Ids" = $3::jsonb WHERE "UserId" = $1 AND "RequestId" = $2`;

/**
 * What a request id was used for. Stored with the id, so do not rename one. "copyEntries" is also the default of the
 * column, for the rows from before it existed.
 */
export type RequestKind =
  | "copyEntries" | "logFood" | "addWater" | "logExercise" | "createFood" | "createMeal" | "copyPreviousMeal"
  | "addMealItem" | "createRecipe" | "convertRecipe" | "saveLabel" | "createExercise" | "addStaple" | "eatSuggestion";

export async function lockActiveUser(manager: EntityManager, userId: number): Promise<void> {
  const found: unknown[] = await manager.query(LOCK_ACTIVE_USER, [userId]);
  if (found.length === 0) {
    throw new NotFoundException({ errorKey: "auth.errors.userNotFound", message: "User not found" });
  }
}

/** The same content always in the same form: sorted fields, and a field without a value left out. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([, field]) => field != null)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, field]) => [name, canonical(field)]));
}

const fingerprint = (content: object) =>
  createHash("sha256").update(JSON.stringify(canonical(content))).digest("hex");

/** Claims the id, or gives what is stored for it. */
async function claim(manager: EntityManager, userId: number, requestId: string, kind: RequestKind, hash: string) {
  for (;;) {
    const claimed: unknown[] = await manager.query(CLAIM, [userId, requestId, kind, hash]);
    if (claimed.length > 0) return null;
    const [stored] = await manager.query(STORED, [userId, requestId]);
    if (stored) return stored;
    // Another request of this person has just forgotten the old id, so it is free now.
  }
}

/**
 * Runs `add` once per person and request id, in one transaction with the id and the answer. A repeat gets the first
 * answer, also when what was added has been changed or deleted since. When `add` fails, the id is free again.
 * An id used for something else is refused. `add` must read and write through the manager it gets.
 */
export async function addOnce<T extends object>(
  db: EntityManager,
  userId: number,
  { kind, requestId, content }: { kind: RequestKind; requestId: string; content: object },
  add: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  return db.transaction(async (manager) => {
    await lockActiveUser(manager, userId);
    const hash = fingerprint(content);
    const stored = await claim(manager, userId, requestId, kind, hash);
    if (stored) {
      // Rows from before "Content" existed have none to compare.
      if (stored.Kind !== kind || (stored.Content != null && stored.Content !== hash)) {
        throw new ConflictException({
          errorKey: "common.errors.requestIdReused",
          message: "This request id was already used for something else",
        });
      }
      return stored.Ids as T;
    }
    await manager.query(PURGE, [userId]);
    const answer = await add(manager);
    await manager.query(STORE, [userId, requestId, JSON.stringify(answer)]);
    return answer;
  });
}
