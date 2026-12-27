import { AuthService } from "./auth.service";

function build() {
  const steps: string[] = [];
  const user = { id: 7, delFlag: false, email: "a@example.com" };
  const query = jest.fn(async (sql: string, _parameters: unknown[]) => { steps.push(sql); });
  const appUserRepo = {
    findOne: jest.fn().mockResolvedValue(user),
    save: jest.fn(async () => { steps.push("save user"); }),
    manager: { query },
  };
  const rows = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
  const unused = {} as never;
  const service = new AuthService(
    unused, unused, unused, unused, unused, appUserRepo as never, unused, unused, rows as never, unused,
    rows as never, unused, unused,
  );
  jest.spyOn(service, "logoutAll").mockResolvedValue({ success: true });
  return { service, user, query, steps };
}

describe("AuthService account deletion", () => {
  it("erases the user's advice, AI call counts and consent", async () => {
    const { service, user, query, steps } = build();

    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });

    expect(steps).toEqual([
      `DELETE FROM "Advice" WHERE "UserId" = $1`,
      `DELETE FROM "AdviceAiCall" WHERE "UserId" = $1`,
      `DELETE FROM "AdviceConsent" WHERE "UserId" = $1`,
      "save user",
    ]);
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([[7], [7], [7]]);
    expect(user.delFlag).toBe(true);
  });

  it("leaves the account in place when the advice cannot be erased, so the user can try again", async () => {
    const { service, user, query } = build();
    query.mockRejectedValueOnce(new Error("connection lost"));
    await expect(service.deleteOwnAccount(7)).rejects.toThrow("connection lost");
    expect(user.delFlag).toBe(false);
  });
});
