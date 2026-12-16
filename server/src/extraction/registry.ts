import type { FileType } from '@workbench/shared';
import { csvExtractor } from './csv';
import { imageExtractor } from './image';
import { pdfExtractor } from './pdf';
import { textExtractor } from './text';
import type { Extractor } from './types';

/** Supporting a new file type means adding its extractor here. */
export const extractors: Readonly<Record<FileType, Extractor>> = {
  pdf: pdfExtractor,
  text: textExtractor,
  csv: csvExtractor,
  image: imageExtractor,
};
