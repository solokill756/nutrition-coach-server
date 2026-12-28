import { config } from "dotenv";
import { resolve } from "node:path";
import { DataSource, type EntityManager, type EntityTarget } from "typeorm";

type Command = {
  name: string;
  entities?: EntityTarget<unknown>[];
  /** Runs before the transaction, and only when changes are to be written. */
  prepare?: (dataSource: DataSource) => Promise<void>;
  /** Runs in one transaction. Without `apply` it must not write. */
  work: (manager: EntityManager, apply: boolean, options: string[]) => Promise<string>;
};

/** The options of the command line. An unknown one is an error: a mistyped --undo must not do the opposite. */
export function readOptions(args: string[], known: string[]): string[] {
  const unknown = args.filter((arg) => !known.includes(arg));
  if (unknown.length > 0) throw new Error(`unknown option ${unknown.join(" ")} (known: ${known.join(" ")})`);
  return args;
}

/** Runs a database command by hand: a dry run unless --apply is given. It says first which database it is about. */
export async function runCommand({ name, entities = [], prepare, work }: Command, known: string[] = []): Promise<void> {
  try {
    const options = readOptions(process.argv.slice(2), ["--apply", ...known]);
    const apply = options.includes("--apply");
    // What is set in the shell wins over .env, so that naming another database there is never ignored.
    config({ path: resolve(__dirname, "../../..", ".env") });
    const host = process.env.POSTGRES_HOST || "localhost";
    const port = Number(process.env.POSTGRES_PORT || 5432);
    const database = process.env.POSTGRES_DB || "nutrition_rag";
    console.log(`${name}: database ${database} on ${host}:${port}, ${apply ? "writing" : "dry run, nothing is written"}`);

    const dataSource = await new DataSource({
      type: "postgres", host, port, database,
      username: process.env.POSTGRES_USER || "postgres",
      password: process.env.POSTGRES_PASSWORD || "postgres",
      ssl: process.env.POSTGRES_SSL?.toLowerCase() === "true" ? { rejectUnauthorized: false } : false,
      entities: entities as never[],
    }).initialize();
    try {
      if (apply) await prepare?.(dataSource);
      console.log(await dataSource.transaction((manager) => work(manager, apply, options)));
    } finally {
      await dataSource.destroy();
    }
    if (!apply) console.log("Add --apply to write this.");
  } catch (error) {
    console.error(`${name} failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
