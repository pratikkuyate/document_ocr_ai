import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHealth } from './api';

function stubFetch(response: () => Promise<Response>): void {
  vi.stubGlobal('fetch', vi.fn(response));
}

afterEach(() => vi.unstubAllGlobals());

describe('getHealth', () => {
  it('returns a valid response', async () => {
    stubFetch(async () => Response.json({ status: 'ok' }));
    await expect(getHealth()).resolves.toEqual({ status: 'ok' });
  });

  it('rejects a response that does not match the shared schema', async () => {
    stubFetch(async () => Response.json({ status: 'fine' }));
    await expect(getHealth()).rejects.toThrow(/does not understand/);
  });

  it('shows the message from an API error', async () => {
    stubFetch(async () =>
      Response.json({ error: { code: 'x', message: 'Try later.' } }, { status: 503 }),
    );
    await expect(getHealth()).rejects.toThrow('Try later.');
  });

  it('explains when the server cannot be reached', async () => {
    stubFetch(async () => Promise.reject(new TypeError('fetch failed')));
    await expect(getHealth()).rejects.toThrow(/Could not reach the server/);
    stubFetch(async () => new Response('', { status: 502 }));
    await expect(getHealth()).rejects.toThrow(/Could not reach the server/);
  });
});
