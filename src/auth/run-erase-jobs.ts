/** The person waits for the answer, and Firebase retries for minutes when it cannot be reached. */
const TIME_LIMIT_MS = 10_000;

export type EraseJob = { name: string; erase: () => Promise<unknown> };

/** Runs all jobs together. Returns the names of those that failed or were not done in time; it never throws. */
export async function runEraseJobs(jobs: EraseJob[]): Promise<string[]> {
  const left = new Set(jobs.map(({ name }) => name));
  const all = Promise.all(jobs.map(({ name, erase }) => erase().then(() => left.delete(name), () => undefined)));
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, TIME_LIMIT_MS); });
  await Promise.race([all, limit]);
  clearTimeout(timer);
  return [...left];
}
