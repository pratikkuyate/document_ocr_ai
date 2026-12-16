import { z } from 'zod';

export const citationSchema = z.object({
  documentId: z.string().min(1),
  chunkId: z.string().min(1),
  quote: z.string().min(1),
});
export type Citation = z.infer<typeof citationSchema>;

export const findingKindSchema = z.enum(['discrepancy', 'missing', 'insight']);
export type FindingKind = z.infer<typeof findingKindSchema>;

/** AI interpretation of the extracted facts. */
export const findingSchema = z
  .object({
    kind: findingKindSchema,
    summary: z.string().min(1),
    citations: z.array(citationSchema),
    checkedDocumentIds: z.array(z.string().min(1)),
  })
  .superRefine((finding, ctx) => {
    if (finding.kind === 'missing') {
      if (finding.checkedDocumentIds.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['checkedDocumentIds'],
          message: 'A missing finding must list the documents that were checked',
        });
      }
    } else if (finding.citations.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['citations'],
        message: `A finding of kind "${finding.kind}" must have at least one citation`,
      });
    }
  });
export type Finding = z.infer<typeof findingSchema>;
