import express, { type Express } from 'express';
import { cleanupExpired } from './cleanup';
import type { Config } from './config';
import type { Database } from './db/database';
import { errorHandler, notFoundHandler } from './errors';
import { documentsRouter } from './routes/documents';
import { healthRouter } from './routes/health';

export function createApp(db: Database, config: Config): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    // Responses are private to one visitor, so nothing in between may store them.
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use('/api', healthRouter());
  app.use('/api', cleanupExpired(db, config), documentsRouter(db, config));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
