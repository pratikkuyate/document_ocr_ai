import { z } from 'zod';
import { chunkLocationSchema } from './document';
import { fieldNameSchema } from './fact';

/** Copied by the server from the fact that a finding is based on. */
export const citationSchema = z.object({
  documentId: z.string().min(1),
  chunkId: z.string().min(1),
  quote: z.string().min(1),
  location: chunkLocationSchema,
  verified: z.boolean(),
});
export type Citation = z.infer<typeof citationSchema>;

export const findingKindSchema = z.enum(['discrepancy', 'missing', 'insight']);
export type FindingKind = z.infer<typeof findingKindSchema>;

/** AI interpretation of the extracted facts. */
export const findingSchema = z
  .object({
    kind: findingKindSchema,
    /** The field it is about, or null when it is about several. */
    field: fieldNameSchema.nullable(),
    summary: z.string().min(1),
    citations: z.array(citationSchema),
    /** Set by the server: every document that was successfully analysed. */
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
