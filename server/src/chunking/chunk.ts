import { randomUUID } from 'node:crypto';
import type { Chunk, ChunkLocation } from '@workbench/shared';
import type { Extraction, Segment } from '../extraction/types';

export const MAX_CHUNK_CHARACTERS = 2000;

/**
 * Groups the segments of one document into chunks. Neighbouring lines or rows
 * share a chunk, whose location covers all of them. PDF pages are never mixed.
 * No text is dropped: a segment that is too long becomes several chunks with
 * the same location.
 */
export function chunkDocument(
  documentId: string,
  extraction: Extraction,
  maxCharacters = MAX_CHUNK_CHARACTERS,
): Chunk[] {
  const groups: Segment[] = [];
  for (const segment of extraction.segments) {
    const previous = groups.at(-1);
    const merged = previous && merge(previous, segment);
    if (merged && merged.text.length <= maxCharacters) {
      groups[groups.length - 1] = merged;
    } else {
      for (const text of splitText(segment.text, maxCharacters)) {
        groups.push({ text, location: segment.location });
      }
    }
  }

  // A huge heading row would otherwise be repeated in every chunk.
  const context =
    extraction.context && extraction.context.length <= maxCharacters ? extraction.context : null;
  return groups.map(({ text, location }, index) => ({
    id: randomUUID(),
    documentId,
    text,
    // The first chunk already contains the heading row itself.
    context: index === 0 ? null : context,
    location,
  }));
}

/**
 * Joins two neighbours, or returns undefined when they must stay separate.
 * Skipped blank lines are put back, so that counting line breaks in a chunk
 * gives the line or row number in the document.
 */
function merge(a: Segment, b: Segment): Segment | undefined {
  const join = (gap: number, location: ChunkLocation): Segment => ({
    text: a.text + '\n'.repeat(gap) + b.text,
    location,
  });
  if (a.location.kind === 'text' && b.location.kind === 'text') {
    const { lineStart, lineEnd } = b.location;
    return join(lineStart - a.location.lineEnd, { ...a.location, lineEnd });
  }
  if (a.location.kind === 'csv' && b.location.kind === 'csv') {
    const { rowStart, rowEnd } = b.location;
    return join(rowStart - a.location.rowEnd, { ...a.location, rowEnd });
  }
  return undefined;
}

/** Splits at a line break if possible, then a sentence, then a space. */
function splitText(text: string, maxCharacters: number): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > maxCharacters) {
    const end = findBreak(rest, maxCharacters);
    pieces.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  pieces.push(rest);
  return pieces.map((piece) => piece.trim()).filter((piece) => piece !== '');
}

function findBreak(text: string, maxCharacters: number): number {
  const window = text.slice(0, maxCharacters);
  for (const separator of ['\n', '. ', ' ']) {
    const index = window.lastIndexOf(separator);
    // Ignore a break near the start, which would leave a tiny piece.
    if (index > maxCharacters / 2) return index + separator.length;
  }
  // Do not cut a character such as an emoji in half.
  const last = text.charCodeAt(maxCharacters - 1);
  return last >= 0xd800 && last <= 0xdbff ? maxCharacters - 1 : maxCharacters;
}
