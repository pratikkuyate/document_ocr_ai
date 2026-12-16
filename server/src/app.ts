import express, { type Express } from 'express';
import { cleanupExpired } from './cleanup';
import type { Config } from './config';
import type { Database } from './db/database';
import { errorHandler, notFoundHandler } from './errors';
import type { LlmProvider } from './llm/provider';
import { analysesRouter } from './routes/analyses';
import { documentsRouter } from './routes/documents';
import { healthRouter } from './routes/health';

/** Without a provider, documents can be uploaded but not analysed. */
export function createApp(db: Database, config: Config, provider?: LlmProvider): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    // Responses are private to one visitor, so nothing in between may store them.
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use('/api', healthRouter());
  app.use(
    '/api',
    cleanupExpired(db, config),
    documentsRouter(db, config, provider !== undefined),
    analysesRouter(db, config, provider),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
