import { fieldNameSchema, findingKindSchema } from '@workbench/shared';
import { z } from 'zod';

/**
 * What the AI may return for one batch. Anything else it adds, such as its own
 * documentId or verified, is dropped. Those are set by the server.
 */
export function extractedFactsSchema(chunkIds: ReadonlySet<string>) {
  return z.object({
    facts: z.array(
      z.object({
        field: fieldNameSchema,
        label: z.string().trim().min(1),
        value: z.string().trim().min(1),
        category: z.string().trim().min(1),
        chunkId: z
          .string()
          .refine((id) => chunkIds.has(id), 'chunkId must be the id of one of the given chunks'),
        quote: z.string().trim().min(1),
      }),
    ),
  });
}
export type ExtractedFact = z.infer<ReturnType<typeof extractedFactsSchema>>['facts'][number];

export const comparisonOutputSchema = z.object({
  summary: z.string().trim().min(1),
  findings: z.array(
    z.object({
      kind: findingKindSchema,
      field: fieldNameSchema.nullable(),
      summary: z.string().trim().min(1),
      factIds: z.array(z.string()),
    }),
  ),
});
export type SuggestedFinding = z.infer<typeof comparisonOutputSchema>['findings'][number];
