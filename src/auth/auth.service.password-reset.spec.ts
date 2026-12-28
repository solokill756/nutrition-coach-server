import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { createHash } from "crypto";
import { FindOperator } from "typeorm";
import { MailNotConfiguredError } from "../common/mail/mail.service";
import { AuthService } from "./auth.service";

const EMAIL = "an@example.com";
const NOW = new Date("2026-12-27T10:00:00Z");

/** Enough of TypeORM's operators to run the service's queries in memory. */
const matches = (actual: unknown, expected: unknown): boolean => {
  if (!(expected instanceof FindOperator)) return actual === expected;
  const value = expected.value as unknown;
  const time = actual instanceof Date ? actual.getTime() : null;
  switch (expected.type) {
    case "or":
      return (value as unknown[]).some((part) => matches(actual, part));
    case "isNull":
      return actual === null;
    case "lessThanOrEqual":
      return time !== null && time <= (value as Date).getTime();
    case "moreThanOrEqual":
      return time !== null && time >= (value as Date).getTime();
    case "moreThan":
      return time !== null && time > (value as Date).getTime();
    case "raw":
      // findUserByEmail's case-insensitive match
      return String(actual).toLowerCase() === expected.objectLiteralParameters?.email;
    default:
      throw new Error(`unsupported operator ${expected.type}`);
  }
};

const build = (env: Record<string, string> = {}) => {
  const user = {
    id: 7,
    email: "An@Example.com",
    delFlag: false,
    passwordHash: "old",
    passwordChangedAt: null as Date | null,
    passwordResetToken: null as string | null,
    passwordResetExpires: null as Date | null,
    loginAttemptCount: 0,
    lockoutUntil: null as Date | null,
  };
  const find = (where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => matches(user[key as keyof typeof user], value));
  const appUserRepo = {
    findOne: jest.fn(async ({ where }) => (find(where) ? { ...user } : null)),
    update: jest.fn(async (where, changes) => {
      if (!find(where)) return { affected: 0 };
      Object.assign(user, changes);
      return { affected: 1 };
    }),
    save: jest.fn(async (changed) => Object.assign(user, changed)),
  };
  const revoke = { execute: jest.fn().mockResolvedValue({}) };
  const sessionRepo = {
    create: (row: object) => row,
    save: jest.fn(),
    createQueryBuilder: () => ({
      update: () => ({
        set: (changes: object) => ({
          where: (_sql: string, params: object) => ({ execute: () => revoke.execute(changes, params) }),
        }),
      }),
    }),
  };
  const mail = { send: jest.fn().mockResolvedValue(undefined) };
  const config = { get: (key: string) => ({ BCRYPT_ROUNDS: "4", ...env })[key] } as unknown as ConfigService;
  // What me() reads after a profile edit.
  const none = { find: async () => [], findOne: async () => null, historyDescending: async () => [] } as never;
  const unused = {} as never;
  const service = new AuthService(
    config, new JwtService(), unused, unused, unused, appUserRepo as never, sessionRepo as never,
    unused, none, none, none, none, unused, mail as never,
  );
  return { service, user, mail, revoke };
};

/** Lets the email that the response did not wait for finish. */
const settle = () => new Promise((resolve) => process.nextTick(resolve));
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const sentCode = (mail: { send: jest.Mock }, call = 0) =>
  /^[0-9a-f]{64}$/m.exec(mail.send.mock.calls[call][0].text)![0];

let logged: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick"] });
  logged = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("AuthService forgot password", () => {
  it("emails the code to the stored address in the requested language", async () => {
    const { service, user, mail } = build({ NODE_ENV: "production" });

    await expect(
      service.forgotPassword({ email: "  AN@EXAMPLE.COM ", language: "ja" }),
    ).resolves.toEqual({ success: true });
    await settle();

    const message = mail.send.mock.calls[0][0];
    expect(message.to).toBe("An@Example.com");
    expect(message.text).toContain("お心当たり");
    expect(message.text).toContain("60分");
    expect(user.passwordResetToken).toBe(sha(sentCode(mail)));
    expect(user.passwordResetExpires).toEqual(new Date(NOW.getTime() + 60 * 60_000));
  });

  it("writes in English when no language is given", async () => {
    const { service, mail } = build();
    await service.forgotPassword({ email: EMAIL });
    await settle();
    expect(mail.send.mock.calls[0][0].text).toContain("If you did not ask for this");
  });

  it("answers the same for an unknown address and sends nothing", async () => {
    const { service, mail } = build({ NODE_ENV: "production" });
    await expect(service.forgotPassword({ email: "nobody@example.com" })).resolves.toEqual({ success: true });
    await settle();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("does not wait for the email to be sent", async () => {
    const { service, mail } = build({ NODE_ENV: "production" });
    mail.send.mockReturnValue(new Promise(() => undefined));
    await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
  });

  it("returns the code outside production, as before", async () => {
    const { service, mail } = build();
    const response = await service.forgotPassword({ email: EMAIL });
    await settle();
    expect(response).toEqual({ success: true, resetToken: sentCode(mail) });
  });

  it.each(["development", "test", undefined])(
    "never returns the code when mail is configured, also when NODE_ENV is %s", async (NODE_ENV) => {
      const env = { SMTP_URL: "smtps://user:secret@host", ...(NODE_ENV ? { NODE_ENV } : {}) };
      const { service, mail } = build(env);
      await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
      await settle();
      expect(mail.send).toHaveBeenCalledTimes(1);
    },
  );

  it("logs a half-configured mail server outside production too, because the code goes nowhere", async () => {
    const { service, mail } = build({ SMTP_URL: "smtps://user:secret@host" });
    mail.send.mockRejectedValue(new MailNotConfiguredError());
    await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
    await settle();
    expect(logged.mock.calls).toEqual([["password reset email is not configured"]]);
  });

  it("logs a failed send with the error code only, and hides the code in production", async () => {
    const { service, mail } = build({ NODE_ENV: "production" });
    mail.send.mockRejectedValue(
      Object.assign(new Error(`550 ${EMAIL} smtp://user:secret@host`), { code: "EAUTH" }),
    );

    await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
    await settle();

    expect(logged.mock.calls).toEqual([["password reset email failed (EAUTH)"]]);
  });

  it("logs that mail is not configured in production", async () => {
    const { service, mail } = build({ NODE_ENV: "production" });
    mail.send.mockRejectedValue(new MailNotConfiguredError());

    await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
    await settle();

    expect(logged.mock.calls).toEqual([["password reset email is not configured"]]);
  });

  it("stays quiet outside production when mail is not configured", async () => {
    const { service, mail } = build();
    mail.send.mockRejectedValue(new MailNotConfiguredError());
    await service.forgotPassword({ email: EMAIL });
    await settle();
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([{}, { NODE_ENV: "production" }])(
    "does nothing for a second request within 60 seconds (%o)",
    async (env) => {
      const { service, user, mail } = build(env);
      await service.forgotPassword({ email: EMAIL });
      const first = user.passwordResetToken;

      jest.setSystemTime(NOW.getTime() + 59_000);
      await expect(service.forgotPassword({ email: EMAIL })).resolves.toEqual({ success: true });
      await settle();

      expect(mail.send).toHaveBeenCalledTimes(1);
      expect(user.passwordResetToken).toBe(first);
      await expect(
        service.resetPassword({ token: sentCode(mail), newPassword: "new-password" }),
      ).resolves.toEqual({ success: true });
    },
  );

  it("sends one email when two requests arrive together", async () => {
    const { service, mail } = build();
    await Promise.all([
      service.forgotPassword({ email: EMAIL }),
      service.forgotPassword({ email: EMAIL }),
    ]);
    await settle();
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it("sends a new code after 60 seconds, using the configured lifetime", async () => {
    const { service, user, mail } = build({ AUTH_RESET_TOKEN_MINUTES: "15" });
    await service.forgotPassword({ email: EMAIL });

    jest.setSystemTime(NOW.getTime() + 60_000);
    await service.forgotPassword({ email: EMAIL });
    await settle();

    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(mail.send.mock.calls[1][0].text).toContain("15 minutes");
    expect(user.passwordResetToken).toBe(sha(sentCode(mail, 1)));
  });
});

describe("AuthService reset password", () => {
  const withCode = async () => {
    const context = build();
    await context.service.forgotPassword({ email: EMAIL });
    await settle();
    return { ...context, code: sentCode(context.mail) };
  };

  it("unlocks a locked account, so the person can log in with the new password", async () => {
    const { service, user, code } = await withCode();
    Object.assign(user, { loginAttemptCount: 5, lockoutUntil: new Date(NOW.getTime() + 30 * 60_000) });
    const login = () => service.login({ email: EMAIL, password: "new-password" });
    await expect(login()).rejects.toMatchObject({ response: { errorKey: "auth.errors.accountTemporarilyLocked" } });

    await service.resetPassword({ token: code, newPassword: "new-password" });

    expect(user).toMatchObject({ loginAttemptCount: 0, lockoutUntil: null });
    await expect(login()).resolves.toMatchObject({ user: { id: 7 } });
  });

  it("accepts a code once when two requests use it at the same time", async () => {
    const { service, code } = await withCode();
    const results = await Promise.allSettled(["first-password", "second-password"].map((newPassword) =>
      service.resetPassword({ token: code, newPassword })));
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { response: { errorKey: "auth.errors.invalidOrExpiredResetToken" } },
    });
  });

  it.each([
    ["password", { newPassword: "changed-password" }],
    ["email", { email: "new@example.com" }],
  ])("refuses an older code after the %s was changed in the profile", async (_field, change) => {
    const { service, user, code } = await withCode();
    await service.patchProfile(7, change);
    expect(user).toMatchObject({ passwordResetToken: null, passwordResetExpires: null });
    await expect(service.resetPassword({ token: code, newPassword: "new-password" })).rejects.toMatchObject({
      response: { errorKey: "auth.errors.invalidOrExpiredResetToken" },
    });
  });

  it("keeps the code when only the name changes", async () => {
    const { service, code } = await withCode();
    await service.patchProfile(7, { displayName: "Binh" });
    await expect(service.resetPassword({ token: code, newPassword: "new-password" })).resolves.toEqual({ success: true });
  });

  it("uses the code once and signs out every session", async () => {
    const { service, mail, user, revoke } = build();
    await service.forgotPassword({ email: EMAIL });
    await settle();
    const dto = { token: sentCode(mail), newPassword: "new-password" };

    await expect(service.resetPassword(dto)).resolves.toEqual({ success: true });

    expect(user.passwordHash).not.toBe("old");
    expect(revoke.execute).toHaveBeenCalledWith(
      expect.objectContaining({ isRevoked: true }),
      { userId: 7 },
    );
    await expect(service.resetPassword(dto)).rejects.toMatchObject({
      response: { errorKey: "auth.errors.invalidOrExpiredResetToken" },
    });
  });
});
