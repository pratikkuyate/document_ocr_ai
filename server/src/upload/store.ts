import { randomUUID } from 'node:crypto';
import type { UploadResult } from '@workbench/shared';
import { chunkDocument } from '../chunking/chunk';
import type { Config } from '../config';
import { insertChunks } from '../db/chunks';
import type { Database } from '../db/database';
import { insertDocument } from '../db/documents';
import { readFile } from '../extraction/read';
import { toDisplayName } from './filename';
import { validateFile, type ReceivedFile } from './validate';

/** Checks, reads and stores each file on its own, so one bad file does not stop the others. */
export async function storeFiles(
  db: Database,
  ownerId: string,
  files: ReceivedFile[],
  config: Config,
): Promise<UploadResult[]> {
  const results: UploadResult[] = [];
  for (const file of files) results.push(await storeFile(db, ownerId, file, config));
  return results;
}

async function storeFile(
  db: Database,
  ownerId: string,
  file: ReceivedFile,
  config: Config,
): Promise<UploadResult> {
  const { content } = file;
  const filename = toDisplayName(file.filename);
  const check = validateFile({ ...file, filename }, config.maxFileSizeBytes);
  if (!check.ok) {
    return { outcome: 'rejected', filename, error: { code: check.code, message: check.message } };
  }

  const id = randomUUID();
  const read = await readFile(check.fileType, content, config);
  try {
    // Saved together, so a document can never exist with only some of its chunks.
    const document = await db.transaction(async (tx) => {
      const saved = await insertDocument(tx, {
        id,
        ownerId,
        filename,
        fileType: check.fileType,
        content,
        error: read.ok ? null : read.error,
        warning: read.ok ? read.extraction.warning : null,
        ocrConfidence: read.ok ? read.extraction.ocrConfidence : null,
      });
      if (read.ok) await insertChunks(tx, chunkDocument(id, read.extraction));
      return saved;
    });
    return { outcome: 'stored', document };
  } catch (error) {
    // Database messages can repeat the stored values, so log only the error type.
    console.error('Could not store a file:', error instanceof Error ? error.name : typeof error);
    return {
      outcome: 'rejected',
      filename,
      error: { code: 'storage_failed', message: 'This file could not be saved. Please try again.' },
    };
  }
}
