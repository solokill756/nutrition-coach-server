import type { DataSource } from "typeorm";

/** Runs idempotent CREATE statements in one transaction. Errors are not caught, and then nothing is created. */
export async function createSchema(dataSource: DataSource, statements: readonly string[]): Promise<void> {
  await dataSource.transaction(async (manager) => {
    // Two servers creating the same table at once can fail in spite of IF NOT EXISTS, so take turns.
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext('SchemaChange'))`);
    for (const statement of statements) {
      await manager.query(statement);
    }
  });
}
