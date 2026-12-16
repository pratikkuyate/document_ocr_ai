import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import type { Chunk } from '@workbench/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AnalysisResult } from '../analysis/analyse';
import { findAnalysis, insertAnalysis } from './analyses';
import { insertChunks, listChunks } from './chunks';
import type { Database } from './database';
import { deleteExpired, insertDocument, listDocuments, type NewDocument } from './documents';
import { openPglite } from './pglite';
import { openPostgres } from './postgres';
import { createSchema } from './schema';

interface Opened {
  db: Database;
  stop(): Promise<void>;
}

/** The driver used with Neon, talking to a local PGlite over the Postgres protocol. */
async function openThroughPostgresDriver(): Promise<Opened> {
  const engine = await PGlite.create();
  // More than one, because the pool replaces its connection after a failed query.
  const server = new PGLiteSocketServer({
    db: engine,
    host: '127.0.0.1',
    port: 0,
    maxConnections: 5,
  });
  const port = new Promise<number>((resolve) => {
    server.addEventListener('listening', (event) => {
      resolve((event as CustomEvent<{ port: number }>).detail.port);
    });
  });
  await server.start();
  const db = openPostgres(`postgresql://postgres@127.0.0.1:${await port}/postgres`, 1);
  return {
    db,
    stop: async () => {
      await db.close();
      await server.stop();
      await engine.close();
    },
  };
}

async function openDirectly(): Promise<Opened> {
  const db = await openPglite();
  return { db, stop: () => db.close() };
}

describe.each([
  ['PGlite', openDirectly],
  ['the Postgres driver', openThroughPostgresDriver],
])('database through %s', (_name, open) => {
  let opened: Opened;
  let db: Database;

  beforeAll(async () => {
    opened = await open();
    db = opened.db;
    await createSchema(db);
  });
  afterAll(() => opened.stop());
  beforeEach(async () => {
    await db.query('DELETE FROM analyses');
    await db.query('DELETE FROM documents');
  });

  const newDocument = (ownerId: string, filename: string): NewDocument => ({
    id: randomUUID(),
    ownerId,
    filename,
    fileType: 'text',
    content: Buffer.from('hello'),
    error: null,
    warning: 'Page 2 was not read.',
    ocrConfidence: 87,
  });
  const add = (ownerId: string, filename: string) => insertDocument(db, newDocument(ownerId, filename));

  const newChunk = (documentId: string, text: string, context: string | null = null): Chunk => ({
    id: randomUUID(),
    documentId,
    text,
    context,
    location: { kind: 'csv', rowStart: 2, rowEnd: 3 },
  });

  const makeOlder = (id: string, hours: number) =>
    db.query(
      'UPDATE documents SET created_at = now() - make_interval(hours => $2::int) WHERE id = $1',
      [id, hours],
    );

  async function addAnalysis(documentId: string): Promise<string> {
    const id = randomUUID();
    await db.query(
      `INSERT INTO analyses (id, owner_id, instruction, provider, status)
       VALUES ($1, 'ann', 'compare', 'mock', 'completed')`,
      [id],
    );
    await db.query(
      `INSERT INTO analysis_documents (analysis_id, document_id, position, status)
       VALUES ($1, $2, 0, 'completed')`,
      [id, documentId],
    );
    return id;
  }

  it('can create the schema again without losing data', async () => {
    await add('ann', 'a.txt');
    await createSchema(db);
    expect(await listDocuments(db, 'ann', 24)).toHaveLength(1);
  });

  it('stores the file content byte for byte', async () => {
    const content = Buffer.from(Array.from({ length: 256 }, (_, byte) => byte));
    const saved = await insertDocument(db, {
      ...newDocument('ann', "O'Brien; DROP TABLE documents.pdf"),
      fileType: 'pdf',
      content,
    });
    expect(saved).toMatchObject({
      filename: "O'Brien; DROP TABLE documents.pdf",
      fileType: 'pdf',
      sizeBytes: 256,
      status: 'ready',
      error: null,
    });
    const [row] = await db.query('SELECT content FROM documents WHERE id = $1', [saved.id]);
    expect(Buffer.from(row?.content as Uint8Array).equals(content)).toBe(true);
  });

  it('lists only the documents of one owner, without content or owner', async () => {
    const mine = await add('ann', 'mine.txt');
    await add('bob', 'theirs.txt');
    const listed = await listDocuments(db, 'ann', 24);
    expect(listed).toEqual([mine]);
    expect(Object.keys(listed[0] ?? {})).not.toContain('content');
    expect(JSON.stringify(listed)).not.toContain('ann');
  });

  it('hides expired documents, then deletes them with everything that used them', async () => {
    const old = await add('ann', 'old.txt');
    const recent = await add('ann', 'recent.txt');
    const oldAnalysis = await addAnalysis(old.id);
    const recentAnalysis = await addAnalysis(recent.id);
    await insertChunks(db, [newChunk(old.id, 'hello')]);
    await makeOlder(old.id, 25);
    await makeOlder(recent.id, 23);

    expect((await listDocuments(db, 'ann', 24)).map((d) => d.id)).toEqual([recent.id]);
    expect(await db.query('SELECT id FROM documents')).toHaveLength(2);

    await deleteExpired(db, 24);
    expect(await db.query('SELECT id FROM documents')).toEqual([{ id: recent.id }]);
    expect(await db.query('SELECT id FROM chunks')).toEqual([]);
    const analyses = await db.query('SELECT id FROM analyses');
    expect(analyses).toEqual([{ id: recentAnalysis }]);
    expect(analyses).not.toContainEqual({ id: oldAnalysis });
  });

  it('keeps chunks in order with their document id, location and context', async () => {
    const first = await add('ann', 'a.csv');
    const second = await add('ann', 'b.csv');
    const chunks = [newChunk(first.id, 'x,"1"\n', 'a,b'), newChunk(first.id, 'é 日本 😀')];
    const other = newChunk(second.id, 'other');
    await insertChunks(db, chunks);
    await insertChunks(db, [other]);
    expect(await listChunks(db, first.id)).toEqual(chunks);
    expect(await listChunks(db, second.id)).toEqual([other]);
  });

  it('saves an analysis and reads it back for its owner only', async () => {
    const { id: documentId, filename } = await add('ann', 'a.txt');
    const citation = {
      documentId,
      chunkId: 'c',
      quote: 'Name: "Zoë"',
      location: { kind: 'text' as const, lineStart: 1, lineEnd: 1 },
      verified: true,
    };
    const result: AnalysisResult = {
      status: 'completed',
      error: null,
      documents: [
        {
          documentId,
          filename,
          status: 'completed',
          error: null,
          warning: 'Page 2 was not read.',
          ocrConfidence: 87,
          facts: [{ ...citation, field: 'person', label: 'Name', value: 'Zoë', category: 'x' }],
        },
      ],
      comparison: [{ field: 'person', label: 'Person', agreement: 'single' }],
      summary: 'One person.',
      findings: [
        {
          kind: 'insight',
          field: null,
          summary: 's',
          citations: [citation],
          checkedDocumentIds: [documentId],
        },
      ],
      rejectedFindings: 2,
    };
    const request = { instruction: 'compare', provider: 'mock' as const };
    const id = await insertAnalysis(db, 'ann', request, result);
    expect(await findAnalysis(db, 'ann', id, 24)).toMatchObject({ id, ...request, ...result });
    expect(await findAnalysis(db, 'bob', id, 24)).toBeUndefined();
  });

  it('adds new columns to tables made by an earlier version', async () => {
    await db.query('ALTER TABLE documents DROP COLUMN warning');
    await db.query('ALTER TABLE documents DROP COLUMN ocr_confidence');
    await db.query('ALTER TABLE chunks DROP COLUMN context');
    await db.query('ALTER TABLE analyses DROP COLUMN rejected_findings');
    await createSchema(db);
    expect(await add('ann', 'a.txt')).toMatchObject({ warning: 'Page 2 was not read.', ocrConfidence: 87 });
  });

  it('enforces foreign keys', async () => {
    await expect(addAnalysis(randomUUID())).rejects.toThrow(/foreign key/);
  });

  it('rolls back a failed transaction and keeps working', async () => {
    await expect(
      db.transaction(async (tx) => {
        await insertDocument(tx, newDocument('ann', 'a.txt'));
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await listDocuments(db, 'ann', 24)).toEqual([]);
  });
});
