import { fieldNameSchema, findingKindSchema, toStorableText } from '@workbench/shared';
import { z } from 'zod';

const text = z.string().overwrite(toStorableText).trim().min(1);

/**
 * What the AI may return for one batch. Anything else it adds, such as its own
 * documentId or verified, is dropped. Those are set by the server.
 */
export function extractedFactsSchema(chunkIds: ReadonlySet<string>) {
  return z.object({
    facts: z.array(
      z.object({
        field: fieldNameSchema,
        label: text,
        value: text,
        category: text,
        chunkId: z
          .string()
          .refine((id) => chunkIds.has(id), 'chunkId must be the id of one of the given chunks'),
        quote: text,
      }),
    ),
  });
}
export type ExtractedFact = z.infer<ReturnType<typeof extractedFactsSchema>>['facts'][number];

export const comparisonOutputSchema = z.object({
  summary: text,
  findings: z.array(
    z.object({
      kind: findingKindSchema,
      field: fieldNameSchema.nullable(),
      summary: text,
      factIds: z.array(z.string()),
    }),
  ),
});
export type SuggestedFinding = z.infer<typeof comparisonOutputSchema>['findings'][number];
