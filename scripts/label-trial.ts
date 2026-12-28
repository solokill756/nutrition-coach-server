/**
 * Measures how accurately the AI reads real Japanese food labels. It calls the real AI service set in .env.
 *
 *   npx ts-node scripts/label-trial.ts <folder>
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
 */
import { UnprocessableEntityException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { LabelReaderService } from "../src/food-labels/label-reader.service";
import { ALLERGEN_KEYS } from "../src/food-labels/parse-reading";
import { checkCase, scoreTrial, TrialCase } from "../src/food-labels/trial-score";
import type { LabelReading } from "../src/food-labels/types";
import { GeminiVisionClient } from "../src/ollama/gemini-vision.client";

const PARALLEL_CASES = 3;
const MAX_PHOTOS = 3; // as many as the app sends
const MIME_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
};
// A misspelt key would silently turn a printed number into "not printed".
const NUTRIENT_KEYS = ["calories", "proteinG", "fatG", "carbsG", "saltG", "sugarsG", "fiberG", "saturatedFatG"];

function checkShape(item: Partial<TrialCase> | null, position: number): TrialCase {
  const fail = (problem: string): never => {
    throw new Error(`expected.json, món thứ ${position} (${item?.id ?? "không có id"}): ${problem}`);
  };
  if (typeof item?.id !== "string" || !item.id) fail(`thiếu "id"`);
  const { photos, damaged, nutrients, allergens } = item as TrialCase;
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
  for (const key of allergens) {
    if (!Object.prototype.hasOwnProperty.call(ALLERGEN_KEYS, key)) {
      fail(`không có dị ứng "${key}" (dùng: ${Object.keys(ALLERGEN_KEYS).join(", ")})`);
    }
  }
  return item as TrialCase;
}

/** Checks everything that can be checked before the AI is called. */
function loadCases(folder: string | undefined): TrialCase[] {
  if (!folder) throw new Error("Cách dùng: npx ts-node scripts/label-trial.ts <thư mục>");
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

async function readCase(reader: LabelReaderService, folder: string, expected: TrialCase) {
  try {
    const images = expected.photos.map((photo) => ({
      base64: fs.readFileSync(path.join(folder, photo)).toString("base64"),
      mimeType: MIME_TYPES[path.extname(photo).toLowerCase()],
    }));
    return { expected, got: await reader.read(images), error: null, failed: false };
  } catch (error: unknown) {
    // Print the message only: the error object can hold the photo data.
    // "Unreadable" is an answer from the AI; anything else means the photos were never judged.
    const failed = !(error instanceof UnprocessableEntityException);
    return { expected, got: null, error: error instanceof Error ? error.message : "lỗi không rõ", failed };
  }
}

function report({ expected, got, error }: { expected: TrialCase; got: LabelReading | null; error: string | null }) {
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
}

async function main() {
  const folder = process.argv[2];
  const cases = loadCases(folder);

  dotenv.config({ path: path.join(__dirname, "..", ".env"), override: true });
  const reader = new LabelReaderService(new GeminiVisionClient(new ConfigService()));
  console.log(`LLM_PROVIDER: ${process.env.LLM_PROVIDER || "platform"}`);

  const results: Awaited<ReturnType<typeof readCase>>[] = [];
  for (let start = 0; start < cases.length; start += PARALLEL_CASES) {
    const batch = await Promise.all(
      cases.slice(start, start + PARALLEL_CASES).map((expected) => readCase(reader, folder, expected)));
    batch.forEach(report);
    results.push(...batch);
  }

  const score = scoreTrial(results);
  const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`;
  const damagedCount = cases.filter((c) => c.damaged).length;
  console.log([
    `\nTỔNG KẾT (${cases.length - damagedCount} món rõ, ${damagedCount} món ảnh hỏng)`,
    `Số AI điền đúng: ${percent(score.accuracy)} (cần từ 95%)`,
    `Số bị bỏ trống: ${percent(score.blankRate)} (tối đa 10%)`,
    `Dị ứng bị sót: ${score.missedAllergens.join(", ") || "không"}`,
    `Ảnh hỏng bị coi là đọc đủ: ${score.falseComplete.join(", ") || "không"}`,
    ...(score.notRead.length ? [`Chưa đọc được do lỗi: ${score.notRead.join(", ")}. Hãy chạy lại.`] : []),
    ...(damagedCount === 0 ? ["Chưa có món ảnh hỏng nào nên chưa thể đạt."] : []),
    `KẾT QUẢ: ${score.passed ? "ĐẠT" : "KHÔNG ĐẠT"}`,
  ].join("\n"));
  process.exitCode = score.passed ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "lỗi không rõ");
  process.exitCode = 1;
});
