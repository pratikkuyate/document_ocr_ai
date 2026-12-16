import { z } from 'zod';

export const fileTypeSchema = z.enum(['pdf', 'text', 'csv', 'image']);
export type FileType = z.infer<typeof fileTypeSchema>;

const position = z.number().int().positive();

/** Where a chunk came from inside its document. All positions start at 1. */
export const chunkLocationSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('pdf'), page: position }),
    z.object({ kind: z.literal('csv'), rowStart: position, rowEnd: position }),
    z.object({ kind: z.literal('text'), lineStart: position, lineEnd: position }),
    z.object({ kind: z.literal('image') }),
  ])
  .refine(
    (location) => {
      if (location.kind === 'csv') return location.rowStart <= location.rowEnd;
      if (location.kind === 'text') return location.lineStart <= location.lineEnd;
      return true;
    },
    { message: 'Location range must not end before it starts' },
  );
export type ChunkLocation = z.infer<typeof chunkLocationSchema>;

export const chunkSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  text: z.string(),
  location: chunkLocationSchema,
});
export type Chunk = z.infer<typeof chunkSchema>;
