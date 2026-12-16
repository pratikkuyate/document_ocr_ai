import { afterEach, describe, expect, it, vi } from 'vitest';
import { listDocuments, messageOf, RequestError, uploadDocument } from './api';

const LIST = {
  documents: [],
  limits: { maxFileSizeBytes: 1, maxFilesPerUpload: 1, retentionHours: 1 },
  providers: ['mock'],
};

function stubFetch(response: () => Promise<Response>): void {
  vi.stubGlobal('fetch', vi.fn(response));
}

afterEach(() => vi.unstubAllGlobals());

describe('requests', () => {
  it('return a valid response', async () => {
    stubFetch(async () => Response.json(LIST));
    await expect(listDocuments()).resolves.toEqual(LIST);
  });

  it('refuse a response that does not match the shared schema', async () => {
    stubFetch(async () => Response.json({ documents: 'none' }));
    await expect(listDocuments()).rejects.toThrow(/does not understand/);
  });

  it('pass on the message and status of an API error', async () => {
    const body = { error: { code: 'x', message: 'Try later.' } };
    stubFetch(async () => Response.json(body, { status: 503 }));
    await expect(listDocuments()).rejects.toEqual(new RequestError('Try later.', 503));
  });

  it('explain when the server cannot be reached', async () => {
    stubFetch(async () => Promise.reject(new TypeError('fetch failed')));
    await expect(listDocuments()).rejects.toThrow(/Could not reach the server/);
    stubFetch(async () => new Response('<html>', { status: 502 }));
    await expect(listDocuments()).rejects.toThrow(/Could not reach the server/);
  });

  it('explain when the host refuses a large upload before it reaches the API', async () => {
    stubFetch(async () => new Response('Too large', { status: 413 }));
    await expect(uploadDocument(new File(['x'], 'a.txt'))).rejects.toThrow('too large');
  });
});

describe('messageOf', () => {
  it('only shows messages written for users', () => {
    expect(messageOf(new RequestError('Clear message.'))).toBe('Clear message.');
    expect(messageOf(new TypeError('x is undefined'))).not.toContain('undefined');
  });
});
