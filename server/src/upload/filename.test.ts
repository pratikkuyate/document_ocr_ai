import { describe, expect, it } from 'vitest';
import { extensionOf, toDisplayName } from './filename';

describe('toDisplayName', () => {
  it.each([
    ['report.pdf', 'report.pdf'],
    ['../../etc/passwd', 'passwd'],
    ['C:\\Users\\me\\form.pdf', 'form.pdf'],
    ['line\r\nbreak\u0000.txt', 'linebreak.txt'],
    ['invoice\u202Efdp.txt', 'invoicefdp.txt'],
    ['résumé 日本.csv', 'résumé 日本.csv'],
    ['', 'unnamed file'],
    ['folder/', 'unnamed file'],
  ])('turns %j into %j', (original, expected) => {
    expect(toDisplayName(original)).toBe(expected);
  });

  it('shortens a long name but keeps its extension', () => {
    const name = toDisplayName(`${'a'.repeat(500)}.pdf`);
    expect(Array.from(name)).toHaveLength(200);
    expect(extensionOf(name)).toBe('pdf');
  });
});

describe('extensionOf', () => {
  it.each([
    ['a.PDF', 'pdf'],
    ['a.pdf.exe', 'exe'],
    ['noextension', ''],
    ['trailing.', ''],
  ])('reads %j as %j', (name, expected) => {
    expect(extensionOf(name)).toBe(expected);
  });
});
