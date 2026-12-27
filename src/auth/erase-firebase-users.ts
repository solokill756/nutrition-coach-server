import type { ConfigService } from "@nestjs/config";
import { getAuth } from "firebase-admin/auth";
import type { EntityManager } from "typeorm";
import { getFirebaseApp } from "./firebase-app";
import { runEraseJobs } from "./run-erase-jobs";

/**
 * The person's Firebase user ids. Google and Apple sign-in both go through a Firebase ID token, whose uid is
 * stored as "ProviderSubject". A provider added later without Firebase must stay out of this list.
 */
const FIREBASE_USER_IDS = `SELECT DISTINCT "ProviderSubject" FROM "UserExternalAccount"
  WHERE "UserId" = $1 AND "Provider" IN ('google', 'apple')`;

/** Read them before the person's rows are deleted. */
export async function firebaseUserIds(manager: EntityManager, userId: number): Promise<string[]> {
  const rows: { ProviderSubject: string }[] = await manager.query(FIREBASE_USER_IDS, [userId]);
  return rows.map((row) => row.ProviderSubject);
}

/** Deletes sign-in records in Firebase Authentication. Does not throw: `failed` counts those that may be left. */
export async function eraseFirebaseUsers(uids: string[], config: ConfigService): Promise<{ failed: number }> {
  const left = await runEraseJobs(uids.map((uid) => ({ name: uid, erase: () => eraseFirebaseUser(uid, config) })));
  return { failed: left.length };
}

async function eraseFirebaseUser(uid: string, config: ConfigService): Promise<void> {
  const app = getFirebaseApp(config);
  if (!app) throw new Error("Firebase has no service account.");
  try {
    await getAuth(app).deleteUser(uid);
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
  }
}
