import { createHash } from 'node:crypto';
import type { Request } from 'express';
import type { Config } from './config';
import type { Database } from './db/database';
import { countUse, storedBytes } from './db/usage';
import { HttpError } from './errors';

/** Throws when this address has uploaded too often today, or the database is full. */
export async function limitUploads(
  db: Database,
  config: Config,
  req: Request,
  files: { size: number }[],
): Promise<void> {
  const used = await countUse(db, addressOf(req, config), 'upload', files.length);
  if (used > config.maxUploadsPerDay) {
    throw new HttpError(
      429,
      'too_many_uploads',
      `You can upload up to ${config.maxUploadsPerDay} files a day. Please come back tomorrow.`,
    );
  }
  const size = files.reduce((sum, file) => sum + file.size, 0);
  if ((await storedBytes(db)) + size > config.maxStoredBytes) {
    throw new HttpError(
      507,
      'storage_full',
      `The storage for uploads is full. Files are deleted after ${config.retentionHours} hours, so please try again later.`,
    );
  }
}

/** Throws when this address has started too many analyses today. */
export async function limitAnalyses(db: Database, config: Config, req: Request): Promise<void> {
  const used = await countUse(db, addressOf(req, config), 'analysis', 1);
  if (used > config.maxAnalysesPerDay) {
    throw new HttpError(
      429,
      'too_many_analyses',
      `You can run up to ${config.maxAnalysesPerDay} analyses a day. Please come back tomorrow.`,
    );
  }
}

/**
 * The visitor's internet address as a hash. The cookie is not enough here,
 * because deleting it would start the count again.
 */
function addressOf(req: Request, config: Config): string {
  // Vercel sets this header itself. Anywhere else a visitor could invent it.
  const header = config.onVercel ? req.headers['x-real-ip'] : undefined;
  const address = typeof header === 'string' ? header : (req.socket.remoteAddress ?? '');
  return createHash('sha256').update(address).digest('hex');
}
