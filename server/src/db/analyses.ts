import { randomUUID } from 'node:crypto';
import { factSchema, findingSchema, providerNameSchema, type Analysis } from '@workbench/shared';
import { z } from 'zod';
import type { AnalysisResult } from '../analysis/analyse';
import { compareFacts } from '../analysis/compare';
import type { Database, Queryable } from './database';

export async function insertAnalysis(
  db: Database,
  ownerId: string,
  request: Pick<Analysis, 'instruction' | 'provider'>,
  result: AnalysisResult,
): Promise<string> {
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO analyses
         (id, owner_id, instruction, provider, status, error, summary, findings, rejected_findings)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
      [
        id,
        ownerId,
        request.instruction,
        request.provider,
        result.status,
        result.error,
        result.summary,
        JSON.stringify(result.findings),
        result.rejectedFindings,
      ],
    );
    for (const [position, document] of result.documents.entries()) {
      await tx.query(
        `INSERT INTO analysis_documents (analysis_id, document_id, position, status, error, facts)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          id,
          document.documentId,
          position,
          document.status,
          document.error,
          JSON.stringify(document.facts),
        ],
      );
    }
  });
  return id;
}

const outcomeSchema = z.enum(['completed', 'failed']);

const analysisRowSchema = z.object({
  id: z.string(),
  instruction: z.string(),
  provider: providerNameSchema,
  status: outcomeSchema,
  error: z.string().nullable(),
  summary: z.string().nullable(),
  findings: z.array(findingSchema),
  rejected_findings: z.number(),
  created_at: z.date(),
});

const documentRowSchema = z
  .object({
    document_id: z.string(),
    filename: z.string(),
    status: outcomeSchema,
    error: z.string().nullable(),
    warning: z.string().nullable(),
    ocr_confidence: z.number().nullable(),
    facts: z.array(factSchema),
  })
  .transform(({ document_id, ocr_confidence, ...row }) => ({
    documentId: document_id,
    ocrConfidence: ocr_confidence,
    ...row,
  }));

/** Undefined if it does not exist, belongs to someone else, or used an expired document. */
export async function findAnalysis(
  db: Queryable,
  ownerId: string,
  id: string,
  retentionHours: number,
): Promise<Analysis | undefined> {
  const [found] = await db.query(
    `SELECT id, instruction, provider, status, error, summary, findings, rejected_findings, created_at
     FROM analyses
     WHERE id = $1 AND owner_id = $2
       AND NOT EXISTS (
         SELECT 1 FROM analysis_documents used
         JOIN documents ON documents.id = used.document_id
         WHERE used.analysis_id = analyses.id
           AND documents.created_at <= now() - make_interval(hours => $3::int)
       )`,
    [id, ownerId, retentionHours],
  );
  if (!found) return undefined;
  const rows = await db.query(
    `SELECT used.document_id, documents.filename, documents.warning, documents.ocr_confidence,
            used.status, used.error, used.facts
     FROM analysis_documents used
     JOIN documents ON documents.id = used.document_id
     WHERE used.analysis_id = $1 ORDER BY used.position`,
    [id],
  );

  const row = analysisRowSchema.parse(found);
  const documents = rows.map((document) => documentRowSchema.parse(document));
  return {
    id: row.id,
    instruction: row.instruction,
    provider: row.provider,
    createdAt: row.created_at.toISOString(),
    status: row.status,
    error: row.error,
    documents,
    // Not stored, because it always follows from the facts.
    comparison: compareFacts(documents.flatMap((document) => document.facts)),
    summary: row.summary,
    findings: row.findings,
    rejectedFindings: row.rejected_findings,
  };
}
