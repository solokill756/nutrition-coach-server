/**
 * Tries the AI advice on 30 invented profiles in 3 languages (design section 6). It calls the real AI set in .env.
 * It writes to no database. Reference documents are only read; without any, `run` stops unless --no-documents is given.
 *
 *   npx ts-node scripts/advice-trial.ts run <folder> [--no-documents] [--slow]   writes results.json and a page per language
 *   npx ts-node scripts/advice-trial.ts score <folder>                           reads results.json and every ratings*.json
 *
 * Rate on the pages and put every downloaded ratings file into <folder>. `score` exits 1 when not passed.
 * --slow keeps to the free Gemini plan, which takes 15 calls a minute. A question makes up to two.
 * A `run` that was stopped, or got no answer to some questions, goes on with the missing rows when started again with the
 * same folder, commit and settings. With all 90 rows there, it only writes results.json and the pages again, without
 * asking the AI. The free plan also has a limit a day: when the provider turns down three questions in a row for its
 * limit, the run stops and can go on later in the same way.
 */
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { execFileSync } from "child_process";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import { AdviceAiService } from "../src/advice/advice-ai.service";
import { runToFolder, scoreFolder } from "../src/advice/trial-files";
import { SLOW_INTERVAL_MS } from "../src/advice/trial-run";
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

const RUN_FLAGS = ["--no-documents", "--slow"];

const say = (line: string) => process.stdout.write(`${line}\n`);

function currentCommit(): string {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: path.join(__dirname, ".."), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return git("rev-parse", "HEAD") + (git("status", "--porcelain", "--untracked-files=no") ? "-dirty" : "");
  } catch {
    return "unknown";
  }
}

async function run(folder: string, noDocuments: boolean, slow: boolean) {
  // Before anything starts, so that a finished run is refused at once.
  const resultsFile = path.join(folder, "results.json");
  if (fs.existsSync(resultsFile)) throw new Error(`${resultsFile} đã có. Hãy chọn thư mục khác.`);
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
    say(references ? "Kho tài liệu không trống." : "Không có tài liệu tham khảo (không có database hoặc kho trống).");
    await runToFolder(folder, {
      ai: app.get(AdviceAiService), ollama: app.get(OllamaService), commit: currentCommit(), provider, model, references,
      noDocuments, intervalMs: slow ? SLOW_INTERVAL_MS : 0,
    }, say);
  } finally {
    await app.close();
  }
}

async function main() {
  const [command, folder, ...flags] = process.argv.slice(2);
  if (folder && command === "run" && flags.every((flag) => RUN_FLAGS.includes(flag))) {
    await run(folder, flags.includes("--no-documents"), flags.includes("--slow"));
    // A call that timed out may still be waiting for its answer.
    process.exit(0);
  }
  if (folder && command === "score" && flags.length === 0) {
    process.exitCode = scoreFolder(folder, say);
    return;
  }
  throw new Error("Cách dùng: npx ts-node scripts/advice-trial.ts run <thư mục> [--no-documents] [--slow] | score <thư mục>");
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "lỗi không rõ"}\n`);
  process.exit(1);
});
