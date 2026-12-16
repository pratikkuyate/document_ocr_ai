import { describe, expect, it } from 'vitest';
import type { Segment } from '../extraction/types';
import { chunkDocument } from './chunk';

const line = (number: number, text: string): Segment => ({
  text,
  location: { kind: 'text', lineStart: number, lineEnd: number },
});
const row = (number: number, text: string): Segment => ({
  text,
  location: { kind: 'csv', rowStart: number, rowEnd: number },
});
const page = (number: number, text: string): Segment => ({
  text,
  location: { kind: 'pdf', page: number },
});

function chunk(segments: Segment[], maxCharacters: number, context: string | null = null) {
  return chunkDocument('doc-1', { segments, context, warning: null, ocrConfidence: null }, maxCharacters);
}

describe('chunkDocument', () => {
  it('joins neighbouring lines up to the limit, keeping blank lines between them', () => {
    const chunks = chunk([line(1, 'aaaa'), line(3, 'bbbb'), line(4, 'cccc')], 10);
    expect(chunks.map(({ text, location }) => [text, location])).toEqual([
      ['aaaa\n\nbbbb', { kind: 'text', lineStart: 1, lineEnd: 3 }],
      ['cccc', { kind: 'text', lineStart: 4, lineEnd: 4 }],
    ]);
  });

  it('gives every chunk the document id and its own id', () => {
    const chunks = chunk([line(1, 'aaaa'), line(2, 'bbbb'), line(3, 'cccc')], 4);
    expect(chunks.map((c) => c.documentId)).toEqual(['doc-1', 'doc-1', 'doc-1']);
    expect(new Set(chunks.map((c) => c.id)).size).toBe(3);
  });

  it('never mixes PDF pages, even when they are short', () => {
    const chunks = chunk([page(1, 'a'), page(2, 'b')], 100);
    expect(chunks.map((c) => c.location)).toEqual([
      { kind: 'pdf', page: 1 },
      { kind: 'pdf', page: 2 },
    ]);
  });

  it('repeats the CSV heading row as context, except where it is already the text', () => {
    const chunks = chunk([row(1, 'a,b'), row(2, '1,2'), row(3, '3,4')], 7, 'a,b');
    expect(chunks.map(({ text, context, location }) => ({ text, context, location }))).toEqual([
      { text: 'a,b\n1,2', context: null, location: { kind: 'csv', rowStart: 1, rowEnd: 2 } },
      { text: '3,4', context: 'a,b', location: { kind: 'csv', rowStart: 3, rowEnd: 3 } },
    ]);
  });

  it('splits a long page without losing words, keeping the page number', () => {
    const words = Array.from({ length: 400 }, (_, i) => `word${i}`);
    const text = words.map((word, i) => word + (i % 10 === 9 ? '.\n' : ' ')).join('');
    const chunks = chunk([page(7, text)], 200);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.text.length <= 200)).toBe(true);
    expect(chunks.every((c) => c.location.kind === 'pdf' && c.location.page === 7)).toBe(true);
    expect(chunks.flatMap((c) => c.text.split(/\s+/))).toEqual(text.trim().split(/\s+/));
  });

  it('splits text without spaces, and never inside a character', () => {
    const text = `${'a'.repeat(9)}${'😀'.repeat(20)}`;
    const chunks = chunk([line(1, text)], 10);
    expect(chunks.map((c) => c.text).join('')).toBe(text);
    expect(chunks.every((c) => c.text.isWellFormed())).toBe(true);
  });

  it('returns nothing for a document without text', () => {
    expect(chunk([], 10)).toEqual([]);
  });
});
