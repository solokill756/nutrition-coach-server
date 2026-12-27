import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import type { DatabaseSync } from "node:sqlite";
import { AuthService } from "./auth.service";

const COLUMNS: Record<string, string> = {
  id: "Id", email: "Email", passwordHash: "PasswordHash", displayName: "DisplayName", status: "Status",
  delFlag: "DelFlag", loginAttemptCount: "LoginAttemptCount", lockoutUntil: "LockoutUntil", lastLoginAt: "LastLoginAt",
};
const toSql = (value: unknown) => (value instanceof Date ? value.toISOString() : typeof value === "boolean" ? Number(value) : value);

/** Runs the service's own SQL on an in-memory SQLite table. */
function build(env: Record<string, string> = {}) {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db: DatabaseSync = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE "AppUser" (${Object.values(COLUMNS).map((column) => `"${column}"`).join(", ")})`);
  const query = async (sql: string, parameters: unknown[] = []) =>
    db.prepare(sql.replace(/\$(\d+)/g, "?$1")).all(...(parameters.map(toSql) as number[]));
  const insert = (id: number, over: Record<string, unknown> = {}) => {
    const row: Record<string, unknown> = {
      id, email: `user${id}@example.com`, passwordHash: bcrypt.hashSync("password1", 4), displayName: "An", status: 1,
      delFlag: false, loginAttemptCount: 0, lockoutUntil: null, lastLoginAt: null, ...over,
    };
    const names = Object.keys(COLUMNS);
    db.prepare(`INSERT INTO "AppUser" VALUES (${names.map(() => "?")})`).run(...(names.map((name) => toSql(row[name])) as number[]));
  };
  const read = (id: number) => {
    const row = db.prepare(`SELECT * FROM "AppUser" WHERE "Id" = ?`).get(id)!;
    const user = Object.fromEntries(Object.entries(COLUMNS).map(([name, column]) => [name, row[column]]));
    return { ...user, lockoutUntil: user.lockoutUntil ? new Date(String(user.lockoutUntil)) : null } as Record<string, any>;
  };
  const users = {
    query: jest.fn(query),
    findOne: jest.fn(async ({ where }) => {
      const [row] = await query(`SELECT "Id" FROM "AppUser" WHERE "Email" = $1 AND "DelFlag" = false`, [
        where.email.objectLiteralParameters.email,
      ]);
      return row ? read(Number(row.Id)) : null;
    }),
    update: async (where: { id: number }, changes: Record<string, unknown>) => {
      const names = Object.keys(changes);
      const rows = await query(
        `UPDATE "AppUser" SET ${names.map((name, i) => `"${COLUMNS[name]}" = $${i + 2}`)}
          WHERE "Id" = $1 AND "DelFlag" = false RETURNING "Id"`, [where.id, ...Object.values(changes)],
      );
      return { affected: rows.length };
    },
  };
  const sessions = { create: (row: unknown) => row, save: jest.fn() };
  const unused = {} as never;
  const service = new AuthService(
    { get: (key: string) => env[key] } as never, new JwtService(), unused, unused, unused, users as never,
    sessions as never, unused, unused, unused, unused, unused, unused, unused,
  );
  const login = (id: number, password: string) => service.login({ email: `user${id}@example.com`, password });
  return { insert, read, users, login, query };
}

const refusal = (errorKey: string) => ({ status: 401, response: { errorKey } });

describe("AuthService failed logins", () => {
  it("counts every wrong password when they arrive together, and locks the account", async () => {
    const { insert, read, login } = build();
    insert(7);
    insert(8);
    const before = Date.now();

    const results = await Promise.allSettled(Array.from({ length: 5 }, () => login(7, "nope")));

    results.forEach((result) =>
      expect(result).toMatchObject({ status: "rejected", reason: refusal("auth.errors.invalidCredentials") }));
    expect(read(7).loginAttemptCount).toBe(5);
    expect(read(7).lockoutUntil.getTime()).toBeGreaterThanOrEqual(before + 30 * 60_000);
    await expect(login(7, "password1")).rejects.toMatchObject(refusal("auth.errors.accountTemporarilyLocked"));
    expect(read(8)).toMatchObject({ loginAttemptCount: 0, lockoutUntil: null });
  });

  it("does not lock below the configured limit, and starts again after a login", async () => {
    const { insert, read, login } = build({ AUTH_MAX_LOGIN_ATTEMPTS: "3" });
    // An old row can have no counter.
    insert(7, { loginAttemptCount: null });
    await expect(login(7, "nope")).rejects.toBeDefined();
    await expect(login(7, "nope")).rejects.toBeDefined();
    expect(read(7)).toMatchObject({ loginAttemptCount: 2, lockoutUntil: null });
    await expect(login(7, "password1")).resolves.toMatchObject({ user: { id: 7 } });
    expect(read(7)).toMatchObject({ loginAttemptCount: 0, lockoutUntil: null });
  });

  it("changes nothing on an account that was deleted while the password was checked", async () => {
    const { insert, read, users, login, query } = build();
    insert(7);
    const find = users.findOne.getMockImplementation()!;
    users.findOne.mockImplementationOnce(async (options) => {
      const found = await find(options);
      await query(`UPDATE "AppUser" SET "DelFlag" = true`);
      return found;
    });
    await expect(login(7, "nope")).rejects.toMatchObject(refusal("auth.errors.invalidCredentials"));
    expect(read(7)).toMatchObject({ loginAttemptCount: 0, lockoutUntil: null });
  });
});
