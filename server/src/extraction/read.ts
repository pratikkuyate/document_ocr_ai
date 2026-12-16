import type { FileType } from '@workbench/shared';
import type { Config } from '../config';
import { extractorFor } from './registry';
import { ExtractionError, type Extraction } from './types';

export type ReadResult = { ok: true; extraction: Extraction } | { ok: false; error: string };

/** Reads a file. Never throws: a file that cannot be read gives a message for the user. */
export async function readFile(
  fileType: FileType,
  content: Buffer,
  config: Config,
): Promise<ReadResult> {
  try {
    const extraction = await extractorFor(fileType).extract(content, config);
    checkLength(extraction, config.maxDocumentCharacters);
    return { ok: true, extraction };
  } catch (error) {
    if (error instanceof ExtractionError) return { ok: false, error: error.message };
    console.error('Could not read a file:', error instanceof Error ? error.name : typeof error);
    return { ok: false, error: 'This file could not be read.' };
  }
}

function checkLength({ segments }: Extraction, maxCharacters: number): void {
  const characters = segments.reduce((sum, { text }) => sum + text.length, 0);
  if (characters <= maxCharacters) return;
  const format = (value: number) => value.toLocaleString('en-GB');
  throw new ExtractionError(
    'too_much_text',
    `This file has ${format(characters)} characters of text. The limit is ${format(maxCharacters)}.`,
  );
}
