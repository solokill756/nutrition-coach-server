import type { ConfigService } from "@nestjs/config";
import { getStorage } from "firebase-admin/storage";
import { rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { photosRoot } from "../common/http/photo-file";
import { requireUserId } from "./erase-user-data";
import { getFirebaseApp } from "./firebase-app";

/** The folders the app uploads to, each with one folder per user id (mobile-rn/src/lib/media-upload.ts). */
const FIREBASE_FOLDERS = ["avatar-images", "ingredient-images", "recipe-images", "meal-images", "weight"];

/** The person waits for the answer, and Firebase retries for minutes when it cannot be reached. */
const TIME_LIMIT_MS = 10_000;

/**
 * Deletes a person's photos on this server and, when FIREBASE_STORAGE_BUCKET is set, in Firebase.
 * Failures do not throw: `failed` names the folders that may still hold photos, also those not done in time.
 */
export async function eraseUserPhotos(
  userId: number, config: ConfigService, root = photosRoot,
): Promise<{ failed: string[] }> {
  requireUserId(userId);
  const directory = resolve(root, String(userId));
  if (dirname(directory) !== resolve(root)) throw new Error("The photo folder is outside the photo root.");

  const jobs = [{ name: `storage/photos/${userId}/`, erase: () => rm(directory, { recursive: true, force: true }) }];
  const bucketName = config.get<string>("FIREBASE_STORAGE_BUCKET")?.trim();
  if (bucketName) {
    for (const folder of FIREBASE_FOLDERS) {
      const prefix = `${folder}/${userId}/`;
      jobs.push({ name: prefix, erase: () => eraseFirebaseFolder(config, bucketName, prefix) });
    }
  }

  const left = new Set(jobs.map(({ name }) => name));
  const all = Promise.all(jobs.map(({ name, erase }) => erase().then(() => left.delete(name), () => undefined)));
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, TIME_LIMIT_MS); });
  await Promise.race([all, limit]);
  clearTimeout(timer);
  return { failed: [...left] };
}

async function eraseFirebaseFolder(config: ConfigService, bucketName: string, prefix: string): Promise<void> {
  const app = getFirebaseApp(config);
  if (!app) throw new Error("Firebase has no service account.");
  // `force` goes on with the other files when one cannot be deleted.
  await getStorage(app).bucket(bucketName).deleteFiles({ prefix, force: true });
}
