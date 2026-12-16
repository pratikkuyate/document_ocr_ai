import type { Chunk, ChunkLocation } from '@workbench/shared';
import { describe, expect, it } from 'vitest';
import { checkQuote } from './quotes';

const chunk = (text: string, location: ChunkLocation): Chunk => ({
  id: 'c',
  documentId: 'd',
  text,
  context: 'Heading,Only in context',
  location,
});
const page = (text: string) => chunk(text, { kind: 'pdf', page: 2 });

describe('checkQuote', () => {
  it('marks an invented quote as unverified and points to the whole chunk', () => {
    const text = chunk('Company name: Real Ltd\nOther: x', { kind: 'text', lineStart: 1, lineEnd: 2 });
    expect(checkQuote(text, 'Company name: Invented Ltd', 'Invented Ltd')).toEqual({
      verified: false,
      location: { kind: 'text', lineStart: 1, lineEnd: 2 },
    });
  });

  it('needs the value to be inside the quote', () => {
    const text = page('Annual revenue: 5,000,000');
    expect(checkQuote(text, 'Annual revenue: 5,000,000', '5,000,000').verified).toBe(true);
    expect(checkQuote(text, 'Annual revenue: 5,000,000', '6,000,000').verified).toBe(false);
  });

  it.each([
    ['line breaks and spacing', 'Registered address:\n  14   Quayside Road', 'Registered address: 14 Quayside Road'],
    ['typographic quotes and dashes', 'O’Brien – “Ltd”', `O'Brien - "Ltd"`],
    ['accents stored in two ways', 'Café Ltd', 'Café Ltd'],
    ['invisible characters', 'Blue­fern​ Ltd', 'Bluefern Ltd'],
  ])('ignores differences in %s', (_name, text, quote) => {
    expect(checkQuote(page(text), quote, quote).verified).toBe(true);
  });

  it.each([
    ['part of a number', 'Revenue: 5,000,000', 'Revenue: 5,000'],
    ['part of a decimal', 'Rate: 5.25', 'Rate: 5'],
    ['part of a word', 'Name: Bluefern', 'Name: Blue'],
    ['different capitals', 'Name: BLUEFERN', 'Name: Bluefern'],
    ['text that is only in the context', 'a,b', 'Only in context'],
    ['nothing but spaces', 'a b', '   '],
  ])('does not accept %s', (_name, text, quote) => {
    expect(checkQuote(page(text), quote, quote).verified).toBe(false);
  });

  it('accepts a number in a CSV row, although commas surround it', () => {
    const csv = chunk('2024,352000,7', { kind: 'csv', rowStart: 4, rowEnd: 4 });
    expect(checkQuote(csv, '2024,352000,7', '352000').verified).toBe(true);
  });

  it('finds the exact line', () => {
    const text = chunk('one\n\nthree\nfour', { kind: 'text', lineStart: 10, lineEnd: 13 });
    expect(checkQuote(text, 'three', 'three').location).toEqual({
      kind: 'text',
      lineStart: 12,
      lineEnd: 12,
    });
    expect(checkQuote(text, 'three four', 'four').location).toMatchObject({
      lineStart: 12,
      lineEnd: 13,
    });
  });

  it('finds the exact row, counting a cell with a line break as one row', () => {
    const csv = chunk('a,b\n"two\nlines",1\nlast,2', { kind: 'csv', rowStart: 5, rowEnd: 7 });
    expect(checkQuote(csv, 'last,2', 'last').location).toEqual({
      kind: 'csv',
      rowStart: 7,
      rowEnd: 7,
    });
  });
});
