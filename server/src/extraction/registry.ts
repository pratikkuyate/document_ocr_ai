import type { FileType } from '@workbench/shared';
import { csvExtractor } from './csv';
import { pdfExtractor } from './pdf';
import { textExtractor } from './text';
import { ExtractionError, type Extractor } from './types';

/** Supporting a new file type means adding its extractor here. */
const extractors: Partial<Record<FileType, Extractor>> = {
  pdf: pdfExtractor,
  text: textExtractor,
  csv: csvExtractor,
};

export function extractorFor(fileType: FileType): Extractor {
  const extractor = extractors[fileType];
  if (!extractor) {
    throw new ExtractionError('unsupported_type', 'This file type cannot be read yet.');
  }
  return extractor;
}
