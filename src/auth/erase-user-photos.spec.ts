import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getApps } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { eraseUserPhotos } from "./erase-user-photos";

jest.mock("firebase-admin/app", () => ({ cert: jest.fn(), getApps: jest.fn(), initializeApp: jest.fn() }));
jest.mock("firebase-admin/storage", () => ({ getStorage: jest.fn() }));

const PREFIXES = ["avatar-images/7/", "ingredient-images/7/", "recipe-images/7/", "meal-images/7/", "weight/7/"];
const app = { name: "app" };
const deleteFiles = jest.fn();
const bucket = jest.fn(() => ({ deleteFiles }));
const configOf = (env: Record<string, string>) => ({ get: (key: string) => env[key] }) as never;
const noFirebase = configOf({});
const withFirebase = configOf({ FIREBASE_STORAGE_BUCKET: "photos.example.app" });

let root: string;
beforeEach(async () => {
  jest.resetAllMocks();
  bucket.mockReturnValue({ deleteFiles });
  (getApps as jest.Mock).mockReturnValue([app]);
  (getStorage as jest.Mock).mockReturnValue({ bucket });
  deleteFiles.mockResolvedValue(undefined);
  root = join(await mkdtemp(join(tmpdir(), "photos-")), "photos");
  for (const owner of ["7", "77"]) {
    await mkdir(join(root, owner), { recursive: true });
    await writeFile(join(root, owner, "a.jpg"), "photo");
  }
});
afterEach(() => rm(join(root, ".."), { recursive: true, force: true }));

describe("eraseUserPhotos", () => {
  it("deletes the person's folder on the server and no other", async () => {
    await expect(eraseUserPhotos(7, noFirebase, root)).resolves.toEqual({ failed: [] });
    expect(await readdir(root)).toEqual(["77"]);
    expect(getStorage).not.toHaveBeenCalled();
  });

  it("is fine without any photo", async () => {
    await expect(eraseUserPhotos(8, noFirebase, root)).resolves.toEqual({ failed: [] });
  });

  it.each([0, -7, 7.5, NaN, Infinity, "7" as never, ".." as never, "" as never, undefined as never])(
    "refuses the user id %p and touches nothing", async (userId) => {
      await expect(eraseUserPhotos(userId, withFirebase, root)).rejects.toThrow("user id");
      expect((await readdir(root)).sort()).toEqual(["7", "77"]);
      expect(existsSync(root)).toBe(true);
      expect(deleteFiles).not.toHaveBeenCalled();
    },
  );

  it("deletes every folder the app uploads to in the configured bucket", async () => {
    await expect(eraseUserPhotos(7, withFirebase, root)).resolves.toEqual({ failed: [] });
    expect(getStorage).toHaveBeenCalledWith(app);
    expect(bucket).toHaveBeenCalledWith("photos.example.app");
    // The closing slash keeps user 77 out. `force` goes on after a file that cannot be deleted.
    expect(deleteFiles.mock.calls).toEqual(PREFIXES.map((prefix) => [{ prefix, force: true }]));
  });

  it("names the folders that are left and still deletes the others", async () => {
    deleteFiles.mockImplementation(async ({ prefix }) => {
      if (prefix === "meal-images/7/") throw [new Error("denied")];
    });
    await expect(eraseUserPhotos(7, withFirebase, root)).resolves.toEqual({ failed: ["meal-images/7/"] });
    expect(deleteFiles).toHaveBeenCalledTimes(5);
    expect(await readdir(root)).toEqual(["77"]);
  });

  it("reports every Firebase folder when a bucket is set but Firebase has no credentials", async () => {
    (getApps as jest.Mock).mockReturnValue([]);
    await expect(eraseUserPhotos(7, withFirebase, root)).resolves.toEqual({ failed: PREFIXES });
    expect(await readdir(root)).toEqual(["77"]);
  });

  it("reports every Firebase folder when Firebase is configured but the bucket is not", async () => {
    const noBucket = configOf({ FIREBASE_PROJECT_ID: "demo-project" });
    await expect(eraseUserPhotos(7, noBucket, root)).resolves.toEqual({ failed: PREFIXES });
    expect(await readdir(root)).toEqual(["77"]);
    expect(getStorage).not.toHaveBeenCalled();
  });

  it("stops waiting after ten seconds in total and names what is not finished", async () => {
    let fail = (_error: Error) => {};
    deleteFiles.mockImplementation(({ prefix }) => (prefix === "weight/7/" || prefix === "meal-images/7/"
      ? new Promise((_resolve, reject) => { fail = reject; }) : Promise.resolve()));
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    try {
      let result: unknown;
      const erased = eraseUserPhotos(7, withFirebase, root).then((value) => { result = value; });
      while (existsSync(join(root, "7"))) await new Promise(setImmediate);
      await jest.advanceTimersByTimeAsync(9_999);
      expect(result).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
      await erased;
      expect(result).toEqual({ failed: ["meal-images/7/", "weight/7/"] });
      // A failure that arrives later is nobody's problem any more.
      fail(new Error("timeout"));
      await new Promise(setImmediate);
    } finally {
      jest.useRealTimers();
    }
  });

  it("leaves no timer behind when it is done in time", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    try {
      await eraseUserPhotos(7, withFirebase, root);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("names the server folder when the disk fails", async () => {
    // A file where the photo root should be, so the folder below it cannot be reached.
    const { failed } = await eraseUserPhotos(7, noFirebase, join(root, "7", "a.jpg"));
    expect(failed).toEqual(["storage/photos/7/"]);
  });
});
