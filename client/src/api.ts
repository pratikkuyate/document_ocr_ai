import { apiErrorSchema, healthResponseSchema, type HealthResponse } from '@workbench/shared';
import type { z } from 'zod';

const UNREACHABLE = 'Could not reach the server. Check that it is running, then try again.';

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new Error(UNREACHABLE);
  }

  // Not JSON means the reply came from the dev proxy rather than from our API.
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const apiError = apiErrorSchema.safeParse(body);
    throw new Error(apiError.success ? apiError.data.error.message : UNREACHABLE);
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new Error('The server sent a response this page does not understand.');
  return result.data;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request('/health', healthResponseSchema, signal ? { signal } : undefined);
}
