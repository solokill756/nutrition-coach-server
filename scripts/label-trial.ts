/**
 * Measures how accurately the AI reads real Japanese food labels, and asks for the kind of the food too (not with --old-prompt).
 * It calls the real AI service set in .env.
 *
 *   npx ts-node scripts/label-trial.ts <folder> [--env <file>] [--old-prompt] [--slow [--max-calls <n>] [--dry-run]]
 *
 * <folder> holds the photos (.jpg .jpeg .png .webp) and expected.json, typed from what is printed:
 *
 *   [
 *     { "id": "onigiri", "photos": ["onigiri-1.jpg", "onigiri-2.jpg"], "damaged": false,
 *       "nutrients": { "calories": 180, "proteinG": 5, "fatG": 2, "carbsG": 35, "saltG": 1.1 },
 *       "allergens": ["soy", "fish"] },
 *     { "id": "cut-off", "photos": ["cut-off.jpg"], "damaged": true, "nutrients": {}, "allergens": [] }
 *   ]
 *
 * Leave out (or set to null) a number that is not printed. "damaged" marks a blurred or cut-off photo.
 * "kinds" may be added to score the guess of the kind: every accepted answer, null where the AI should not guess, as in
 * "kinds": [{ "role": "starch", "style": "rice", "hasVegetables": false }]. Such a folder is read only with --slow, which
 * tells the readings of the backup model apart. "mayContain" may name allergens that are printed only in a factory notice:
 * they are shown beside the result and not scored.
 *
 * The app asks for the kind only with LABEL_KIND_GUESS=on. That setting changes nothing here: the question is there to be
 * tried. --old-prompt leaves it out, and then "kinds" is not scored. It tells whether a wrong number or a missed allergen
 * comes from the question. Use it on a folder of its own with the labels that went wrong.
 *
 * --slow is for a free plan that is shared. It reads one label at a time with at least 10 seconds between two calls,
 * and stops at the first 429. Calls of the backup model count too. It keeps what it read, and the number of calls, in
 * <folder>/readings.json: the same command started again reads only the labels that are missing. --max-calls (45) is for
 * all runs on the folder together. With nothing missing it prints the result again without a call. To read everything
 * anew, for example after a change of the prompt, move readings.json away: the count of calls then starts at 0 again, so
 * give --max-calls what is left of the day's allowance. Only one run at a time may use a folder: it holds
 * <folder>/running.lock, which stays behind only after a crash and must then be deleted by hand.
 * --dry-run lists what would be sent. It calls nothing and reads no settings.
 */
import { ConfigService } from "@nestjs/config";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { parseArgs } from "util";
import { normalizeKind } from "../src/food-labels/food-kind";
import { LabelReaderService } from "../src/food-labels/label-reader.service";
import { ALLERGEN_KEYS } from "../src/food-labels/parse-reading";
import {
  loadReadings, MIME_TYPES, readCase, readSlowly, type StopReason, trialModels, type TrialReading, unread,
} from "../src/food-labels/trial-run";
import {
  checkCase, checkMayContain, MAX_SUGGESTED_BY_MISTAKE, MIN_RIGHT_KINDS, scoreKinds, scoreTrial, TrialCase,
} from "../src/food-labels/trial-score";
import type { FoodKind } from "../src/food-labels/types";
import { GeminiVisionClient } from "../src/ollama/gemini-vision.client";

const PARALLEL_CASES = 3;
const MAX_PHOTOS = 3; // as many as the app sends
const DEFAULT_MAX_CALLS = 45;
const USAGE = "Cách dùng: npx ts-node scripts/label-trial.ts <thư mục> [--env <tệp>] [--old-prompt] [--slow [--max-calls <số>] [--dry-run]]";
const REQUIRED_SETTINGS: Record<string, string[]> = {
  platform: ["AI_API_URL", "AI_SECRET_KEY"],
  gemini: ["GEMINI_API_KEY"],
};
const STOPPED: Record<StopReason, string> = {
  quota: "nhà cung cấp báo hết lượt (429). Để hôm khác chạy tiếp",
  allowance: "đã dùng hết số lượt được phép (--max-calls)",
  failures: "3 nhãn liền model chính không đọc được. Xem lỗi ở trên rồi chạy tiếp sau",
};
// A misspelt key would silently turn a printed number into "not printed".
const NUTRIENT_KEYS = ["calories", "proteinG", "fatG", "carbsG", "saltG", "sugarsG", "fiberG", "saturatedFatG"];

const kindText = (kind: FoodKind | null): string =>
  kind ? `${kind.role}/${kind.style}/${kind.hasVegetables ? "có rau" : "không rau"}` : "không đoán";

function checkShape(item: Partial<TrialCase> | null, position: number): TrialCase {
  const fail = (problem: string): never => {
    throw new Error(`expected.json, món thứ ${position} (${item?.id ?? "không có id"}): ${problem}`);
  };
  if (typeof item?.id !== "string" || !item.id) fail(`thiếu "id"`);
  const { photos, damaged, nutrients, allergens, mayContain = [], kinds } = item as TrialCase;
  if (!Array.isArray(photos) || photos.length === 0 || photos.some((p) => typeof p !== "string")) {
    fail(`"photos" phải là danh sách tên ảnh`);
  }
  if (photos.length > MAX_PHOTOS) fail(`tối đa ${MAX_PHOTOS} ảnh mỗi món`);
  if (typeof damaged !== "boolean") fail(`"damaged" phải là true hoặc false`);
  if (typeof nutrients !== "object" || nutrients === null || Array.isArray(nutrients)) {
    fail(`"nutrients" phải có dạng { "calories": 180, ... }`);
  }
  for (const [key, value] of Object.entries(nutrients)) {
    if (!NUTRIENT_KEYS.includes(key)) fail(`không có chất "${key}" (dùng: ${NUTRIENT_KEYS.join(", ")})`);
    if (value !== null && typeof value !== "number") fail(`"${key}" phải là số hoặc null`);
  }
  if (!Array.isArray(allergens)) fail(`"allergens" phải là danh sách`);
  if (!Array.isArray(mayContain)) fail(`"mayContain" phải là danh sách`);
  for (const key of [...allergens, ...mayContain]) {
    if (!Object.prototype.hasOwnProperty.call(ALLERGEN_KEYS, key)) {
      fail(`không có dị ứng "${key}" (dùng: ${Object.keys(ALLERGEN_KEYS).join(", ")})`);
    }
  }
  if (kinds !== undefined && (!Array.isArray(kinds) || kinds.length === 0)) fail(`"kinds" phải là danh sách có ít nhất một đáp án`);
  // Written in any other way, a right guess would count as wrong.
  for (const kind of kinds ?? []) {
    const known = normalizeKind(kind);
    if (kind !== null && (!known || kindText(known) !== kindText(kind) || known.hasVegetables !== kind.hasVegetables)) {
      fail(`loại món không hợp lệ: ${JSON.stringify(kind)}`);
    }
  }
  return item as TrialCase;
}

/** Checks everything that can be checked before the AI is called. */
function loadCases(folder: string): TrialCase[] {
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Không tìm thấy thư mục: ${folder}`);
  }
  const file = path.join(folder, "expected.json");
  if (!fs.existsSync(file)) throw new Error(`Thiếu tệp: ${file}`);
  let parsed: unknown;
  try {
    // Windows editors may start the file with a byte order mark.
    parsed = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`${file} không phải JSON hợp lệ: ${(error as Error).message}`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${file} phải là một danh sách [ ... ]`);
  const ids = new Set<string>();
  return parsed.map((item, index) => {
    const trial = checkShape(item, index + 1);
    if (ids.has(trial.id)) throw new Error(`expected.json: trùng "id" ${trial.id}`);
    ids.add(trial.id);
    for (const photo of trial.photos) {
      if (!MIME_TYPES[path.extname(photo).toLowerCase()]) {
        throw new Error(`${trial.id}: chỉ nhận ảnh .jpg, .jpeg, .png, .webp: ${photo}`);
      }
      if (!fs.statSync(path.join(folder, photo), { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`${trial.id}: không tìm thấy ảnh ${photo}`);
      }
    }
    return trial;
  });
}

type Result = TrialReading & { expected: TrialCase };

function report({ expected, got, error, byBackup }: Result) {
  const check = checkCase(expected, got);
  const lines = [
    ...(error ? [`không đọc được: ${error}`] : []),
    ...check.wrong.map((n) => `sai ${n.key}: nhãn ${n.expected ?? "không in"}, AI ${n.got}`),
    ...check.blank.map((n) => `bỏ trống ${n.key}: nhãn ${n.expected}`),
    ...(check.missedAllergens.length ? [`sót dị ứng: ${check.missedAllergens.join(", ")}`] : []),
    ...(!expected.damaged && !got?.ingredientsComplete ? ["nhãn rõ nhưng không được coi là đọc đủ thành phần"] : []),
    ...(check.falseComplete ? ["ảnh hỏng nhưng AI báo đã đọc đủ thành phần"] : []),
  ];
  console.log(`\n${expected.id}${expected.damaged ? " (ảnh hỏng)" : ""}:${lines.length ? "" : " ổn"}`);
  for (const line of lines) console.log(`  - ${line}`);
  const notices = checkMayContain(expected, got);
  if (notices.length) {
    console.log(`  ghi chú, không tính điểm: nhãn in "có thể lẫn" ${notices.map(({ key, seen }) => `${key} (AI ${seen ? "có" : "không"} thấy)`).join(", ")}`);
  }
  if (expected.kinds) {
    const guess = got ? kindText(got.kind) : "không đọc được";
    console.log(`  ${expected.id}: chờ ${expected.kinds.map(kindText).join(" hoặc ")}, AI ${guess}${byBackup ? " (model dự phòng, không tính)" : ""}`);
  }
}

/** What --slow would send, without a call. */
function printPlan(folder: string, cases: TrialCase[], maxCalls: number, oldPrompt: boolean) {
  const saved = loadReadings(folder, oldPrompt);
  const waiting = unread(cases, saved);
  const left = Math.max(0, maxCalls - saved.calls);
  for (const { id, photos, kinds } of cases) {
    const sizes = photos.map((photo) => `${photo} (${Math.round(fs.statSync(path.join(folder, photo)).size / 1024)} KB)`);
    const isWaiting = waiting.some((trial) => trial.id === id);
    console.log(`${id}: ${isWaiting ? "sẽ gửi" : "đã đọc, không gửi"} ${sizes.join(", ")}; chờ ${kinds?.map(kindText).join(" hoặc ") ?? "không chấm loại món"}`);
  }
  console.log([
    `\n${waiting.length}/${cases.length} nhãn cần đọc. Đã gọi ${saved.calls} lượt, còn được gọi ${left}.`,
    `Chạy thật sẽ gọi ${Math.min(waiting.length, left)} lượt nếu mọi nhãn đọc được ngay, nhiều nhất ${waiting.length ? left : 0} lượt.`,
    "Chưa gọi AI lượt nào.",
  ].join("\n"));
}

function readOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      env: { type: "string" }, slow: { type: "boolean" }, "max-calls": { type: "string" }, "dry-run": { type: "boolean" },
      "old-prompt": { type: "boolean" },
    },
  });
  const {
    env, slow = false, "max-calls": max = String(DEFAULT_MAX_CALLS), "dry-run": dryRun = false, "old-prompt": oldPrompt = false,
  } = values;
  if (positionals.length !== 1) throw new Error(USAGE);
  if (!slow && (dryRun || values["max-calls"] !== undefined)) throw new Error(`--max-calls và --dry-run chỉ dùng cùng --slow.\n${USAGE}`);
  if (!/^[1-9]\d*$/.test(max)) throw new Error("--max-calls phải là số nguyên dương.");
  if (env !== undefined && !fs.existsSync(env)) throw new Error(`Không tìm thấy tệp cấu hình: ${env}`);
  const envFile = env ?? path.join(__dirname, "..", ".env");
  return { folder: positionals[0], envFile, slow, maxCalls: Number(max), dryRun, oldPrompt };
}

/** A missing setting would fail every label, one after the other. */
function checkSettings() {
  const provider = (process.env.LLM_PROVIDER || "platform").toLowerCase().trim();
  const absent = (REQUIRED_SETTINGS[provider] ?? []).filter((name) => !process.env[name]?.trim());
  if (absent.length) throw new Error(`Thiếu cấu hình: ${absent.join(", ")}`);
  const { main, backup } = trialModels(new ConfigService());
  console.log(`LLM_PROVIDER: ${provider}, model chính: ${main}, model dự phòng: ${backup}`);
}

async function main() {
  const { folder, envFile, slow, maxCalls, dryRun, oldPrompt } = readOptions();
  console.log(oldPrompt ? "Prompt cũ: không hỏi loại món, không chấm loại món." : "Prompt mới: có hỏi loại món, dù LABEL_KIND_GUESS là gì.");
  let cases = loadCases(folder);
  if (!slow && cases.some(({ kinds }) => kinds)) {
    throw new Error("Thư mục này chấm cả loại món (\"kinds\") nên phải chạy với --slow: chỉ cách đó mới tách được nhãn do model dự phòng đọc.");
  }
  if (oldPrompt) cases = cases.map(({ kinds: _kinds, ...trial }) => trial);
  if (dryRun) {
    printPlan(folder, cases, maxCalls, oldPrompt);
    return;
  }

  dotenv.config({ path: envFile, override: true });
  checkSettings();

  const results: Result[] = [];
  const progress: string[] = [];
  let isFinished = true;
  if (slow) {
    const run = await readSlowly({
      folder, cases, config: new ConfigService(), maxCalls, oldPrompt,
      onRead: (id, { error }, calls) => console.log(`${id}: ${error ?? "đã đọc"} (${calls}/${maxCalls} lượt)`),
    });
    run.results.forEach(report);
    results.push(...run.results);
    progress.push(`\nĐã gọi AI ${run.calls}/${maxCalls} lượt.`);
    if (run.stopped) progress.push(`ĐÃ DỪNG: ${STOPPED[run.stopped]}.`);
    isFinished = run.missing.length === 0;
    if (!isFinished) {
      progress.push(`CHƯA XONG, còn ${run.missing.length} nhãn: ${run.missing.join(", ")}. Chạy lại đúng lệnh này để đọc tiếp; các dòng dưới chỉ là tạm tính.`);
    }
  } else {
    const config = new ConfigService();
    const reader = new LabelReaderService(new GeminiVisionClient(config), config);
    for (let start = 0; start < cases.length; start += PARALLEL_CASES) {
      const batch = await Promise.all(cases.slice(start, start + PARALLEL_CASES).map(
        async (expected) => ({ expected, ...await readCase(reader, folder, expected, oldPrompt), byBackup: false })));
      batch.forEach(report);
      results.push(...batch);
    }
  }

  const score = scoreTrial(results);
  const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`;
  const damagedCount = cases.filter((c) => c.damaged).length;
  const kinds = scoreKinds(results);
  console.log([
    ...progress,
    `\nTỔNG KẾT (${cases.length - damagedCount} món rõ, ${damagedCount} món ảnh hỏng)`,
    `Số AI điền đúng: ${percent(score.accuracy)} (cần từ 95%)`,
    `Số bị bỏ trống: ${percent(score.blankRate)} (tối đa 10%)`,
    `Dị ứng bị sót: ${score.missedAllergens.join(", ") || "không"}`,
    `Ảnh hỏng bị coi là đọc đủ: ${score.falseComplete.join(", ") || "không"}`,
    ...(score.notRead.length ? [`Chưa đọc được do lỗi: ${score.notRead.join(", ")}. Hãy chạy lại.`] : []),
    ...(damagedCount === 0 ? ["Chưa có món ảnh hỏng nào nên chưa thể đạt."] : []),
    ...(cases.some((c) => c.kinds) ? [
      `Đoán đúng loại món: ${kinds.right}/${cases.filter((c) => c.kinds).length} (cần từ ${MIN_RIGHT_KINDS}); sai: ${kinds.wrong.join(", ") || "không"}`,
      `Không nên đoán mà vẫn đoán: ${kinds.suggestedByMistake.join(", ") || "không"} (tối đa ${MAX_SUGGESTED_BY_MISTAKE})`,
      `Model dự phòng đọc nên không tính: ${kinds.notCounted.join(", ") || "không"}`,
      `LOẠI MÓN: ${!isFinished ? "CHƯA XONG" : kinds.passed ? "ĐẠT" : "KHÔNG ĐẠT"}`,
    ] : []),
    `KẾT QUẢ: ${score.passed ? "ĐẠT" : "KHÔNG ĐẠT"}`,
  ].join("\n"));
  process.exitCode = score.passed ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "lỗi không rõ");
  process.exitCode = 1;
});
