import type { UploadResult } from '@workbench/shared';
import type { Queryable } from '../db/database';
import { insertDocument } from '../db/documents';
import { toDisplayName } from './filename';
import { validateFile, type ReceivedFile } from './validate';

/** Checks and stores each file on its own, so one bad file does not stop the others. */
export async function storeFiles(
  db: Queryable,
  ownerId: string,
  files: ReceivedFile[],
  maxFileSizeBytes: number,
): Promise<UploadResult[]> {
  const results: UploadResult[] = [];
  for (const file of files) results.push(await storeFile(db, ownerId, file, maxFileSizeBytes));
  return results;
}

async function storeFile(
  db: Queryable,
  ownerId: string,
  file: ReceivedFile,
  maxFileSizeBytes: number,
): Promise<UploadResult> {
  const filename = toDisplayName(file.filename);
  const check = validateFile({ ...file, filename }, maxFileSizeBytes);
  if (!check.ok) {
    return { outcome: 'rejected', filename, error: { code: check.code, message: check.message } };
  }
  try {
    const { fileType } = check;
    const { content } = file;
    return {
      outcome: 'stored',
      document: await insertDocument(db, { ownerId, filename, fileType, content }),
    };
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
