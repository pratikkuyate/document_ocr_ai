import type { ChunkLocation } from '@workbench/shared';

/** The smallest piece of a document with its own location: a page, line or row. */
export interface Segment {
  text: string;
  location: ChunkLocation;
}

export interface Extraction {
  /** In reading order. Segments without any text are left out. */
  segments: Segment[];
  /** Text that later segments need to make sense, such as CSV column names. */
  context: string | null;
  /** Something the user should know although the file could be read. */
  warning: string | null;
  /** 0 to 100 when the text was read from an image, otherwise null. */
  ocrConfidence: number | null;
}

export interface ExtractionLimits {
  maxPdfPages: number;
  maxImageMegapixels: number;
}

export interface Extractor {
  extract(content: Buffer, limits: ExtractionLimits): Promise<Extraction>;
}

export type ExtractionErrorCode =
  | 'corrupt_file'
  | 'password_protected'
  | 'too_many_pages'
  | 'too_much_text'
  | 'no_text'
  | 'image_too_large'
  | 'timeout';

/** A file that cannot be read. The message is safe to show to users. */
export class ExtractionError extends Error {
  constructor(
    readonly code: ExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ExtractionError';
  }
}
