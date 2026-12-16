/**
 * Creates the PDF and image samples. Run with: npm run samples
 * The text and CSV samples are plain files and are edited by hand.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';

type Section = { heading: string; lines: [label: string, value: string][] };

const pages: Section[][] = [
  [
    {
      heading: 'Company details',
      lines: [
        ['Application reference', 'APP-2025-0417'],
        ['Company name', 'Bluefern Harbour Trading Ltd'],
        ['Registered address', '14 Quayside Road, Port Ellery, PE4 2QT'],
        ['Contact person', 'Rowan Tallis'],
      ],
    },
    {
      heading: 'Trade licence details',
      lines: [
        ['Licence number', 'TL-482913'],
        ['Licence issue date', '12 March 2024'],
      ],
    },
  ],
  [
    {
      heading: 'Financial details',
      lines: [
        ['Financial year', '2024'],
        ['Annual revenue (USD)', '5,000,000'],
        ['Share capital (USD)', '1,000,000'],
        ['Number of employees', '42'],
      ],
    },
  ],
];

function createApplicationForm(): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: 56,
    autoFirstPage: false,
    // A fixed date keeps the file identical every time it is generated.
    info: {
      Title: 'Business Account Application',
      CreationDate: new Date('2025-01-15T09:00:00Z'),
    },
  });

  const done = new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    pdf.on('data', (part: Buffer) => parts.push(part));
    pdf.on('end', () => resolve(Buffer.concat(parts)));
    pdf.on('error', reject);
  });

  pages.forEach((sections, index) => {
    pdf.addPage();
    pdf.font('Helvetica-Bold').fontSize(18).text('Business Account Application');
    pdf.font('Helvetica').fontSize(10).text(`Page ${index + 1} of ${pages.length}`);
    for (const { heading, lines } of sections) {
      pdf.moveDown(1.5).font('Helvetica-Bold').fontSize(13).text(heading);
      pdf.moveDown(0.5).font('Helvetica').fontSize(11);
      for (const [label, value] of lines) {
        pdf.text(`${label}: ${value}`, { paragraphGap: 6 });
      }
    }
  });
  pdf.end();
  return done;
}

/** Has a valid PDF signature but no readable structure, so it fails when parsed. */
function createCorruptPdf(): Buffer {
  return Buffer.from('%PDF-1.7\nThis file is damaged on purpose. It has no pages.\n', 'utf8');
}

const billLines = [
  'Company name: Bluefern Harbour Trading Ltd',
  'Registered address: 14 Quayside Road, Port Ellery, PE4 2QT',
  'Account number: UB-20931',
  'Bill date: 5 April 2024',
  'Amount due (USD): 1,284.50',
];

/** A picture of a bill. Its text can only be read with OCR. */
function createUtilityBill(): Promise<Buffer> {
  const lines = billLines.map((line, index) => `<text x="60" y="${190 + index * 56}">${line}</text>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="520" font-family="Arial" font-size="26">
    <rect width="100%" height="100%" fill="white"/>
    <text x="60" y="90" font-size="40" font-weight="bold">Ellery Water Utility Bill</text>
    ${lines.join('\n    ')}
  </svg>`;
  return sharp(Buffer.from(svg)).grayscale().png({ compressionLevel: 9 }).toBuffer();
}

function samplePath(name: string): string {
  return fileURLToPath(new URL(name, import.meta.url));
}

await writeFile(samplePath('application-form.pdf'), await createApplicationForm());
await writeFile(samplePath('corrupt.pdf'), createCorruptPdf());
await writeFile(samplePath('utility-bill.png'), await createUtilityBill());
