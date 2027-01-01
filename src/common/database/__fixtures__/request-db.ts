import type { EntityManager } from "typeorm";

type Claim = { kind: string; content: string | null; answer: unknown; createdAt: number };

/**
 * An in-memory "LogFoodCopy" with the two Postgres behaviours that `addOnce` relies on: a second claim of the same
 * id waits for the first transaction, and a failed transaction leaves nothing behind. Advisory locks wait as well.
 * `manager` is the one outside of transactions. `inTransaction` names the repository to use inside of one, and
 * `onCommit` gets what `save` stored there. `answer` is asked first about each statement and leaves it to this
 * database with undefined; `hold` waits for a lock of that name and keeps it until the transaction ends.
 */
export function requestDb({ inTransaction = (repo) => repo, onCommit = () => {}, answer, extra = {} }: {
  inTransaction?: (repo: any) => unknown;
  onCommit?: (saved: any[]) => void;
  answer?: (sql: string, parameters: unknown[], hold: (key: string) => Promise<void>) => Promise<unknown[] | undefined>;
  extra?: Record<string, unknown>;
} = {}) {
  const claims = new Map<string, Claim>();
  const pending = new Map<string, Promise<void>>();
  const account = { active: true };
  const statements: string[] = [];
  let nextId = 100;

  const transaction = async (work: (manager: any) => Promise<unknown>) => {
    const saved: any[] = [];
    let claimed: string | null = null;
    const releases: (() => void)[] = [];
    const hold = async (key: string) => {
      while (pending.has(key)) await pending.get(key);
      pending.set(key, new Promise<void>((resolve) => releases.push(() => { pending.delete(key); resolve(); })));
    };
    const store = (row: any) => {
      row.id ??= String(nextId++);
      saved.push(row);
    };
    try {
      const result = await work({
        withRepository: inTransaction,
        create: (_entity: unknown, value: object) => ({ ...value }),
        save: async (value: any) => {
          await new Promise((resolve) => setImmediate(resolve));
          [value].flat().forEach(store);
          return value;
        },
        query: async (sql: string, parameters: any[]) => {
          statements.push(sql);
          const answered = await answer?.(sql, parameters, hold);
          if (answered) return answered;
          const [userId, requestId, ...values] = parameters;
          if (sql.includes('"AppUser"')) return account.active ? [{ Id: String(userId) }] : [];
          if (sql.includes('FROM "MealFood"')) return [{ foods: 1, sugarsG: 1, saturatedFatG: 1 }];
          if (sql.includes("pg_advisory_xact_lock")) {
            await hold(`lock ${userId}`);
            return [];
          }
          if (sql.startsWith("DELETE")) {
            for (const [key, claim] of claims) {
              if (key.startsWith(`${userId}:`) && claim.createdAt < Date.now() - 2 * 86_400_000) claims.delete(key);
            }
            return [[], 0];
          }
          const key = `${userId}:${String(requestId).toLowerCase()}`;
          if (sql.startsWith("INSERT")) {
            while (pending.has(key)) await pending.get(key);
            if (claims.has(key)) return [];
            await hold(key);
            claimed = key;
            const [kind, content] = values;
            claims.set(key, { kind, content, answer: [], createdAt: Date.now() });
            return [{ RequestId: requestId }];
          }
          const claim = claims.get(key);
          if (!claim) return [];
          if (sql.startsWith("UPDATE")) {
            claim.answer = JSON.parse(values[0]);
            return [[], 1];
          }
          return [{ Kind: claim.kind, Content: claim.content, Ids: claim.answer }];
        },
        ...extra,
      });
      onCommit(saved);
      return result;
    } catch (e) {
      if (claimed) claims.delete(claimed);
      throw e;
    } finally {
      releases.forEach((release) => release());
    }
  };

  return { manager: { transaction } as unknown as EntityManager, claims, account, statements };
}

/** A repository for each side of a transaction: only the one inside works, so a test sees a read or write outside. */
export function onlyInTransaction<T extends object>(inside: T) {
  const outside = new Proxy({} as T, {
    get: (_target, name) => {
      if (name === "manager") return (inside as { manager?: unknown }).manager;
      return () => { throw new Error(`${String(name)} was called outside of the transaction`); };
    },
  });
  return { inside, outside };
}
