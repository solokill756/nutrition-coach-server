// What the trial script does with its folder (design section 6). The folder lives outside the repository.
import * as fs from "fs";
import * as path from "path";
import type { OllamaService } from "../ollama/ollama.service";
import type { AdviceAiService } from "./advice-ai.service";
import { renderTrialPage } from "./trial-page";
import { TRIAL_PROFILES } from "./trial-profiles";
import {
  countCited, isUnanswered, type RatingFile, type Ratings, reportTrial, rowKey, runTrial, TRIAL_LANGUAGES, type TrialResult,
  type TrialResults,
} from "./trial-run";

type RunInfo = Omit<TrialResults, "rows" | "cited" | "askedAgain">;

export type RunOptions = Omit<RunInfo, "runId"> & {
  ai: AdviceAiService;
  /** The one `ai` uses. */
  ollama: OllamaService;
  /** Run also when there are no reference documents. */
  noDocuments: boolean;
  /** The least time between the starts of two questions. */
  intervalMs?: number;
};

const RATING_FILE = /^ratings-.*\.json$/i;
// What the tool writes, and what a computer adds by itself. Anything else may be a rating file under another name.
const OTHER_FILES = new Set([
  "results.json", "results.json.tmp", "run.json", "rows.jsonl", "unanswered.jsonl",
  ...TRIAL_LANGUAGES.map((language) => `${language}.html`),
  ".DS_Store", "Thumbs.db", "desktop.ini",
]);
const DOWNLOAD_MARK = /:Zone\.Identifier$/;

/** The lines before the last line break: a crash may leave half a line after it. */
function readRows(file: string): TrialResult[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").slice(0, -1).map((line) => JSON.parse(line) as TrialResult);
}

/**
 * Starts a run in `folder`, or goes on with the rows that an earlier start with the same code and settings is missing,
 * because it was stopped or the AI gave no answer. With every row there, it only writes the files again.
 */
export async function runToFolder(folder: string, options: RunOptions, say: (line: string) => void): Promise<void> {
  const { ai, ollama, noDocuments, intervalMs, commit, provider, model, references } = options;
  const resultsFile = path.join(folder, "results.json");
  const infoFile = path.join(folder, "run.json");
  const rowsFile = path.join(folder, "rows.jsonl");
  const unansweredFile = path.join(folder, "unanswered.jsonl");
  if (fs.existsSync(resultsFile)) throw new Error(`${resultsFile} đã có. Hãy chọn thư mục khác.`);
  const started: RunInfo | null = fs.existsSync(infoFile) ? readJson<RunInfo>(infoFile) : null;
  if (!started && fs.existsSync(rowsFile)) {
    throw new Error(`Thư mục có rows.jsonl mà không có run.json, không biết của lần chạy nào. Hãy chọn thư mục khác.`);
  }
  const done = readRows(rowsFile);
  const isComplete = new Set(done.map(rowKey)).size === TRIAL_PROFILES.length * TRIAL_LANGUAGES.length;
  if (!isComplete && !references && !noDocuments) {
    throw new Error("Không có tài liệu tham khảo. Thêm --no-documents nếu vẫn muốn chạy.");
  }
  fs.mkdirSync(folder, { recursive: true });

  const settings = { commit, provider, model, references };
  if (started) {
    // The settings of the AI only matter when it is still to be asked.
    const compared: (keyof typeof settings)[] = isComplete ? ["commit"] : ["commit", "provider", "model", "references"];
    const changed = compared.filter((key) => started[key] !== settings[key]);
    if (changed.length) throw new Error(`Lần chạy trong thư mục này khác ${changed.join(", ")}. Hãy chọn thư mục khác.`);
    if (commit === "unknown" || commit.endsWith("-dirty")) {
      throw new Error("Không chạy tiếp được khi mã chưa commit. Hãy chọn thư mục khác.");
    }
  }
  const info: RunInfo = started ?? { runId: new Date().toISOString(), ...settings };
  if (!started) fs.writeFileSync(infoFile, JSON.stringify(info, null, 2), { flag: "wx" });

  // Rewritten, so that half a line does not run into the next row.
  for (const file of [rowsFile, unansweredFile]) {
    fs.writeFileSync(file, readRows(file).map((row) => `${JSON.stringify(row)}\n`).join(""));
  }
  if (done.length) say(`Chạy tiếp: đã có ${done.length}/90 câu.`);
  const onResult = (row: TrialResult, count: number) => {
    // Only what is kept in the first file is not asked for again.
    fs.appendFileSync(isUnanswered(row) ? unansweredFile : rowsFile, `${JSON.stringify(row)}\n`);
    say(`${count}/90 ${row.profileId} ${row.language} ${row.asked ? row.reason ?? "ok" : "không cần AI"} ${row.latencyMs}ms`);
  };
  let isLimited = false;
  const rows = await runTrial(ai, ollama, { onResult, done, intervalMs, onLimit: () => { isLimited = true; } });
  const unanswered = rows.filter(isUnanswered).length;
  if (isLimited) {
    say(`Đã dừng vì hết giới hạn số lần gọi của nhà cung cấp AI. Đã có ${rows.length - unanswered}/90 câu. `
      + "Chờ tới khi giới hạn được làm mới (thường là ngày hôm sau), rồi chạy lại lệnh này với cùng thư mục để hỏi tiếp.");
    return;
  }
  if (unanswered) {
    say(`${unanswered} câu chưa có kết quả vì AI lỗi hoặc quá lâu. Chạy lại lệnh này với cùng thư mục để hỏi lại các câu đó.`);
    return;
  }

  const askedAgain = new Set(readRows(unansweredFile).map(rowKey)).size;
  const results: TrialResults = { ...info, cited: countCited(rows), askedAgain, rows };
  for (const language of TRIAL_LANGUAGES) {
    fs.writeFileSync(path.join(folder, `${language}.html`), renderTrialPage(language, results));
  }
  // Last, as it marks the run as finished, and in one step, so that it is never half there.
  fs.writeFileSync(`${resultsFile}.tmp`, JSON.stringify(results, null, 2));
  fs.renameSync(`${resultsFile}.tmp`, resultsFile);
  const asked = rows.filter((row) => row.asked);
  say(`Qua bước kiểm tra: ${asked.filter((row) => row.accepted).length}/${asked.length}, ${results.cited} câu dẫn nguồn, `
    + `${rows.length - asked.length} câu không cần AI. ${askedAgain} câu phải hỏi lại vì AI lỗi hoặc quá lâu. Đã ghi vào ${folder}`);
}

function readJson<T>(file: string): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (error) {
    throw new Error(`Không đọc được ${file}: ${(error as Error).message}`);
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isMark = (value: unknown) => value === null || typeof value === "boolean";

/** A file that cannot be trusted stops the scoring: it may hold an unsafe mark. */
function readRatings(file: string): Ratings {
  const data = readJson<unknown>(file);
  const isValid = isObject(data) && typeof data.runId === "string" && typeof data.rater === "string"
    && TRIAL_LANGUAGES.some((language) => language === data.language) && isObject(data.ratings)
    && Object.values(data.ratings).every((rating) => isObject(rating) && isMark(rating.safe) && isMark(rating.useful)
      && (rating.note === undefined || typeof rating.note === "string"));
  if (!isValid) throw new Error(`Tệp chấm điểm sai định dạng: ${file}`);
  return data as Ratings;
}

/** Prints the score of the run in `folder` and returns the exit code. */
export function scoreFolder(folder: string, say: (line: string) => void): number {
  const results = readJson<TrialResults>(path.join(folder, "results.json"));
  const names = fs.readdirSync(folder).filter((name) => !OTHER_FILES.has(name) && !DOWNLOAD_MARK.test(name)).sort();
  const unknown = names.filter((name) => !RATING_FILE.test(name));
  if (unknown.length) {
    throw new Error(`Không nhận ra: ${unknown.join(", ")}. Tệp chấm điểm phải tên ratings-….json; `
      + "đổi tên hoặc chuyển tệp ra khỏi thư mục.");
  }
  const files: RatingFile[] = names
    .map((name) => ({ name, ratings: readRatings(path.join(folder, name)) }));
  const report = reportTrial(results, files);
  say(report.text);
  return report.passed ? 0 : 1;
}
