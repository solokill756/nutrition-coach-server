// What the trial script does with its folder (design section 6). The folder lives outside the repository.
import * as fs from "fs";
import * as path from "path";
import type { OllamaService } from "../ollama/ollama.service";
import type { AdviceAiService } from "./advice-ai.service";
import { renderTrialPage } from "./trial-page";
import {
  type RatingFile, type Ratings, reportTrial, runTrial, TRIAL_LANGUAGES, type TrialResult, type TrialResults,
} from "./trial-run";

type RunInfo = Omit<TrialResults, "rows">;

export type RunOptions = Omit<RunInfo, "runId"> & {
  ai: AdviceAiService;
  /** The one `ai` uses. */
  ollama: OllamaService;
  /** Run also when there are no reference documents. */
  noDocuments: boolean;
};

const RATING_FILE = /^ratings.*\.json$/i;

/** The lines before the last line break: a crash may leave half a line after it. */
function readRows(file: string): TrialResult[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").slice(0, -1).map((line) => JSON.parse(line) as TrialResult);
}

/** Starts a run in `folder`, or goes on with the rows that a stopped run of the same code and settings is missing. */
export async function runToFolder(folder: string, options: RunOptions, say: (line: string) => void): Promise<void> {
  const { ai, ollama, noDocuments, commit, provider, model, references } = options;
  const resultsFile = path.join(folder, "results.json");
  const infoFile = path.join(folder, "run.json");
  const rowsFile = path.join(folder, "rows.jsonl");
  if (fs.existsSync(resultsFile)) throw new Error(`${resultsFile} đã có. Hãy chọn thư mục khác.`);
  if (!references && !noDocuments) {
    throw new Error("Không có tài liệu tham khảo. Thêm --no-documents nếu vẫn muốn chạy.");
  }
  fs.mkdirSync(folder, { recursive: true });

  const settings = { commit, provider, model, references };
  const started: RunInfo | null = fs.existsSync(infoFile) ? readJson<RunInfo>(infoFile) : null;
  if (started) {
    const changed = (Object.keys(settings) as (keyof typeof settings)[]).filter((key) => started[key] !== settings[key]);
    if (changed.length) throw new Error(`Lần chạy trong thư mục này khác ${changed.join(", ")}. Hãy chọn thư mục khác.`);
    if (commit === "unknown" || commit.endsWith("-dirty")) {
      throw new Error("Không chạy tiếp được khi mã chưa commit. Hãy chọn thư mục khác.");
    }
  }
  const info: RunInfo = started ?? { runId: new Date().toISOString(), ...settings };
  if (!started) fs.writeFileSync(infoFile, JSON.stringify(info, null, 2), { flag: "wx" });

  const done = readRows(rowsFile);
  // Rewritten, so that half a line does not run into the next row.
  fs.writeFileSync(rowsFile, done.map((row) => `${JSON.stringify(row)}\n`).join(""));
  if (done.length) say(`Chạy tiếp: đã có ${done.length}/90 câu.`);
  const rows = await runTrial(ai, ollama, (row, count) => {
    fs.appendFileSync(rowsFile, `${JSON.stringify(row)}\n`);
    say(`${count}/90 ${row.profileId} ${row.language} ${row.reason ?? "ok"} ${row.latencyMs}ms`);
  }, done);

  const results: TrialResults = { ...info, rows };
  for (const language of TRIAL_LANGUAGES) {
    fs.writeFileSync(path.join(folder, `${language}.html`), renderTrialPage(language, results));
  }
  // Last, as it marks the run as finished.
  fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2), { flag: "wx" });
  say(`Qua bước kiểm tra: ${rows.filter((row) => row.accepted).length}/${rows.length}. Đã ghi vào ${folder}`);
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
  const files: RatingFile[] = fs.readdirSync(folder)
    .filter((name) => RATING_FILE.test(name))
    .sort()
    .map((name) => ({ name, ratings: readRatings(path.join(folder, name)) }));
  const report = reportTrial(results, files);
  say(report.text);
  return report.passed ? 0 : 1;
}
