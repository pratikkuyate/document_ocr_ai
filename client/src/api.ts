import {
  analysisSchema,
  apiErrorSchema,
  documentListResponseSchema,
  uploadResponseSchema,
  type Analysis,
  type CreateAnalysisRequest,
  type DocumentListResponse,
  type UploadResult,
} from '@workbench/shared';
import type { z } from 'zod';

const UNREACHABLE = 'Could not reach the server. Check that it is running, then try again.';

/** Thrown for every failed request. The message can be shown to the user. */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new RequestError(UNREACHABLE);
  }

  // Not JSON means the reply came from something in between, not from our API.
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const apiError = apiErrorSchema.safeParse(body);
    if (apiError.success) throw new RequestError(apiError.data.error.message, response.status);
    const message = response.status === 413 ? 'This upload is too large.' : UNREACHABLE;
    throw new RequestError(message, response.status);
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new RequestError('The server sent a response this page does not understand.');
  }
  return result.data;
}

/** Also gives this browser its private cookie, so call it before uploading. */
export function listDocuments(): Promise<DocumentListResponse> {
  return request('/documents', documentListResponseSchema);
}

/** One file per request, because Vercel limits the size of each request. */
export async function uploadDocument(file: File): Promise<UploadResult> {
  const body = new FormData();
  body.append('files', file);
  const { results } = await request('/documents', uploadResponseSchema, { method: 'POST', body });
  const [result] = results;
  if (!result) throw new RequestError('The server did not report what happened to this file.');
  return result;
}

export function createAnalysis(body: CreateAnalysisRequest): Promise<Analysis> {
  return request('/analyses', analysisSchema, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function getAnalysis(id: string): Promise<Analysis> {
  return request(`/analyses/${encodeURIComponent(id)}`, analysisSchema);
}

export function messageOf(error: unknown): string {
  return error instanceof RequestError ? error.message : 'Something went wrong. Please try again.';
}
