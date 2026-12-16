import { apiErrorSchema, healthResponseSchema } from '@workbench/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { loadConfig } from './config';
import type { Database } from './db/database';
import { createProviders } from './llm/providers';
import { startApp, type RunningApp } from './test/http';

let running: RunningApp | undefined;

/** A database that always fails, with details that must never reach the client. */
const brokenDatabase: Database = {
  query: () => Promise.reject(new Error('secret at C:\\private\\db')),
  transaction: () => Promise.reject(new Error('secret at C:\\private\\db')),
  close: () => Promise.resolve(),
};

async function get(path: string): Promise<Response> {
  running = await startApp(createApp(brokenDatabase, loadConfig({}), createProviders({ gemini: undefined })));
  return fetch(running.url + path);
}

afterEach(async () => {
  await running?.close();
  running = undefined;
  vi.restoreAllMocks();
});

describe('app', () => {
  it('answers the health check without using the database', async () => {
    const response = await get('/api/health');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-powered-by')).toBeNull();
    expect(healthResponseSchema.parse(await response.json())).toEqual({ status: 'ok' });
  });

  it('returns a JSON error for unknown endpoints', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await get('/api/nope');
    expect(response.status).toBe(404);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not_found');
  });

  it('does not leak the details of unexpected errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await get('/api/documents');
    const text = await response.text();
    expect(response.status).toBe(500);
    expect(apiErrorSchema.parse(JSON.parse(text)).error.code).toBe('internal_error');
    expect(text).not.toMatch(/secret|private/);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|private/);
  });
});
