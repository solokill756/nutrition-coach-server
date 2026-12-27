import { AuthService } from "./auth.service";

function build() {
  const steps: string[] = [];
  let account = { id: 7, delFlag: false, email: "a@example.com" as string | null };
  const query = jest.fn(async (sql: string, _parameters: unknown[]) => { steps.push(sql); });
  const manager = {
    query,
    save: jest.fn(async (_entity: unknown, user: typeof account) => {
      steps.push("save user");
      account = { ...user };
    }),
  };
  const appUserRepo = {
    findOne: jest.fn(async () => ({ ...account })),
    manager: {
      transaction: async (work: (inside: typeof manager) => Promise<void>) => {
        const before = account;
        steps.push("begin");
        try {
          await work(manager);
        } catch (error) {
          account = before;
          throw error;
        }
        steps.push("commit");
      },
    },
  };
  const rows = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
  const unused = {} as never;
  const service = new AuthService(
    unused, unused, unused, unused, unused, appUserRepo as never, unused, unused, rows as never, unused,
    rows as never, unused, unused,
  );
  jest.spyOn(service, "logoutAll").mockResolvedValue({ success: true });
  return { service, account: () => account, query, steps };
}

describe("AuthService account deletion", () => {
  // In this order, advice saved while the account is being deleted is erased too.
  it("marks the account, then erases the advice, AI call counts and consent in the same transaction", async () => {
    const { service, account, query, steps } = build();

    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });

    expect(steps).toEqual([
      "begin",
      "save user",
      `DELETE FROM "Advice" WHERE "UserId" = $1`,
      `DELETE FROM "AdviceAiCall" WHERE "UserId" = $1`,
      `DELETE FROM "AdviceConsent" WHERE "UserId" = $1`,
      "commit",
    ]);
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([[7], [7], [7]]);
    expect(account()).toMatchObject({ delFlag: true, email: null });
  });

  it("leaves the account in place when the advice cannot be erased, so the user can try again", async () => {
    const { service, account, query } = build();
    query.mockRejectedValueOnce(new Error("connection lost"));
    await expect(service.deleteOwnAccount(7)).rejects.toThrow("connection lost");
    expect(account()).toMatchObject({ delFlag: false, email: "a@example.com" });
  });
});
