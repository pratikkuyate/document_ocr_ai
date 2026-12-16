import { z } from 'zod';
import { LlmError } from './provider';

/**
 * Calls the AI and checks its answer. An answer that is not valid is sent back
 * once with the reasons. If the second one is not valid either, this throws.
 */
export async function askForValid<T>(
  call: (feedback?: string) => Promise<unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const first = schema.safeParse(await call());
  if (first.success) return first.data;

  const second = schema.safeParse(await call(z.prettifyError(first.error)));
  if (second.success) return second.data;
  throw new LlmError('The AI gave an answer that could not be used, twice. Please try again.');
}
