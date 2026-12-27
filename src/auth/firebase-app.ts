import type { ConfigService } from "@nestjs/config";
import { App, cert, getApps, initializeApp } from "firebase-admin/app";

/**
 * Turns FIREBASE_PRIVATE_KEY from the environment into a PEM string.
 * dotenv strips surrounding quotes but `docker run --env-file` keeps them,
 * and both leave line breaks escaped as `\n`.
 */
function normalizeFirebasePrivateKey(raw: string): string {
  const trimmed = raw.trim();
  const unquoted = /^(["'])([\s\S]*)\1$/.exec(trimmed)?.[2] ?? trimmed;
  return unquoted.replace(/\\n/g, "\n").trim();
}

/** The server's one Firebase app, or null without a service account. Throws when the account's key is broken. */
export function getFirebaseApp(config: ConfigService): App | null {
  const [existing] = getApps();
  if (existing) return existing;

  const projectId = (config.get<string>("FIREBASE_PROJECT_ID") || "").trim();
  const clientEmail = (config.get<string>("FIREBASE_CLIENT_EMAIL") || "").trim();
  const privateKey = normalizeFirebasePrivateKey(config.get<string>("FIREBASE_PRIVATE_KEY") || "");
  if (!projectId || !clientEmail || !privateKey) return null;

  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}
