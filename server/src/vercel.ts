import { createApp } from './app';
import { loadConfig } from './config';
import { openPostgres } from './db/postgres';
import { createSchema } from './db/schema';
import { createGeminiProvider } from './llm/gemini';

/** The same app as index.ts, for Vercel: Vercel passes each request to it. */
const config = loadConfig(process.env);
if (!config.databaseUrl) throw new Error('DATABASE_URL is not set');

const db = openPostgres(config.databaseUrl);
await createSchema(db);

export default createApp(db, config, config.gemini && createGeminiProvider(config.gemini));
