import type { FileType } from '@workbench/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config';
import { createPdf } from '../test/pdf';
import { readFile } from './read';
import type { Extraction } from './types';

const config = { ...loadConfig({}), maxPdfPages: 3, maxDocumentCharacters: 1000 };

async function read(fileType: FileType, content: Buffer | string): Promise<Extraction> {
  const result = await readFile(fileType, Buffer.from(content), config);
  if (!result.ok) throw new Error(result.error);
  return result.extraction;
}

async function readError(fileType: FileType, content: Buffer | string): Promise<string> {
  const result = await readFile(fileType, Buffer.from(content), config);
  if (result.ok) throw new Error('Expected the file to fail');
  return result.error;
}

afterEach(() => vi.restoreAllMocks());

describe('PDF', () => {
  it('gives each page its own segment and reports pages without text', async () => {
    const pdf = await createPdf(['First page', '', 'Third page']);
    expect(await read('pdf', pdf)).toEqual({
      segments: [
        { text: 'First page', location: { kind: 'pdf', page: 1 } },
        { text: 'Third page', location: { kind: 'pdf', page: 3 } },
      ],
      context: null,
      warning: 'Page 2 has no readable text and is not included. It may be blank or a scan.',
    });
  });

  it('does not change the content it was given', async () => {
    const pdf = await createPdf(['Text']);
    const before = Buffer.from(pdf);
    await readFile('pdf', pdf, config);
    expect(pdf.equals(before)).toBe(true);
  });

  it.each([
    ['a password', () => createPdf(['Text'], { userPassword: 'pw' }), /password protected/],
    ['only scanned pages', () => createPdf(['', '']), /no readable text.*scan/],
    ['too many pages', () => createPdf(['1', '2', '3', '4']), /has 4 pages. The limit is 3/],
    ['no structure', async () => Buffer.from('%PDF-1.7\njunk'), /damaged/],
    ['a missing end', async () => (await createPdf(['Text'])).subarray(0, 400), /damaged/],
  ])('explains a PDF with %s', async (_name, create, message) => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    expect(await readError('pdf', await create())).toMatch(message);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('text', () => {
  it('counts lines from 1, including blank ones, for every line ending', async () => {
    const { segments } = await read('text', '﻿one\r\n\r\n  three\rfour\n');
    expect(segments).toEqual([
      { text: 'one', location: { kind: 'text', lineStart: 1, lineEnd: 1 } },
      { text: '  three', location: { kind: 'text', lineStart: 3, lineEnd: 3 } },
      { text: 'four', location: { kind: 'text', lineStart: 4, lineEnd: 4 } },
    ]);
  });
});

describe('CSV', () => {
  const rows = ({ segments }: Extraction) =>
    segments.map(({ text, location }) => [location.kind === 'csv' && location.rowStart, text]);

  it('keeps rows as written and counts them like a spreadsheet', async () => {
    const result = await read('csv', 'name,total\r\n\r\n"Two\nlines","1,000"\r\nshort\r\n');
    expect(rows(result)).toEqual([
      [1, 'name,total'],
      [3, '"Two\nlines","1,000"'],
      [4, 'short'],
    ]);
    expect(result.context).toBe('name,total');
  });

  it.each([';', '\t'])('reads files separated by %j', async (separator) => {
    const result = await read('csv', `a${separator}b\n"x, y"${separator}"1\n2"`);
    expect(rows(result)).toEqual([
      [1, `a${separator}b`],
      [2, `"x, y"${separator}"1\n2"`],
    ]);
  });

  it('explains a file with broken quotation marks', async () => {
    expect(await readError('csv', 'a,b\n"never closed,1')).toBe(
      'This CSV file could not be read. Check the quotation marks near line 2.',
    );
  });
});

describe('any file', () => {
  it('is refused when it has too much text, never cut short', async () => {
    expect(await readError('text', 'a'.repeat(1001))).toBe(
      'This file has 1,001 characters of text. The limit is 1,000.',
    );
    expect((await read('text', 'a'.repeat(1000))).segments[0]?.text).toHaveLength(1000);
  });

  it('gives an error when no extractor exists for its type', async () => {
    expect(await readError('image', 'x')).toMatch(/cannot be read yet/);
  });
});
