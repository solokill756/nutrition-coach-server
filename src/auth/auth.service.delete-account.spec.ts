import { Logger } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { eraseUserData } from "./erase-user-data";
import { eraseUserPhotos } from "./erase-user-photos";

// What they delete is tested in their own specs.
jest.mock("./erase-user-data", () => ({ eraseUserData: jest.fn() }));
jest.mock("./erase-user-photos", () => ({ eraseUserPhotos: jest.fn() }));

function build() {
  const steps: string[] = [];
  const manager = {
    findOne: jest.fn().mockResolvedValue({ id: 7 }),
    transaction: async (work: (manager: unknown) => Promise<void>) => {
      await work(manager);
      steps.push("commit");
    },
  };
  (eraseUserData as jest.Mock).mockImplementation(async () => { steps.push("data"); });
  (eraseUserPhotos as jest.Mock).mockImplementation(async () => {
    steps.push("photos");
    return { failed: [] };
  });
  const unused = {} as never;
  const service = new AuthService(
    unused, unused, unused, unused, unused, { manager } as never, unused, unused, unused, unused,
    unused, unused, unused, unused,
  );
  return { service, manager, steps };
}

describe("AuthService account deletion", () => {
  let logged: jest.SpyInstance;
  beforeEach(() => {
    jest.resetAllMocks();
    logged = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });
  afterEach(() => logged.mockRestore());

  it("deletes the photos only after the data is gone for good", async () => {
    const { service, manager, steps } = build();
    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });
    expect(steps).toEqual(["data", "commit", "photos"]);
    expect(eraseUserData).toHaveBeenCalledWith(manager, 7);
    expect(logged).not.toHaveBeenCalled();
  });

  it("keeps the photos when the data could not be deleted", async () => {
    const { service } = build();
    (eraseUserData as jest.Mock).mockRejectedValue(new Error("connection lost"));
    await expect(service.deleteOwnAccount(7)).rejects.toThrow("connection lost");
    expect(eraseUserPhotos).not.toHaveBeenCalled();
  });

  it("succeeds and logs the user id and what is left when photos cannot be deleted", async () => {
    const { service } = build();
    (eraseUserPhotos as jest.Mock).mockResolvedValue({ failed: ["weight/7/", "meal-images/7/"] });
    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });
    expect(logged).toHaveBeenCalledWith("photos of deleted user 7 are left in: weight/7/, meal-images/7/");
  });
});
