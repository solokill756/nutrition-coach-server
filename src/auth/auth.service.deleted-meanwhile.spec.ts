import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { AdminUsersService } from "../admin/users/admin-users.service";
import { AuthService } from "./auth.service";

type Row = Record<string, unknown>;

/** One stored row, with TypeORM's rules: save() writes the whole entity back, update() only a row that matches. */
function table(row: Row | null) {
  const store = { row };
  const matches = (where: Row) => store.row !== null &&
    ["id", "delFlag"].every((key) => !(key in where) || where[key] === store.row![key]);
  return {
    store,
    repo: {
      findOne: jest.fn(async ({ where }: { where: Row }) => (matches(where) ? { ...store.row } : null)),
      save: jest.fn(async (entity: Row) => { store.row = { ...store.row, ...entity }; return entity; }),
      create: (entity: Row) => entity,
      update: jest.fn(async (where: Row, changes: Row) => {
        if (!matches(where)) return { affected: 0 };
        store.row = { ...store.row, ...changes };
        return { affected: 1 };
      }),
    },
  };
}

const EMPTY = { id: 7, delFlag: true, email: null, passwordHash: null, displayName: "Deleted user", status: 0 };

function build() {
  const users = table({
    id: 7, delFlag: false, email: "a@example.com", passwordHash: bcrypt.hashSync("password1", 4),
    displayName: "An", status: 1, loginAttemptCount: 0, lockoutUntil: null,
  });
  // The account is deleted right after the first read of the user.
  const { findOne } = users.repo;
  const read = findOne.getMockImplementation()!;
  findOne.mockImplementationOnce(async (options) => {
    const found = await read(options);
    users.store.row = { ...EMPTY };
    return found;
  });
  const sessions = table(null);
  const unused = {} as never;
  const service = new AuthService(
    { get: (key: string) => (key === "BCRYPT_ROUNDS" ? "4" : undefined) } as never, new JwtService(), unused, unused,
    unused, users.repo as never, sessions.repo as never, unused, unused, unused, unused, unused, unused, unused,
  );
  return { service, users, sessions };
}

describe("an account deleted while a request is running", () => {
  it.each([
    ["a login", (s: AuthService) => s.login({ email: "a@example.com", password: "password1" }), 401],
    ["a login with a wrong password", (s: AuthService) => s.login({ email: "a@example.com", password: "nope" }), 401],
    ["a password reset", (s: AuthService) => s.resetPassword({ token: "code", newPassword: "password2" }), 400],
    ["a profile edit", (s: AuthService) => s.patchProfile(7, { displayName: "Binh", newPassword: "password2" }), 401],
  ])("is not brought back by %s", async (_name, request, status) => {
    const { service, users, sessions } = build();
    await expect(request(service)).rejects.toMatchObject({ status });
    expect(users.store.row).toEqual(EMPTY);
    expect(sessions.store.row).toBeNull();
  });

  it("gets no reset code", async () => {
    const { service, users } = build();
    await expect(service.forgotPassword({ email: "a@example.com" })).resolves.toEqual({ success: true });
    expect(users.store.row).toEqual(EMPTY);
  });

  it("gets no session back from a token refresh", async () => {
    const { service, sessions } = build();
    const refreshToken = new JwtService().sign(
      { sub: 7, sid: "s", type: "refresh" }, { secret: "dev-refresh-secret-change-me" },
    );
    // The session is deleted right after it was read; save() would insert it again.
    sessions.repo.findOne.mockResolvedValueOnce({ id: "s", userId: 7, deviceInfo: "phone", ipAddress: "10.0.0.1" });
    await expect(service.refresh({ refreshToken })).rejects.toMatchObject({ status: 401 });
    expect(sessions.store.row).toBeNull();
  });

  it("is not brought back by an admin who blocks it", async () => {
    const { users } = build();
    const admin = new AdminUsersService(users.repo as never);
    await expect(admin.updateStatus(7, 1, { isActive: false })).rejects.toMatchObject({ status: 404 });
    expect(users.store.row).toEqual(EMPTY);
  });

  it("still logs in, and counts wrong passwords, when nothing was deleted", async () => {
    const { service, users, sessions } = build();
    users.repo.findOne.mockReset().mockImplementation(async () => ({ ...users.store.row }));
    await expect(service.login({ email: "a@example.com", password: "nope" })).rejects.toMatchObject({ status: 401 });
    expect(users.store.row).toMatchObject({ loginAttemptCount: 1, email: "a@example.com" });
    await expect(service.login({ email: "a@example.com", password: "password1" })).resolves.toMatchObject({ user: { id: 7 } });
    expect(users.store.row).toMatchObject({ loginAttemptCount: 0, lockoutUntil: null, lastLoginAt: expect.any(Date) });
    expect(sessions.store.row).toMatchObject({ userId: 7 });
  });
});
