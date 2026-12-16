import { readFile } from 'node:fs/promises';
import { extractText, getDocumentProxy } from 'unpdf';
import { beforeAll, describe, expect, it } from 'vitest';

function read(name: string): Promise<Buffer> {
  return readFile(new URL(name, import.meta.url));
}

let pages: string[];
let licence: string[];
let rows: string[][];
let expected: string;

beforeAll(async () => {
  const pdf = await getDocumentProxy(new Uint8Array(await read('application-form.pdf')));
  pages = (await extractText(pdf, { mergePages: false })).text;
  licence = (await read('trade-licence.txt')).toString('utf8').split(/\r?\n/);
  // No sample cell contains a comma or a quote, so a plain split is enough here.
  rows = (await read('revenue-2024.csv')).toString('utf8').trim().split(/\r?\n/).map((r) => r.split(','));
  expected = (await read('EXPECTED.md')).toString('utf8');
});

describe('sample documents match EXPECTED.md', () => {
  it.each([
    [1, 'Company name: ', 'Bluefern Harbour Trading Ltd'],
    [1, 'Registered address: ', '14 Quayside Road, Port Ellery, PE4 2QT'],
    [1, 'Licence number: ', 'TL-482913'],
    [1, 'Licence issue date: ', '12 March 2024'],
    [2, 'Annual revenue (USD): ', '5,000,000'],
    [2, 'Share capital (USD): ', '1,000,000'],
  ])('application form page %i has "%s%s"', (page, label, value) => {
    expect(pages).toHaveLength(2);
    expect(pages[page - 1]).toContain(label + value);
    expect(expected).toContain(`${value} (page ${page})`);
  });

  it.each([
    [4, 'Licence number: ', 'TL-482913'],
    [5, 'Licence issue date: ', '2024-03-12'],
    [9, 'Company name: ', 'Bluefern Harbour General Trading Ltd'],
    [10, 'Registered address: ', '41 Quayside Road, Port Ellery, PE4 2QT'],
    [11, 'Share capital (USD): ', '1000000'],
  ])('trade licence line %i has "%s%s"', (line, label, value) => {
    expect(licence[line - 1]).toBe(label + value);
    expect(expected).toContain(`${value} (line ${line})`);
  });

  it('revenue sheet has one company name and a total that matches its months', () => {
    expect(rows).toHaveLength(14);
    expect(new Set(rows.slice(1).map((row) => row[0]))).toEqual(
      new Set(['Bluefern Harbour Trading Ltd']),
    );
    expect(rows[13]?.slice(1)).toEqual(['Annual revenue', '4650000']);
    const sum = rows.slice(1, 13).reduce((total, row) => total + Number(row[2]), 0);
    expect(sum).toBe(4650000);
    expect(expected).toContain('Bluefern Harbour Trading Ltd (rows 2-14)');
    expect(expected).toContain('4650000 (row 14)');
  });

  it('no document mentions an expiry date', () => {
    const everything = [...pages, ...licence, ...rows.flat()].join('\n');
    expect(everything).not.toMatch(/expir|valid (until|to)|renew/i);
  });

  it('the corrupt PDF has a PDF signature but cannot be opened', async () => {
    const corrupt = await read('corrupt.pdf');
    expect(corrupt.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(getDocumentProxy(new Uint8Array(corrupt))).rejects.toThrow();
  });
});
