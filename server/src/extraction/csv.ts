import { CsvError, parse } from 'csv-parse/sync';
import { z } from 'zod';
import { decodeText } from './text';
import { ExtractionError, type Extractor } from './types';

const recordsSchema = z.array(z.object({ raw: z.string(), record: z.array(z.string()) }));

/** Splits CSV text into rows. Throws CsvError if the quotation marks are broken. */
export function parseRows(text: string): { raw: string; cells: string[] }[] {
  const options = {
    delimiter: detectDelimiter(text),
    raw: true,
    // Totals and notes often have fewer cells than the header, so allow that.
    relax_column_count: true,
  };
  return recordsSchema
    .parse(parse(text, options))
    .map(({ raw, record }) => ({ raw: raw.replace(/[\r\n]+$/, ''), cells: record }));
}

const DELIMITERS = [',', ';', '\t'];

/** The separator used most in the first line. Spreadsheets in some countries use ";". */
function detectDelimiter(text: string): string {
  const firstLine = text.trimStart().split(/\r\n|\n|\r/, 1)[0] ?? '';
  const count = (delimiter: string) => firstLine.split(delimiter).length;
  return DELIMITERS.reduce((best, next) => (count(next) > count(best) ? next : best));
}

/**
 * Keeps each row exactly as written. Rows are counted as a spreadsheet shows
 * them: from 1, including the header and blank rows, with a quoted cell that
 * spans several lines counting as one row.
 */
export const csvExtractor: Extractor = {
  async extract(content) {
    const text = decodeText(content);
    let rows: { raw: string }[];
    try {
      rows = parseRows(text);
    } catch (error) {
      if (!(error instanceof CsvError)) throw error;
      const line = /\bat line (\d+)/.exec(error.message)?.[1];
      throw new ExtractionError(
        'corrupt_file',
        `This CSV file could not be read${line ? `. Check the quotation marks near line ${line}` : ''}.`,
      );
    }

    const segments = rows
      .map((row, index) => ({
        text: row.raw,
        location: { kind: 'csv' as const, rowStart: index + 1, rowEnd: index + 1 },
      }))
      .filter((segment) => segment.text.trim() !== '');
    return {
      segments,
      context: segments[0]?.text ?? null,
      warning: null,
      ocrConfidence: null,
    };
  },
};
