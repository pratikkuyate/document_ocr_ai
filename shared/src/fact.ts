import { z } from 'zod';
import { chunkLocationSchema } from './document';

/**
 * Field names used whenever a document contains that information, so the same
 * field can be compared across documents. Other snake_case names are allowed.
 */
export const PREFERRED_FIELDS = [
  'company_name',
  'registered_address',
  'licence_number',
  'licence_expiry_date',
  'annual_revenue',
] as const;

export const fieldNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, 'Field must be snake_case');

/** A value read from one document. AI interpretation belongs in Finding instead. */
export const factSchema = z.object({
  field: fieldNameSchema,
  label: z.string().min(1),
  /** Exactly as written in the document, never normalised. */
  value: z.string().min(1),
  category: z.string().min(1),
  /** Set by the server, never taken from the AI. */
  documentId: z.string().min(1),
  chunkId: z.string().min(1),
  quote: z.string().min(1),
  /** Set by the server: where the quote is, or the whole chunk if it was not found. */
  location: chunkLocationSchema,
  /**
   * Set by the server, never taken from the AI. True when the quote exists in
   * the cited chunk and the value appears inside the quote.
   */
  verified: z.boolean(),
});
export type Fact = z.infer<typeof factSchema>;
