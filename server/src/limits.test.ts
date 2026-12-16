import { apiErrorSchema } from '@workbench/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { loadConfig, type Config } from './config';
import type { Database } from './db/database';
import { deleteExpired } from './db/documents';
import { openPglite } from './db/pglite';
import { createSchema } from './db/schema';
import { createProviders } from './llm/providers';
import { startApp } from './test/http';

let db: Database;

beforeAll(async () => {
  db = await openPglite();
  await createSchema(db);
});
afterAll(() => db.close());
beforeEach(async () => {
  await db.query('DELETE FROM usage');
  await db.query('DELETE FROM documents');
});

type Send = (path: string, init?: RequestInit) => Promise<Response>;

/** Runs the app with these limits. Every request is a new visitor without a cookie. */
async function withApp(limits: Partial<Config>, work: (send: Send) => Promise<void>) {
  const app = await startApp(createApp(db, { ...loadConfig({}), ...limits }, createProviders({ gemini: undefined })));
  try {
    await work((path, init) => fetch(app.url + path, init));
  } finally {
    await app.close();
  }
}

function upload(send: Send, names: string[], headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const name of names) body.append('files', new Blob(['Company name: A']), name);
  return send('/api/documents', { method: 'POST', body, headers });
}

const codeOf = async (response: Response) =>
  apiErrorSchema.parse(await response.json()).error.code;

describe('daily limits', () => {
  it('counts files for each address, even without the cookie', async () => {
    await withApp({ maxUploadsPerDay: 3 }, async (send) => {
      expect((await upload(send, ['a.txt', 'b.txt'])).status).toBe(200);
      expect((await upload(send, ['c.txt'])).status).toBe(200);
      const refused = await upload(send, ['d.txt']);
      expect(refused.status).toBe(429);
      expect(await codeOf(refused)).toBe('too_many_uploads');
      expect(await db.query('SELECT id FROM documents')).toHaveLength(3);
    });
  });

  it('trusts the address header only on Vercel', async () => {
    const from = (address: string) => ({ 'x-real-ip': address });
    await withApp({ maxUploadsPerDay: 1, onVercel: true }, async (send) => {
      expect((await upload(send, ['a.txt'], from('203.0.113.1'))).status).toBe(200);
      expect((await upload(send, ['b.txt'], from('203.0.113.2'))).status).toBe(200);
      expect((await upload(send, ['c.txt'], from('203.0.113.1'))).status).toBe(429);
    });
    await withApp({ maxUploadsPerDay: 1 }, async (send) => {
      expect((await upload(send, ['a.txt'], from('203.0.113.3'))).status).toBe(200);
      expect((await upload(send, ['b.txt'], from('203.0.113.4'))).status).toBe(429);
    });
    expect(JSON.stringify(await db.query('SELECT * FROM usage'))).not.toContain('203.0.113');
  });

  it('counts analyses, but not requests with a mistake', async () => {
    await withApp({ maxAnalysesPerDay: 1 }, async (send) => {
      const uploaded = await upload(send, ['a.txt']);
      const cookie = uploaded.headers.get('set-cookie')?.split(';')[0] ?? '';
      const [row] = await db.query('SELECT id FROM documents');
      const analyse = (instruction: string) =>
        send('/api/analyses', {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ instruction, documentIds: [row?.id] }),
        });
      expect((await analyse('')).status).toBe(400);
      expect((await analyse('compare')).status).toBe(201);
      const refused = await analyse('compare');
      expect(refused.status).toBe(429);
      expect(await codeOf(refused)).toBe('too_many_analyses');
    });
  });

  it('starts again the next day', async () => {
    await withApp({ maxUploadsPerDay: 1 }, async (send) => {
      expect((await upload(send, ['a.txt'])).status).toBe(200);
      await db.query('UPDATE usage SET day = day - 1');
      expect((await upload(send, ['b.txt'])).status).toBe(200);
      await db.query('UPDATE usage SET day = day - 1');
      await deleteExpired(db, 24);
      expect(await db.query('SELECT * FROM usage')).toEqual([]);
    });
  });
});

it('refuses uploads when the storage for everyone is full', async () => {
  await withApp({ maxStoredBytes: 20 }, async (send) => {
    expect((await upload(send, ['a.txt'])).status).toBe(200);
    const refused = await upload(send, ['b.txt']);
    expect(refused.status).toBe(507);
    expect(await codeOf(refused)).toBe('storage_full');
  });
});
