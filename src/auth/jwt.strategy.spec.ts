import { JwtStrategy } from "./jwt.strategy";

const build = (users: { id: number; delFlag: boolean }[]) => {
  const existsBy = jest.fn(async (where: { id: number; delFlag: boolean }) =>
    users.some((user) => user.id === where.id && user.delFlag === where.delFlag));
  const config = { get: () => "secret" };
  return { strategy: new JwtStrategy(config as never, { existsBy } as never), existsBy };
};
const token = { sub: "7", email: "a@example.com", type: "access" } as never;

describe("JwtStrategy", () => {
  it("accepts the token of an existing user", async () => {
    const { strategy } = build([{ id: 7, delFlag: false }]);
    await expect(strategy.validate(token)).resolves.toEqual({ userId: 7, email: "a@example.com" });
  });

  it.each([
    ["deleted", [{ id: 7, delFlag: true }]],
    ["unknown", []],
  ])("refuses a token that is still valid when its user is %s", async (_name, users) => {
    await expect(build(users).strategy.validate(token)).rejects.toMatchObject({
      status: 401, response: { errorKey: "auth.errors.invalidAccessToken" },
    });
  });

  it("does not ask the database about a refresh token", async () => {
    const { strategy, existsBy } = build([{ id: 7, delFlag: false }]);
    await expect(strategy.validate({ sub: 7, type: "refresh" } as never)).rejects.toMatchObject({ status: 401 });
    expect(existsBy).not.toHaveBeenCalled();
  });
});
