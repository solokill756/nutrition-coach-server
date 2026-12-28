import { UsersController } from "./users.controller";

describe("UsersController", () => {
  it("clears the cached suggestions of every day when the goal changes", async () => {
    const events = { emitDiaryChanged: jest.fn() };
    const auth = { patchUserGoal: jest.fn(async () => ({ id: 1 })) };
    const controller = new UsersController(auth as never, events as never, {} as never);

    await expect(controller.patchGoal({ user: { userId: 1 } } as never, { goalType: "maintenance" })).resolves.toEqual({ id: 1 });

    expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, expect.any(String), { allDates: true });
  });
});
