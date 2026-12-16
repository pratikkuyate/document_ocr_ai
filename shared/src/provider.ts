import { z } from 'zod';

/** Which AI produced a result. "mock" follows fixed rules and is not a real AI. */
export const providerNameSchema = z.enum(['mock', 'gemini']);
export type ProviderName = z.infer<typeof providerNameSchema>;
