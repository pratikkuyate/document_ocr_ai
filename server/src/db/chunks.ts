import { chunkLocationSchema, type Chunk } from '@workbench/shared';
import { z } from 'zod';
import type { Queryable } from './database';

export async function insertChunks(db: Queryable, chunks: Chunk[]): Promise<void> {
  // One statement for all chunks, to avoid a trip to the database for each.
  const rows = chunks.map(({ id, documentId, text, context, location }, position) => ({
    id,
    document_id: documentId,
    position,
    text,
    context,
    location,
  }));
  await db.query(
    `INSERT INTO chunks (id, document_id, position, text, context, location)
     SELECT id, document_id, position, text, context, location
     FROM jsonb_to_recordset($1::jsonb)
       AS row (id uuid, document_id uuid, position integer, text text, context text, location jsonb)`,
    [JSON.stringify(rows)],
  );
}

const rowSchema = z
  .object({
    id: z.string(),
    document_id: z.string(),
    text: z.string(),
    context: z.string().nullable(),
    location: chunkLocationSchema,
  })
  .transform(
    (row): Chunk => ({
      id: row.id,
      documentId: row.document_id,
      text: row.text,
      context: row.context,
      location: row.location,
    }),
  );

/** The chunks of one document in reading order. */
export async function listChunks(db: Queryable, documentId: string): Promise<Chunk[]> {
  const rows = await db.query(
    `SELECT id, document_id, text, context, location
     FROM chunks WHERE document_id = $1 ORDER BY position`,
    [documentId],
  );
  return rows.map((row) => rowSchema.parse(row));
}
