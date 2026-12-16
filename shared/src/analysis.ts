import { z } from 'zod';
import { ocrConfidenceSchema } from './document';
import { factSchema, fieldNameSchema } from './fact';
import { findingSchema } from './finding';
import { providerNameSchema } from './provider';
import { toStorableText } from './text';

export const MAX_INSTRUCTION_LENGTH = 2000;
export const MAX_DOCUMENTS_PER_ANALYSIS = 10;

export const createAnalysisRequestSchema = z.object({
  instruction: z
    .string('Type an instruction.')
    .overwrite(toStorableText)
    .trim()
    .min(1, 'Type an instruction.')
    .max(MAX_INSTRUCTION_LENGTH, `Keep the instruction under ${MAX_INSTRUCTION_LENGTH} characters.`),
  documentIds: z
    .array(z.uuid('One of the selected documents is not valid.'), 'Select at least one document.')
    .min(1, 'Select at least one document.')
    .max(MAX_DOCUMENTS_PER_ANALYSIS, `Select up to ${MAX_DOCUMENTS_PER_ANALYSIS} documents.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Select each document only once.'),
  provider: providerNameSchema.default('mock'),
});
export type CreateAnalysisRequest = z.infer<typeof createAnalysisRequestSchema>;

/**
 * Worked out by the server from the facts, not by the AI.
 * match: two or more documents agree. different: the values differ.
 * single: only one document has it. missing: expected, but in none of them.
 */
export const agreementSchema = z.enum(['match', 'different', 'single', 'missing']);
export type Agreement = z.infer<typeof agreementSchema>;

/** One row of the comparison table. Its cells are the facts with the same field. */
export const comparisonRowSchema = z.object({
  field: fieldNameSchema,
  label: z.string().min(1),
  agreement: agreementSchema,
});
export type ComparisonRow = z.infer<typeof comparisonRowSchema>;

const outcomeSchema = z.enum(['completed', 'failed']);

export const analysedDocumentSchema = z.object({
  documentId: z.string().min(1),
  filename: z.string().min(1),
  status: outcomeSchema,
  error: z.string().nullable(),
  /** For example, pages that could not be read. Copied from the document. */
  warning: z.string().nullable(),
  ocrConfidence: ocrConfidenceSchema,
  facts: z.array(factSchema),
});
export type AnalysedDocument = z.infer<typeof analysedDocumentSchema>;

export const analysisSchema = z.object({
  id: z.string().min(1),
  instruction: z.string().min(1),
  provider: providerNameSchema,
  createdAt: z.iso.datetime(),
  /** failed: there are no findings. Facts may still be present. */
  status: outcomeSchema,
  error: z.string().nullable(),

  // Extracted facts: read from the documents.
  documents: z.array(analysedDocumentSchema),
  comparison: z.array(comparisonRowSchema),

  // AI interpretation.
  summary: z.string().nullable(),
  findings: z.array(findingSchema),
  /** Findings from the AI that were left out because the facts did not support them. */
  rejectedFindings: z.number().int().nonnegative(),
});
export type Analysis = z.infer<typeof analysisSchema>;
