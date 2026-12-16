import { mkdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { Database, Row } from './database';

/** Postgres running inside this process. Without a directory it is kept in memory. */
export async function openPglite(directory?: string): Promise<Database> {
  if (directory) await mkdir(directory, { recursive: true });
  const client = await PGlite.create(directory);
  return {
    query: async (sql, params) => (await client.query<Row>(sql, params)).rows,
    transaction: (work) =>
      client.transaction((tx) =>
        work({ query: async (sql, params) => (await tx.query<Row>(sql, params)).rows }),
      ),
    close: () => client.close(),
  };
}
