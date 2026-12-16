import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db/open';
import { createProviders } from './llm/providers';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig(process.env);
const db = await openDatabase(config);

// Locally there is no HTTPS, so only accept connections from this computer.
const server = createApp(db, config, createProviders(config)).listen(config.port, '127.0.0.1', (error) => {
  if (error) {
    console.error(`Could not start the server on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  const database = config.databaseUrl ? 'Postgres server' : 'local PGlite';
  console.log(`Server listening on http://127.0.0.1:${config.port} (database: ${database})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      void db.close().finally(() => process.exit(0));
    });
  });
}
