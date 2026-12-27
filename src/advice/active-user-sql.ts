/**
 * The end of an `INSERT ... SELECT` that writes a row for the user $1, and none when the account is deleted.
 * The lock makes account deletion wait for the insert, so that it also erases the new row. An insert that comes
 * later waits for the deletion and then finds no active user.
 */
export const LOCKED_ACTIVE_USER = `FROM "AppUser" WHERE "Id" = $1 AND "DelFlag" = false FOR SHARE`;

/**
 * The same for a row that needs the person's consent to AI. It locks the consent too: a withdrawal either comes
 * first, and then no row is written, or waits for the insert.
 */
export const LOCKED_CONSENTING_USER =
  `FROM "AppUser" JOIN "AdviceConsent" ON "UserId" = "Id" WHERE "Id" = $1 AND "DelFlag" = false AND "Allowed" = true FOR SHARE`;

/** For an UPDATE of "Advice". It creates no row, so it needs no lock. */
export const ACTIVE_OWNER =
  `EXISTS (SELECT 1 FROM "AppUser" u WHERE u."Id" = "Advice"."UserId" AND u."DelFlag" = false)`;
