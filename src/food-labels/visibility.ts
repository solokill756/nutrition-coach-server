/**
 * SQL condition on a `Food` row: a scanned food (one with a "FoodLabel" row) is visible to its owner only.
 * `userParam` is the placeholder of the viewer's id, such as "$5" or ":viewerId".
 */
export function visibleFoodSql(alias: string, userParam: string): string {
  return `(${alias}."UserId" = ${userParam} OR NOT EXISTS (SELECT 1 FROM "FoodLabel" fl WHERE fl."FoodId" = ${alias}."Id"))`;
}

/** Throws unless `userId` names a user, so that no food search runs for an unknown viewer. */
export function requireViewerId(userId: number): number {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error("A user id is required to search foods.");
  return userId;
}
