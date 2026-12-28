import { OnboardingController } from "./onboarding.controller";

describe("OnboardingController", () => {
  // Each of them can change the limits, which suggestions of every day are built on.
  it.each(["updateBasicInfo", "updateHealthProfile", "updateGoalPreferences", "complete"] as const)(
    "clears the cached suggestions of every day after %s", async (method) => {
      const events = { emitDiaryChanged: jest.fn() };
      const onboarding = { [method]: jest.fn(async () => ({ saved: true })) };
      const controller = new OnboardingController(onboarding as never, events as never);

      await controller[method]({ user: { userId: 1 } } as never, {} as never);

      expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, expect.any(String), { allDates: true });
    },
  );
});
