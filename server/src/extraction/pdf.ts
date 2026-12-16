import { extractText, getDocumentProxy } from 'unpdf';
import { ExtractionError, type Extractor } from './types';

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;

export const pdfExtractor: Extractor = {
  async extract(content, { maxPdfPages }) {
    const pdf = await open(content);
    try {
      if (pdf.numPages > maxPdfPages) {
        throw new ExtractionError(
          'too_many_pages',
          `This PDF has ${pdf.numPages} pages. The limit is ${maxPdfPages}.`,
        );
      }

      const pages = await readPages(pdf);
      const segments = pages
        .map((text, index) => ({ text, location: { kind: 'pdf' as const, page: index + 1 } }))
        .filter((segment) => segment.text.trim() !== '');
      if (segments.length === 0) {
        throw new ExtractionError(
          'no_text',
          'This PDF has no readable text. It may be a scan. Upload its pages as PNG or JPEG instead.',
        );
      }
      const emptyPages = pages.flatMap((text, index) => (text.trim() === '' ? [index + 1] : []));
      return {
        segments,
        context: null,
        warning: describeEmptyPages(emptyPages),
        ocrConfidence: null,
      };
    } finally {
      await pdf.loadingTask.destroy();
    }
  },
};

async function open(content: Buffer): Promise<PdfDocument> {
  try {
    // A copy, because the library takes ownership of the bytes it is given.
    // verbosity 0 stops it from logging details of the document.
    return await getDocumentProxy(new Uint8Array(content), { verbosity: 0 });
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new ExtractionError(
        'password_protected',
        'This PDF is password protected. Remove the password and upload it again.',
      );
    }
    throw corrupt();
  }
}

async function readPages(pdf: PdfDocument): Promise<string[]> {
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    // Postgres cannot store the NUL characters that some PDFs contain.
    return text.map((page) => page.replaceAll('\u0000', ''));
  } catch {
    throw corrupt();
  }
}

function corrupt(): ExtractionError {
  return new ExtractionError('corrupt_file', 'This PDF is damaged and could not be opened.');
}

function describeEmptyPages(pages: number[]): string | null {
  if (pages.length === 0) return null;
  return pages.length === 1
    ? `Page ${pages[0]} has no readable text and is not included. It may be blank or a scan.`
    : `Pages ${pages.join(', ')} have no readable text and are not included. They may be blank or scans.`;
}
