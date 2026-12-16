import PDFDocument from 'pdfkit';

/** Builds a small PDF with one page per item. An empty string makes a page without text. */
export function createPdf(
  pages: string[],
  options: PDFKit.PDFDocumentOptions = {},
): Promise<Buffer> {
  const pdf = new PDFDocument({ ...options, autoFirstPage: false });
  const done = new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    pdf.on('data', (part: Buffer) => parts.push(part));
    pdf.on('end', () => resolve(Buffer.concat(parts)));
    pdf.on('error', reject);
  });
  for (const text of pages) {
    pdf.addPage();
    if (text === '') pdf.rect(50, 50, 100, 100).fill();
    else pdf.text(text);
  }
  pdf.end();
  return done;
}
