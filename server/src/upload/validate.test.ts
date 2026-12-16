import { describe, expect, it } from 'vitest';
import { validateFile } from './validate';

const LIMIT = 1024 * 1024;
const PDF = Buffer.from('%PDF-1.7\n...');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

function check(filename: string, content: Buffer | string, size?: number) {
  const buffer = Buffer.from(content);
  return validateFile({ filename, content: buffer, size: size ?? buffer.length }, LIMIT);
}

describe('validateFile', () => {
  it('accepts supported files', () => {
    expect(check('a.pdf', PDF)).toEqual({ ok: true, fileType: 'pdf' });
    expect(check('A.TXT', 'Company name: Café\r\n\tLtd')).toEqual({ ok: true, fileType: 'text' });
    expect(check('a.csv', '\ufeffname,value\nx,1')).toEqual({ ok: true, fileType: 'csv' });
  });

  it.each([
    ['text named .pdf', 'a.pdf', 'just some text', 'content_mismatch'],
    ['PNG named .pdf', 'a.pdf', PNG, 'content_mismatch'],
    ['PDF named .txt', 'a.txt', PDF, 'content_mismatch'],
    ['PNG named .csv', 'a.csv', PNG, 'content_mismatch'],
    ['ZIP named .txt', 'a.txt', ZIP, 'content_mismatch'],
    ['RTF named .txt', 'a.txt', '{\\rtf1 hello}', 'content_mismatch'],
    ['unsupported type', 'a.exe', 'MZ', 'unsupported_type'],
    ['no extension', 'a', 'text', 'unsupported_type'],
    ['object property name as type', 'a.constructor', 'text', 'unsupported_type'],
    ['empty file', 'a.txt', '', 'empty_file'],
    ['only spaces', 'a.csv', ' \n ', 'empty_file'],
    ['UTF-16 text', 'a.txt', Buffer.from('\ufeffhello', 'utf16le'), 'unsupported_encoding'],
    ['Latin-1 text', 'a.txt', Buffer.from('Café Ltd', 'latin1'), 'unsupported_encoding'],
  ])('rejects %s', (_name, filename, content, code) => {
    expect(check(filename, content)).toMatchObject({ ok: false, code });
  });

  it('allows exactly the size limit and rejects one byte more', () => {
    expect(check('a.txt', Buffer.alloc(LIMIT, 'a')).ok).toBe(true);
    expect(check('a.txt', '', LIMIT + 1)).toEqual({
      ok: false,
      code: 'file_too_large',
      message: 'This file is larger than the 1 MB limit.',
    });
  });
});
