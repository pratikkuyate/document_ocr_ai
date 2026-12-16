import type { Chunk, ChunkLocation } from '@workbench/shared';

interface Normalised {
  text: string;
  /** For each character of text, its position in the original. */
  positions: number[];
}

const REPLACEMENTS: readonly [RegExp, string][] = [
  [/[‘’‚‛′]/u, "'"],
  [/[“”„‟″]/u, '"'],
  [/[‐‑‒–—―−]/u, '-'],
];

/**
 * Removes differences that do not change the meaning of a quote: spacing, line
 * breaks, invisible characters, and typographic quotes and dashes. Letters,
 * digits, capitals and punctuation must still be the same.
 */
function normalise(original: string): Normalised {
  let text = '';
  const positions: number[] = [];
  let position = 0;
  let spacePending = false;
  for (const character of original) {
    if (/\s/u.test(character)) {
      spacePending = text !== '';
    } else if (!/\p{Cf}/u.test(character)) {
      const replacement = REPLACEMENTS.find(([pattern]) => pattern.test(character))?.[1];
      const added = (spacePending ? ' ' : '') + (replacement ?? character.normalize('NFKD'));
      text += added;
      for (let i = 0; i < added.length; i += 1) positions.push(position);
      spacePending = false;
    }
    position += character.length;
  }
  return { text, positions };
}

/**
 * Finds text that stands on its own. "5,000" is not found in "15,000" or
 * "5,000,000", so a cut-off number never counts as a match.
 */
function findWhole(text: string, wanted: string): number {
  if (wanted === '') return -1;
  for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
    const before = text.slice(0, at);
    const after = text.slice(at + wanted.length);
    if (!continues(before, wanted) && !continues(wanted, after)) return at;
  }
  return -1;
}

/** True when a word or number runs on across the boundary between two texts. */
function continues(left: string, right: string): boolean {
  if (/[\p{L}\p{N}]$/u.test(left) && /^[\p{L}\p{N}]/u.test(right)) return true;
  const insideDecimal =
    (/\d$/.test(left) && /^\.\d/.test(right)) || (/\d\.$/.test(left) && /^\d/.test(right));
  const insideThousands =
    (/(^|\D)\d{1,3}(,\d{3})*$/.test(left) && /^,\d{3}(?!\d)/.test(right)) ||
    (/(^|\D)\d{1,3}(,\d{3})*,$/.test(left) && /^\d{3}(?!\d)/.test(right));
  return insideDecimal || insideThousands;
}

export interface QuoteCheck {
  /** The quote is in the chunk, and the value is inside the quote. */
  verified: boolean;
  /** Where the quote is, or the whole chunk when it was not found. */
  location: ChunkLocation;
}

/** Many facts quote the same chunk, so its text is prepared only once. */
const preparedChunks = new WeakMap<Chunk, Normalised>();

function prepare(chunk: Chunk): Normalised {
  const prepared = preparedChunks.get(chunk) ?? normalise(chunk.text);
  preparedChunks.set(chunk, prepared);
  return prepared;
}

export function checkQuote(chunk: Chunk, quote: string, value: string): QuoteCheck {
  const source = prepare(chunk);
  const wanted = normalise(quote).text;
  const at = findWhole(source.text, wanted);
  if (at === -1) return { verified: false, location: chunk.location };

  const start = source.positions[at] ?? 0;
  const end = source.positions[at + wanted.length - 1] ?? start;
  return {
    verified: findWhole(wanted, normalise(value).text) !== -1,
    location: narrow(chunk, start, end),
  };
}

/** Works out the exact lines or rows between two positions in a chunk. */
function narrow({ text, location }: Chunk, start: number, end: number): ChunkLocation {
  if (location.kind === 'text') {
    const line = (position: number) =>
      Math.min(location.lineStart + countLineBreaks(text.slice(0, position)), location.lineEnd);
    return { kind: 'text', lineStart: line(start), lineEnd: line(end) };
  }
  if (location.kind === 'csv') {
    const row = (position: number) =>
      // A line break inside a quoted cell does not start a new row.
      Math.min(
        location.rowStart + countLineBreaks(withoutQuotedText(text.slice(0, position))),
        location.rowEnd,
      );
    return { kind: 'csv', rowStart: row(start), rowEnd: row(end) };
  }
  return location;
}

function countLineBreaks(text: string): number {
  return text.split('\n').length - 1;
}

function withoutQuotedText(text: string): string {
  return text
    .split('"')
    .filter((_part, index) => index % 2 === 0)
    .join('');
}
