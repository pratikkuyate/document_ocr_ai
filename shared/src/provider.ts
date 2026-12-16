import { z } from 'zod';

/**
 * What produced a result. The app always uses Gemini. "mock" follows fixed rules
 * and is used only by the automated tests.
 */
export const providerNameSchema = z.enum(['mock', 'gemini']);
export type ProviderName = z.infer<typeof providerNameSchema>;
