import type { ConfigService } from "@nestjs/config";
import { getStorage } from "firebase-admin/storage";
import { rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { photosRoot } from "../common/http/photo-file";
import { requireUserId } from "./erase-user-data";
import { getFirebaseApp } from "./firebase-app";
import { EraseJob, runEraseJobs } from "./run-erase-jobs";

/** The folders the app uploads to, each with one folder per user id (mobile-rn/src/lib/media-upload.ts). */
const FIREBASE_FOLDERS = ["avatar-images", "ingredient-images", "recipe-images", "meal-images", "weight"];

/**
 * Deletes a person's photos on this server and, when Firebase is configured, in FIREBASE_STORAGE_BUCKET.
 * Failures do not throw: `failed` names the folders that may still hold photos, also those not done in time.
 */
export async function eraseUserPhotos(
  userId: number, config: ConfigService, root = photosRoot,
): Promise<{ failed: string[] }> {
  requireUserId(userId);
  const directory = resolve(root, String(userId));
  if (dirname(directory) !== resolve(root)) throw new Error("The photo folder is outside the photo root.");

  const jobs: EraseJob[] = [
    { name: `storage/photos/${userId}/`, erase: () => rm(directory, { recursive: true, force: true }) },
  ];
  const bucketName = config.get<string>("FIREBASE_STORAGE_BUCKET")?.trim();
  // Without the bucket's name the photos cannot be deleted, but the app may have uploaded some: report them.
  if (bucketName || config.get<string>("FIREBASE_PROJECT_ID")?.trim()) {
    for (const folder of FIREBASE_FOLDERS) {
      const prefix = `${folder}/${userId}/`;
      jobs.push({ name: prefix, erase: () => eraseFirebaseFolder(config, bucketName, prefix) });
    }
  }

  return { failed: await runEraseJobs(jobs) };
}

async function eraseFirebaseFolder(config: ConfigService, bucketName: string | undefined, prefix: string): Promise<void> {
  if (!bucketName) throw new Error("FIREBASE_STORAGE_BUCKET is not set.");
  const app = getFirebaseApp(config);
  if (!app) throw new Error("Firebase has no service account.");
  // `force` goes on with the other files when one cannot be deleted.
  await getStorage(app).bucket(bucketName).deleteFiles({ prefix, force: true });
}
