import { z } from 'zod';
import { providerNameSchema } from './provider';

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

/** For example "page 2", "line 9" or "rows 2-14". */
export function formatLocation(location: ChunkLocation): string {
  const range = (name: string, start: number, end: number) =>
    start === end ? `${name} ${start}` : `${name}s ${start}-${end}`;
  switch (location.kind) {
    case 'pdf':
      return `page ${location.page}`;
    case 'csv':
      return range('row', location.rowStart, location.rowEnd);
    case 'text':
      return range('line', location.lineStart, location.lineEnd);
    case 'image':
      return 'image';
  }
}

export const chunkSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  /** Exactly as written in the document. Quotes are checked against this. */
  text: z.string(),
  /**
   * Text from elsewhere in the same document that is needed to understand this
   * chunk, such as CSV column names. It is outside the location, so it must not
   * be quoted.
   */
  context: z.string().nullable(),
  location: chunkLocationSchema,
});
export type Chunk = z.infer<typeof chunkSchema>;

/** ready: the text was read. failed: it could not be read, see error. */
export const documentStatusSchema = z.enum(['ready', 'failed']);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/**
 * How sure the text recognition was, from 0 to 100, or null when the text did
 * not come from an image. A high score does not mean there are no mistakes.
 */
export const ocrConfidenceSchema = z.number().min(0).max(100).nullable();

export const documentSchema = z.object({
  id: z.string().min(1),
  /** The name the user gave the file. Only for display. */
  filename: z.string().min(1),
  fileType: fileTypeSchema,
  sizeBytes: z.number().int().positive(),
  status: documentStatusSchema,
  error: z.string().nullable(),
  /** For example, pages without readable text that were left out. */
  warning: z.string().nullable(),
  ocrConfidence: ocrConfidenceSchema,
  createdAt: z.iso.datetime(),
});
export type Document = z.infer<typeof documentSchema>;

export const limitsSchema = z.object({
  maxFileSizeBytes: z.number().positive(),
  maxFilesPerUpload: z.number().int().positive(),
  retentionHours: z.number().int().positive(),
});
export type Limits = z.infer<typeof limitsSchema>;

export const documentListResponseSchema = z.object({
  documents: z.array(documentSchema),
  limits: limitsSchema,
  /** The ones this server can use. */
  providers: z.array(providerNameSchema),
});
export type DocumentListResponse = z.infer<typeof documentListResponseSchema>;

/** One result per uploaded file, in upload order. A rejected file is not stored. */
export const uploadResultSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('stored'), document: documentSchema }),
  z.object({
    outcome: z.literal('rejected'),
    filename: z.string().min(1),
    error: z.object({ code: z.string(), message: z.string() }),
  }),
]);
export type UploadResult = z.infer<typeof uploadResultSchema>;

export const uploadResponseSchema = z.object({ results: z.array(uploadResultSchema) });
export type UploadResponse = z.infer<typeof uploadResponseSchema>;
