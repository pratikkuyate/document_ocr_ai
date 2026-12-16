import type { FileType } from '@workbench/shared';
import { extensionOf } from './filename';

const TYPE_BY_EXTENSION = new Map<string, FileType>([
  ['pdf', 'pdf'],
  ['txt', 'text'],
  ['csv', 'csv'],
  ['png', 'image'],
  ['jpg', 'image'],
  ['jpeg', 'image'],
]);

const IMAGE_SIGNATURES = { png: '\x89PNG\r\n\x1a\n', jpeg: '\xff\xd8\xff' };

export type RejectionCode =
  | 'unsupported_type'
  | 'empty_file'
  | 'file_too_large'
  | 'content_mismatch'
  | 'unsupported_encoding';

export type ValidationResult =
  | { ok: true; fileType: FileType }
  | { ok: false; code: RejectionCode; message: string };

export interface ReceivedFile {
  filename: string;
  /** The real size, even when the content was discarded for being too large. */
  size: number;
  content: Buffer;
}

/** Checks the extension, the size, and that the content matches the extension. */
export function validateFile(file: ReceivedFile, maxFileSizeBytes: number): ValidationResult {
  const extension = extensionOf(file.filename);
  const fileType = TYPE_BY_EXTENSION.get(extension);
  if (!fileType) {
    return reject('unsupported_type', 'This file type is not supported. Use PDF, TXT, CSV, PNG or JPEG.');
  }
  if (file.size === 0) return reject('empty_file', 'This file is empty.');
  if (file.size > maxFileSizeBytes) {
    const limit = Number((maxFileSizeBytes / (1024 * 1024)).toFixed(2));
    return reject('file_too_large', `This file is larger than the ${limit} MB limit.`);
  }

  if (fileType === 'pdf') {
    return startsWith(file.content, '%PDF-')
      ? { ok: true, fileType }
      : reject('content_mismatch', 'This file is named .pdf, but its content is not a PDF.');
  }
  if (fileType === 'image') {
    const expected = extension === 'png' ? 'png' : 'jpeg';
    return startsWith(file.content, IMAGE_SIGNATURES[expected])
      ? { ok: true, fileType }
      : reject(
          'content_mismatch',
          `This file is named .${extension}, but its content is not a ${expected.toUpperCase()} image.`,
        );
  }
  return validateText(file.content, extension, fileType);
}

function validateText(content: Buffer, extension: string, fileType: FileType): ValidationResult {
  if (startsWith(content, '\xff\xfe') || startsWith(content, '\xfe\xff')) {
    return reject('unsupported_encoding', 'This file uses UTF-16 text. Save it as UTF-8.');
  }
  // Formats such as PDF can be mostly readable text, so check for them by name.
  // Other binary formats are caught by their control characters.
  if (startsWith(content, '%PDF-') || startsWith(content, '{\\rtf') || hasBinaryBytes(content)) {
    return reject(
      'content_mismatch',
      `This file is named .${extension}, but its content is not plain text.`,
    );
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    return reject('unsupported_encoding', 'This file is not UTF-8 text. Save it as UTF-8.');
  }
  if (text.trim() === '') return reject('empty_file', 'This file has no text in it.');
  return { ok: true, fileType };
}

const ALLOWED_CONTROL_BYTES = new Set([0x09, 0x0a, 0x0c, 0x0d]); // tab, LF, FF, CR

function hasBinaryBytes(content: Buffer): boolean {
  return content.some(
    (byte) => byte === 0x7f || (byte < 0x20 && !ALLOWED_CONTROL_BYTES.has(byte)),
  );
}

function startsWith(content: Buffer, signature: string): boolean {
  const bytes = Buffer.from(signature, 'latin1');
  return content.subarray(0, bytes.length).equals(bytes);
}

function reject(code: RejectionCode, message: string): ValidationResult {
  return { ok: false, code, message };
}
