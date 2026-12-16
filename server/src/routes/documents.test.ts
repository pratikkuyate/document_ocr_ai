import { readFile } from 'node:fs/promises';
import {
  apiErrorSchema,
  documentListResponseSchema,
  uploadResponseSchema,
  type UploadResult,
} from '@workbench/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { loadConfig } from '../config';
import { listChunks } from '../db/chunks';
import type { Database } from '../db/database';
import { openPglite } from '../db/pglite';
import { createSchema } from '../db/schema';
import { createProviders } from '../llm/providers';
import { startApp, type RunningApp } from '../test/http';

const config = { ...loadConfig({}), maxFileSizeBytes: 64 * 1024, maxFilesPerUpload: 4 };

let db: Database;
let app: RunningApp;

beforeAll(async () => {
  db = await openPglite();
  await createSchema(db);
  app = await startApp(createApp(db, config, createProviders(config)));
});
afterAll(async () => {
  await app.close();
  await db.close();
});
beforeEach(() => db.query('DELETE FROM documents'));
afterEach(() => vi.restoreAllMocks());

type TestFile = [name: string, content: Buffer | string];

function sample(name: string): Promise<Buffer> {
  return readFile(new URL(`../../../samples/${name}`, import.meta.url));
}

function post(files: TestFile[], cookie = '', field = 'files'): Promise<Response> {
  const form = new FormData();
  for (const [name, content] of files) {
    form.append(field, new Blob([new Uint8Array(Buffer.from(content))]), name);
  }
  return fetch(`${app.url}/api/documents`, { method: 'POST', body: form, headers: { cookie } });
}

async function upload(files: TestFile[], cookie = ''): Promise<UploadResult[]> {
  const response = await post(files, cookie);
  expect(response.status).toBe(200);
  return uploadResponseSchema.parse(await response.json()).results;
}

async function listNames(cookie: string): Promise<string[]> {
  const response = await fetch(`${app.url}/api/documents`, { headers: { cookie } });
  const { documents } = documentListResponseSchema.parse(await response.json());
  return documents.map((document) => document.filename);
}

async function newVisitor(): Promise<{ cookie: string; setCookie: string }> {
  const response = await fetch(`${app.url}/api/documents`);
  const setCookie = response.headers.get('set-cookie') ?? '';
  return { cookie: setCookie.split(';')[0] ?? '', setCookie };
}

async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).error.code;
}

describe('POST /api/documents', () => {
  it('reads an image with OCR, and refuses a file that only claims to be one', { timeout: 60_000 }, async () => {
    const bill = await sample('utility-bill.png');
    const { cookie } = await newVisitor();
    const results = await upload(
      [
        ['bill.PNG', bill],
        ['bill.jpg', bill],
        ['fake.png', 'not an image'],
      ],
      cookie,
    );
    expect(results).toMatchObject([
      { outcome: 'stored', document: { fileType: 'image', status: 'ready' } },
      { outcome: 'rejected', error: { code: 'content_mismatch' } },
      { outcome: 'rejected', error: { code: 'content_mismatch' } },
    ]);
    const [stored] = results;
    if (stored?.outcome !== 'stored') throw new Error('not stored');
    expect(stored.document.ocrConfidence).toBeGreaterThan(80);
    expect((await listChunks(db, stored.document.id)).map((chunk) => chunk.location)).toEqual([
      { kind: 'image' },
    ]);
  });

  it('stores the sample files', async () => {
    const results = await upload([
      ['application-form.pdf', await sample('application-form.pdf')],
      ['trade-licence.txt', await sample('trade-licence.txt')],
      ['revenue-2024.csv', await sample('revenue-2024.csv')],
    ]);
    expect(results.map((r) => r.outcome === 'stored' && r.document.fileType)).toEqual([
      'pdf',
      'text',
      'csv',
    ]);
  });

  it('rejects a file with a fake extension and still stores the others', async () => {
    const { cookie } = await newVisitor();
    const results = await upload(
      [
        ['good.txt', 'hello'],
        ['fake.pdf', 'this is not a PDF'],
        ['empty.txt', ''],
        ['also-good.csv', 'a,b\n1,2'],
      ],
      cookie,
    );
    expect(results.map((r) => (r.outcome === 'rejected' ? r.error.code : 'stored'))).toEqual([
      'stored',
      'content_mismatch',
      'empty_file',
      'stored',
    ]);
    expect(await listNames(cookie)).toEqual(['good.txt', 'also-good.csv']);
  });

  it('reports a file over the size limit without failing the others', async () => {
    const results = await upload([
      ['big.txt', 'a'.repeat(config.maxFileSizeBytes + 1)],
      ['limit.txt', 'a'.repeat(config.maxFileSizeBytes)],
    ]);
    expect(results).toMatchObject([
      { outcome: 'rejected', error: { code: 'file_too_large' } },
      { outcome: 'stored', document: { sizeBytes: config.maxFileSizeBytes } },
    ]);
  });

  it('stops an endless file', async () => {
    const response = await post([['huge.txt', 'a'.repeat(config.maxFileSizeBytes * 4 + 1)]]);
    expect(response.status).toBe(413);
    expect(await errorCode(response)).toBe('upload_too_large');
  });

  it('rejects too many files, and stores none of them', async () => {
    const { cookie } = await newVisitor();
    const files = Array.from({ length: 5 }, (_, i): TestFile => [`${i}.txt`, 'hello']);
    const response = await post(files, cookie);
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('too_many_files');
    expect(await listNames(cookie)).toEqual([]);
  });

  it.each([
    ['no files', () => post([]), 'no_files'],
    ['the wrong field name', () => post([['a.txt', 'x']], '', 'other'), 'invalid_upload'],
    [
      'a broken body',
      () =>
        fetch(`${app.url}/api/documents`, {
          method: 'POST',
          headers: { 'content-type': 'multipart/form-data; boundary=x' },
          body: '--x\r\nContent-Disposition: form-data; name="files"; filename="a.txt"\r\n\r\ncut',
        }),
      'invalid_upload',
    ],
    [
      'JSON instead of files',
      () =>
        fetch(`${app.url}/api/documents`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
      'no_files',
    ],
  ])('gives a clear error for %s', async (_name, send, code) => {
    const response = await send();
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe(code);
  });

  it('cleans the filename but keeps other languages', async () => {
    const [result] = await upload([['日本 résumé.txt', 'hello']]);
    expect(result).toMatchObject({ document: { filename: '日本 résumé.txt' } });
  });

  it('reports a storage failure without leaking details or leaving half a document', async () => {
    const { cookie } = await newVisitor();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const transaction = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementationOnce((work) =>
      transaction(async (tx) => {
        await work(tx);
        throw new Error('secret row value');
      }),
    );
    const results = await upload(
      [
        ['a.txt', 'hello'],
        ['b.txt', 'hello'],
      ],
      cookie,
    );
    expect(results).toMatchObject([
      { outcome: 'rejected', error: { code: 'storage_failed' } },
      { outcome: 'stored' },
    ]);
    expect(await listNames(cookie)).toEqual(['b.txt']);
    expect(JSON.stringify([results, log.mock.calls])).not.toContain('secret');
  });

  it('reads the samples into chunks that keep their own document and location', async () => {
    const names = ['application-form.pdf', 'trade-licence.txt', 'revenue-2024.csv'];
    const results = await upload(
      await Promise.all(names.map(async (name): Promise<TestFile> => [name, await sample(name)])),
    );
    const found = await Promise.all(
      results.map(async (result) => {
        if (result.outcome !== 'stored') throw new Error('not stored');
        const chunks = await listChunks(db, result.document.id);
        expect(chunks.every((chunk) => chunk.documentId === result.document.id)).toBe(true);
        return chunks;
      }),
    );
    expect(found.map((chunks) => chunks.map((chunk) => chunk.location))).toEqual([
      [
        { kind: 'pdf', page: 1 },
        { kind: 'pdf', page: 2 },
      ],
      [{ kind: 'text', lineStart: 1, lineEnd: 18 }],
      [{ kind: 'csv', rowStart: 1, rowEnd: 14 }],
    ]);
    expect(found[0]?.[0]?.text).toContain('14 Quayside Road');
    expect(found[0]?.[1]?.text).toContain('5,000,000');
    expect(found[1]?.[0]?.text).toContain('41 Quayside Road');
    expect(found[2]?.[0]?.text).toContain('Annual revenue,4650000');
  });

  it('marks a corrupt PDF as failed with a reason and still reads the others', async () => {
    const { cookie } = await newVisitor();
    const results = await upload(
      [
        ['corrupt.pdf', await sample('corrupt.pdf')],
        ['trade-licence.txt', await sample('trade-licence.txt')],
      ],
      cookie,
    );
    expect(results).toMatchObject([
      {
        outcome: 'stored',
        document: { status: 'failed', error: 'This PDF is damaged and could not be opened.' },
      },
      { outcome: 'stored', document: { status: 'ready', error: null } },
    ]);
    expect(await listNames(cookie)).toEqual(['corrupt.pdf', 'trade-licence.txt']);
  });
});

describe('visitors', () => {
  it('see their own documents and nobody else’s', async () => {
    const ann = await newVisitor();
    const bob = await newVisitor();
    expect(ann.cookie).not.toBe(bob.cookie);
    await upload([['ann.txt', 'hello']], ann.cookie);
    expect(await listNames(ann.cookie)).toEqual(['ann.txt']);
    expect(await listNames(bob.cookie)).toEqual([]);
    expect(await listNames('')).toEqual([]);
  });

  it('get a cookie that page scripts cannot read and that is not stored', async () => {
    const { cookie, setCookie } = await newVisitor();
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    await upload([['a.txt', 'hello']], cookie);
    const [row] = await db.query('SELECT owner_id FROM documents');
    expect(row?.owner_id).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie).not.toContain(String(row?.owner_id));
  });

  it('get a new cookie when theirs is not valid', async () => {
    const response = await fetch(`${app.url}/api/documents`, { headers: { cookie: 'visitor=ann' } });
    expect(response.headers.get('set-cookie')).not.toContain('visitor=ann');
  });
});
