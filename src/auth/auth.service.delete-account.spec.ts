import { Logger } from "@nestjs/common";
import { getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { AuthService } from "./auth.service";
import { eraseUserData } from "./erase-user-data";
import { eraseUserPhotos } from "./erase-user-photos";

// What they delete is tested in their own specs.
jest.mock("./erase-user-data", () => ({ eraseUserData: jest.fn() }));
jest.mock("./erase-user-photos", () => ({ eraseUserPhotos: jest.fn() }));
jest.mock("firebase-admin/app", () => ({ cert: jest.fn(), getApps: jest.fn(), initializeApp: jest.fn() }));
jest.mock("firebase-admin/auth", () => ({ getAuth: jest.fn() }));

function build() {
  const steps: string[] = [];
  let accounts = [{ ProviderSubject: "uid-google" }, { ProviderSubject: "uid-apple" }];
  const manager = {
    findOne: jest.fn().mockResolvedValue({ id: 7 }),
    query: jest.fn(async () => accounts),
    transaction: async (work: (manager: unknown) => Promise<unknown>) => {
      const result = await work(manager);
      steps.push("commit");
      return result;
    },
  };
  (eraseUserData as jest.Mock).mockImplementation(async () => {
    accounts = [];
    steps.push("data");
  });
  const deleteUser = jest.fn(async (uid: string) => { steps.push(uid); });
  (getApps as jest.Mock).mockReturnValue([{ name: "app" }]);
  (getAuth as jest.Mock).mockReturnValue({ deleteUser });
  (eraseUserPhotos as jest.Mock).mockImplementation(async () => {
    steps.push("photos");
    return { failed: [] };
  });
  const unused = {} as never;
  const service = new AuthService(
    unused, unused, unused, unused, unused, { manager } as never, unused, unused, unused, unused,
    unused, unused, unused, unused,
  );
  return { service, manager, steps, deleteUser };
}

describe("AuthService account deletion", () => {
  let logged: jest.SpyInstance;
  beforeEach(() => {
    jest.resetAllMocks();
    logged = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });
  afterEach(() => logged.mockRestore());

  it("deletes the photos and the Firebase sign-in records only after the data is gone for good", async () => {
    const { service, manager, steps } = build();
    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });
    expect(steps).toEqual(["data", "commit", "photos", "uid-google", "uid-apple"]);
    expect(eraseUserData).toHaveBeenCalledWith(manager, 7);
    expect(logged).not.toHaveBeenCalled();
  });

  it("keeps the photos and the sign-in records when the data could not be deleted", async () => {
    const { service, deleteUser } = build();
    (eraseUserData as jest.Mock).mockRejectedValue(new Error("connection lost"));
    await expect(service.deleteOwnAccount(7)).rejects.toThrow("connection lost");
    expect(eraseUserPhotos).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("succeeds and logs only the user id when a sign-in record cannot be deleted", async () => {
    const { service, deleteUser } = build();
    deleteUser.mockRejectedValueOnce(Object.assign(new Error("uid-google a@example.com"), { code: "auth/internal-error" }));
    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });
    expect(deleteUser).toHaveBeenCalledTimes(2);
    expect(logged.mock.calls).toEqual([["Firebase sign-in records of deleted user 7 are left: 1"]]);
  });

  it("succeeds and logs the user id and what is left when photos cannot be deleted", async () => {
    const { service } = build();
    (eraseUserPhotos as jest.Mock).mockResolvedValue({ failed: ["weight/7/", "meal-images/7/"] });
    await expect(service.deleteOwnAccount(7)).resolves.toEqual({ success: true });
    expect(logged).toHaveBeenCalledWith("photos of deleted user 7 are left in: weight/7/, meal-images/7/");
  });
});
