import { getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { eraseFirebaseUsers } from "./erase-firebase-users";

jest.mock("firebase-admin/app", () => ({ cert: jest.fn(), getApps: jest.fn(), initializeApp: jest.fn() }));
jest.mock("firebase-admin/auth", () => ({ getAuth: jest.fn() }));

const app = { name: "app" };
const deleteUser = jest.fn();
const config = { get: () => undefined } as never;

beforeEach(() => {
  jest.resetAllMocks();
  (getApps as jest.Mock).mockReturnValue([app]);
  (getAuth as jest.Mock).mockReturnValue({ deleteUser });
  deleteUser.mockResolvedValue(undefined);
});

describe("eraseFirebaseUsers", () => {
  it("deletes every sign-in record", async () => {
    await expect(eraseFirebaseUsers(["uid-1", "uid-2"], config)).resolves.toEqual({ failed: 0 });
    expect(getAuth).toHaveBeenCalledWith(app);
    expect(deleteUser.mock.calls).toEqual([["uid-1"], ["uid-2"]]);
  });

  it("does not touch Firebase for a person who never used it", async () => {
    await expect(eraseFirebaseUsers([], config)).resolves.toEqual({ failed: 0 });
    expect(getApps).not.toHaveBeenCalled();
  });

  it("counts a record that is already gone as deleted, and goes on after a failure", async () => {
    deleteUser
      .mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "auth/user-not-found" }))
      .mockRejectedValueOnce(Object.assign(new Error("denied"), { code: "auth/insufficient-permission" }));
    await expect(eraseFirebaseUsers(["uid-1", "uid-2", "uid-3"], config)).resolves.toEqual({ failed: 1 });
    expect(deleteUser).toHaveBeenCalledTimes(3);
  });

  it("reports the records when Firebase is not configured", async () => {
    (getApps as jest.Mock).mockReturnValue([]);
    await expect(eraseFirebaseUsers(["uid-1", "uid-2"], config)).resolves.toEqual({ failed: 2 });
  });

  it("stops waiting after ten seconds", async () => {
    deleteUser.mockImplementation((uid) => (uid === "uid-1" ? new Promise(() => undefined) : Promise.resolve()));
    jest.useFakeTimers();
    try {
      let result: unknown;
      const erased = eraseFirebaseUsers(["uid-1", "uid-2"], config).then((value) => { result = value; });
      await jest.advanceTimersByTimeAsync(9_999);
      expect(result).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
      await erased;
      expect(result).toEqual({ failed: 1 });
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
