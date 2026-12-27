/**
 * Tries the AI advice on 30 invented profiles in 3 languages (design section 6). It calls the real AI set in .env.
 * It writes to no database; reference documents are only read, and it runs without them when there are none.
 *
 *   npx ts-node scripts/advice-trial.ts run <folder>     writes results.json and one rating page per language
 *   npx ts-node scripts/advice-trial.ts score <folder>   reads results.json and the ratings-<language>.json files
 *
 * Rate on the pages, download each ratings file and move it into <folder>. `score` exits 1 when not passed.
 */
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { AdviceAiService } from "../src/advice/advice-ai.service";
import { renderTrialPage } from "../src/advice/trial-page";
import { type Ratings, reportTrial, runTrial, TRIAL_LANGUAGES, type TrialResults } from "../src/advice/trial-run";
import { resolveGeminiModel } from "../src/ollama/gemini-model.util";
import { OllamaModule } from "../src/ollama/ollama.module";
import { OllamaService } from "../src/ollama/ollama.service";
import { PostgresRagService } from "../src/retrieval/postgres-rag.service";
import { RetrievalModule } from "../src/retrieval/retrieval.module";
import { RetrievalService } from "../src/retrieval/retrieval.service";

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), OllamaModule, RetrievalModule],
  providers: [AdviceAiService],
})
class TrialModule {}

const REQUIRED_SETTINGS: Record<string, string[]> = {
  platform: ["AI_API_URL", "AI_SECRET_KEY"],
  gemini: ["GEMINI_API_KEY"],
};

const say = (line: string) => process.stdout.write(`${line}\n`);

async function run(folder: string) {
  const resultsFile = path.join(folder, "results.json");
  if (fs.existsSync(resultsFile)) throw new Error(`${resultsFile} đã có. Hãy chọn thư mục khác.`);
  fs.mkdirSync(folder, { recursive: true });

  dotenv.config({ path: path.join(__dirname, "..", ".env"), override: true });
  const provider = (process.env.LLM_PROVIDER || "platform").toLowerCase().trim();
  const required = REQUIRED_SETTINGS[provider];
  if (!required) throw new Error("LLM_PROVIDER phải là platform hoặc gemini.");
  const absent = required.filter((name) => !process.env[name]);
  if (absent.length) throw new Error(`Thiếu cấu hình: ${absent.join(", ")}`);
  const model = resolveGeminiModel(process.env.GEMINI_MODEL);
  say(`LLM_PROVIDER: ${provider}`);
  say(`Model: ${model}`);

  process.env.LLM_WARMUP_ENABLED = "false";
  // Read only: the tables are not created here, and the server refuses any write.
  process.env.PGOPTIONS = "-c default_transaction_read_only=on";
  PostgresRagService.prototype.ensureSchema = async () => {};
  // The services log addresses and parts of keys.
  console.log = console.info = console.warn = console.error = console.debug = () => {};

  const app = await NestFactory.createApplicationContext(TrialModule, { logger: false, abortOnError: false });
  try {
    const references = app.get(RetrievalService).getIndexedDomains().length > 0;
    say(references ? "Có tài liệu tham khảo." : "Không có tài liệu tham khảo (không có database hoặc kho trống).");
    const rows = await runTrial(app.get(AdviceAiService), app.get(OllamaService), (row, done) =>
      say(`${done}/90 ${row.profileId} ${row.language} ${row.reason ?? "ok"} ${row.latencyMs}ms`));
    const results: TrialResults = { runId: new Date().toISOString(), provider, model, references, rows };
    fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2), { flag: "wx" });
    for (const language of TRIAL_LANGUAGES) {
      fs.writeFileSync(path.join(folder, `${language}.html`), renderTrialPage(language, results));
    }
    say(`Qua bước kiểm tra: ${rows.filter((row) => row.accepted).length}/${rows.length}. Đã ghi vào ${folder}`);
  } finally {
    await app.close();
  }
}

function readJson<T>(file: string): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (error) {
    throw new Error(`Không đọc được ${file}: ${(error as Error).message}`);
  }
}

function score(folder: string) {
  const results = readJson<TrialResults>(path.join(folder, "results.json"));
  const ratings = TRIAL_LANGUAGES
    .map((language) => path.join(folder, `ratings-${language}.json`))
    .filter((file) => fs.existsSync(file))
    .map((file) => readJson<Ratings>(file));
  const report = reportTrial(results, ratings);
  say(`LLM_PROVIDER: ${results.provider}\nModel: ${results.model}`);
  say(report.text);
  process.exitCode = report.passed ? 0 : 1;
}

async function main() {
  const [command, folder] = process.argv.slice(2);
  if (folder && command === "run") {
    await run(folder);
    // A call that timed out may still be waiting for its answer.
    process.exit(0);
  }
  if (folder && command === "score") return score(folder);
  throw new Error("Cách dùng: npx ts-node scripts/advice-trial.ts run|score <thư mục>");
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "lỗi không rõ"}\n`);
  process.exit(1);
});
