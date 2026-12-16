import type { RequestHandler } from 'express';
import type { Config } from './config';
import type { Database } from './db/database';
import { deleteExpired } from './db/documents';

const INTERVAL_MS = 10 * 60 * 1000;

/**
 * Deletes expired data while handling requests, at most once per interval.
 * A timer would not work on Vercel, where the server only runs during requests.
 */
export function cleanupExpired(db: Database, config: Config): RequestHandler {
  let nextRun = 0;
  return async (_req, _res, next) => {
    if (Date.now() >= nextRun) {
      nextRun = Date.now() + INTERVAL_MS;
      try {
        await deleteExpired(db, config.retentionHours);
      } catch (error) {
        // The request can still succeed. Expired documents stay hidden meanwhile.
        console.error('Cleanup failed:', error instanceof Error ? error.name : typeof error);
      }
    }
    next();
  };
}
