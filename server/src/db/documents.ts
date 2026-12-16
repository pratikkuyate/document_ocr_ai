import { randomUUID } from 'node:crypto';
import { documentStatusSchema, fileTypeSchema, type Document, type FileType } from '@workbench/shared';
import { z } from 'zod';
import type { Database, Queryable } from './database';

const rowSchema = z
  .object({
    id: z.string(),
    filename: z.string(),
    file_type: fileTypeSchema,
    size_bytes: z.number(),
    status: documentStatusSchema,
    error: z.string().nullable(),
    created_at: z.date(),
  })
  .transform(
    (row): Document => ({
      id: row.id,
      filename: row.filename,
      fileType: row.file_type,
      sizeBytes: row.size_bytes,
      status: row.status,
      error: row.error,
      createdAt: row.created_at.toISOString(),
    }),
  );

// Never includes the file content or the owner.
const COLUMNS = 'id, filename, file_type, size_bytes, status, error, created_at';

export interface NewDocument {
  ownerId: string;
  filename: string;
  fileType: FileType;
  content: Buffer;
}

export async function insertDocument(db: Queryable, document: NewDocument): Promise<Document> {
  const rows = await db.query(
    `INSERT INTO documents (id, owner_id, filename, file_type, size_bytes, status, content)
     VALUES ($1, $2, $3, $4, $5, 'uploaded', $6)
     RETURNING ${COLUMNS}`,
    [
      randomUUID(),
      document.ownerId,
      document.filename,
      document.fileType,
      document.content.length,
      document.content,
    ],
  );
  return rowSchema.parse(rows[0]);
}

/** One visitor's documents, oldest first. Expired ones are hidden even before deletion. */
export async function listDocuments(
  db: Queryable,
  ownerId: string,
  retentionHours: number,
): Promise<Document[]> {
  const rows = await db.query(
    `SELECT ${COLUMNS} FROM documents
     WHERE owner_id = $1 AND created_at > now() - make_interval(hours => $2::int)
     ORDER BY created_at, id`,
    [ownerId, retentionHours],
  );
  return rows.map((row) => rowSchema.parse(row));
}

/** Deletes expired documents, and any analysis that is expired or that used one of them. */
export async function deleteExpired(db: Database, retentionHours: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(
      `DELETE FROM analyses
       WHERE created_at <= now() - make_interval(hours => $1::int)
          OR id IN (
            SELECT used.analysis_id
            FROM analysis_documents used
            JOIN documents ON documents.id = used.document_id
            WHERE documents.created_at <= now() - make_interval(hours => $1::int)
          )`,
      [retentionHours],
    );
    await tx.query(
      'DELETE FROM documents WHERE created_at <= now() - make_interval(hours => $1::int)',
      [retentionHours],
    );
  });
}
