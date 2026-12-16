import type { FileType } from '@workbench/shared';

/** "other" is for a file that the server has not checked yet. */
export type FileKind = FileType | 'other';

export const EXTENSION_LABELS: Readonly<Record<FileKind, string>> = {
  pdf: 'PDF',
  text: 'TXT',
  csv: 'CSV',
  image: 'IMG',
  other: 'FILE',
};

const KINDS: Readonly<Record<string, FileKind>> = {
  pdf: 'pdf',
  txt: 'text',
  csv: 'csv',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
};

/** A guess from the filename, only for the picture next to it. */
export function guessKind(filename: string): FileKind {
  return KINDS[filename.split('.').pop()?.toLowerCase() ?? ''] ?? 'other';
}
