import path from 'node:path';
import type { Config } from '../config';
import type { Database } from './database';
import { createSchema } from './schema';

export async function openDatabase(config: Config): Promise<Database> {
  const db = await connect(config);
  await createSchema(db);
  return db;
}

// Loaded on demand so that PGlite is never started when a real server is used.
async function connect(config: Config): Promise<Database> {
  if (config.databaseUrl) {
    const { openPostgres } = await import('./postgres');
    return openPostgres(config.databaseUrl);
  }
  const { openPglite } = await import('./pglite');
  return openPglite(path.join(config.dataDir, 'pglite'));
}
