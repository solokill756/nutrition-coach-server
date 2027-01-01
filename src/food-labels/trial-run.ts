// Reads the labels of a trial with the real AI, apart from start-up and the report, which are in scripts/label-trial.ts.
import { UnprocessableEntityException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import axios from "axios";
import * as fs from "fs";
import * as path from "path";
import { GeminiVisionClient } from "../ollama/gemini-vision.client";
import { LabelReaderService } from "./label-reader.service";
import type { TrialCase } from "./trial-score";
import type { ReadLabel } from "./types";

export const MIME_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
};
/** From the end of one call to the start of the next. */
export const CALL_GAP_MS = 10_000;
/** Kept beside the photos, so that a second run goes on where the first one stopped. */
export const READINGS_FILE = "readings.json";
const TOO_MANY_REQUESTS = 429;
/** After this many labels in a row that the main model did not read, it is down or the settings are wrong. */
const FAILURES_IN_A_ROW = 3;

/** `failed` means the AI call itself failed, so the photos were never judged. */
export type TrialReading = { got: ReadLabel | null; error: string | null; failed: boolean; byBackup: boolean };
type Saved = { calls: number; readings: Record<string, TrialReading> };
/** The provider's limit, our own limit, or too many failures. */
export type StopReason = "quota" | "allowance" | "failures";

export async function readCase(
  reader: LabelReaderService, folder: string, { photos }: TrialCase,
): Promise<Omit<TrialReading, "byBackup">> {
  try {
    const images = photos.map((photo) => ({
      base64: fs.readFileSync(path.join(folder, photo)).toString("base64"),
      mimeType: MIME_TYPES[path.extname(photo).toLowerCase()],
    }));
    return { got: await reader.read(images), error: null, failed: false };
  } catch (error: unknown) {
    // Keep the message only: the error object can hold the photo data.
    // "Unreadable" is an answer from the AI; anything else means the photos were never judged.
    const failed = !(error instanceof UnprocessableEntityException);
    return { got: null, error: error instanceof Error ? error.message : "lỗi không rõ", failed };
  }
}

/** What earlier runs on this folder read, and how many calls they made. A damaged file is an error: the count matters. */
export function loadReadings(folder: string): Saved {
  const file = path.join(folder, READINGS_FILE);
  if (!fs.existsSync(file)) return { calls: 0, readings: {} };
  let saved: Partial<Saved> | null = null;
  try {
    saved = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch { /* refused below */ }
  if (!Number.isInteger(saved?.calls) || typeof saved?.readings !== "object" || saved.readings === null) {
    throw new Error(`${file} bị hỏng nên không biết đã gọi AI bao nhiêu lượt.`);
  }
  return saved as Saved;
}

/** The cases that the main model has not answered yet. */
export const unread = (cases: TrialCase[], { readings }: Saved): TrialCase[] =>
  cases.filter(({ id }) => !readings[id] || readings[id].failed || readings[id].byBackup);

/**
 * Reads the labels one by one with few calls. A call is a request that leaves this machine, so the backup model and the
 * client's own second try count too: each waits its turn and is taken from `maxCalls`, which holds for all runs on this
 * folder together. Everything is saved at once. A label is left for the next run when the reading stopped before the
 * main model answered.
 */
export async function readSlowly({ folder, cases, config, maxCalls, onRead = () => {} }: {
  folder: string; cases: TrialCase[]; config: ConfigService; maxCalls: number;
  onRead?: (id: string, reading: TrialReading, calls: number) => void;
}) {
  const saved = loadReadings(folder);
  const save = () => fs.writeFileSync(path.join(folder, READINGS_FILE), JSON.stringify(saved, null, 1));
  // The run before this one may have ended a moment ago.
  let lastCall = saved.calls > 0 ? Date.now() : -Infinity;
  let stopped: StopReason | null = null;

  const waitForTurn = async (patienceMs = Infinity) => {
    for (let wait = lastCall + CALL_GAP_MS - Date.now(); wait > 0; wait = lastCall + CALL_GAP_MS - Date.now()) {
      if (wait >= patienceMs) throw new Error("No time left to wait for the next call");
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  };
  const beforeCall = axios.interceptors.request.use(async (request) => {
    const startedAt = Date.now();
    if (!stopped) await waitForTurn(request.timeout || undefined);
    if (!stopped && saved.calls >= maxCalls) stopped = "allowance";
    if (stopped) throw new Error("The trial has stopped");
    // The wait is a part of the time for the label.
    if (request.timeout) request.timeout = Math.max(1, request.timeout - (Date.now() - startedAt));
    saved.calls++;
    save();
    lastCall = Date.now();
    return request;
  });
  const afterCall = axios.interceptors.response.use(
    (response) => {
      lastCall = Date.now();
      return response;
    },
    (error: unknown) => {
      if (axios.isAxiosError(error)) {
        lastCall = Date.now();
        if (error.response?.status === TOO_MANY_REQUESTS) stopped = "quota";
      }
      return Promise.reject(error);
    },
  );

  const gemini = new GeminiVisionClient(config);
  const send = gemini.generateWithImages.bind(gemini);
  let byBackup = false;
  gemini.generateWithImages = (prompt, images, options = {}) => {
    // Only the backup is asked for by name.
    if (options.model) byBackup = true;
    return send(prompt, images, options);
  };
  const reader = new LabelReaderService(gemini);

  let failures = 0;
  try {
    for (const expected of unread(cases, saved)) {
      if (saved.calls >= maxCalls) stopped = "allowance";
      if (stopped) break;
      // Here and not in the call, where it would take from the time for the label.
      await waitForTurn();
      byBackup = false;
      const read = await readCase(reader, folder, expected);
      // The reading was cut short by the stop.
      if (stopped) break;
      const reading = { ...read, byBackup };
      saved.readings[expected.id] = reading;
      save();
      onRead(expected.id, reading, saved.calls);
      failures = reading.failed || byBackup ? failures + 1 : 0;
      if (failures >= FAILURES_IN_A_ROW) stopped = "failures";
    }
  } finally {
    axios.interceptors.request.eject(beforeCall);
    axios.interceptors.response.eject(afterCall);
  }
  return {
    results: cases.flatMap((expected) => (saved.readings[expected.id] ? [{ expected, ...saved.readings[expected.id] }] : [])),
    calls: saved.calls,
    stopped: stopped as StopReason | null,
    missing: unread(cases, saved).map(({ id }) => id),
  };
}
