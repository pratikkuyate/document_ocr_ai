import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { apiErrorSchema, healthResponseSchema } from '@workbench/shared';
import { Router, type Express } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';

let server: Server | undefined;

async function start(app: Express): Promise<string> {
  const running = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  server = running;
  return `http://127.0.0.1:${(running.address() as AddressInfo).port}`;
}

afterEach(() => {
  server?.close();
  server = undefined;
  vi.restoreAllMocks();
});

describe('app', () => {
  it('answers the health check', async () => {
    const base = await start(createApp());
    const response = await fetch(`${base}/api/health`);
    expect(response.status).toBe(200);
    expect(healthResponseSchema.parse(await response.json())).toEqual({ status: 'ok' });
  });

  it('returns a JSON error for unknown endpoints', async () => {
    const base = await start(createApp());
    const response = await fetch(`${base}/api/nope`);
    expect(response.status).toBe(404);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not_found');
  });

  it('does not leak the details of unexpected errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = Router();
    broken.get('/boom', () => {
      throw new Error('secret at C:\\private\\file.pdf');
    });
    const base = await start(createApp([broken]));
    const response = await fetch(`${base}/api/boom`);
    const text = await response.text();
    expect(response.status).toBe(500);
    expect(text).not.toContain('secret');
    expect(text).not.toContain('private');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  });
});
