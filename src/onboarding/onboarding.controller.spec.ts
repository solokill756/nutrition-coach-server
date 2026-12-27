import { OnboardingController } from "./onboarding.controller";

describe("OnboardingController", () => {
  it("clears the cached suggestions of every day when the conditions change", async () => {
    const events = { emitDiaryChanged: jest.fn() };
    const onboarding = { updateHealthProfile: jest.fn(async () => ({ saved: true })) };
    const controller = new OnboardingController(onboarding as never, events as never);

    await controller.updateHealthProfile({ user: { userId: 1 } } as never, { conditionTypes: ["diabetes"] });

    expect(events.emitDiaryChanged).toHaveBeenCalledWith(1, expect.any(String), { allDates: true });
  });
});
