import type { Analysis, Citation, Fact, Finding, FindingKind } from '@workbench/shared';

/** What the source window shows for a citation or a fact. */
export interface Source {
  filename: string;
  ocrConfidence: number | null;
  citation: Citation;
}

export function filenameOf(analysis: Analysis, documentId: string): string {
  return (
    analysis.documents.find((document) => document.documentId === documentId)?.filename ??
    'Unknown document'
  );
}

export function ocrConfidenceOf(analysis: Analysis, documentId: string): number | null {
  return (
    analysis.documents.find((document) => document.documentId === documentId)?.ocrConfidence ?? null
  );
}

/** The documents that could be analysed. These are the columns of the table. */
export function checkedDocuments(analysis: Analysis) {
  return analysis.documents.filter((document) => document.status === 'completed');
}

/** Documents that were analysed although some of their pages could not be read. */
export function partlyRead(analysis: Analysis) {
  return checkedDocuments(analysis).filter((document) => document.warning !== null);
}

export function factsFor(analysis: Analysis, documentId: string, field: string): Fact[] {
  return (
    analysis.documents
      .find((document) => document.documentId === documentId)
      ?.facts.filter((fact) => fact.field === field) ?? []
  );
}

export const FINDING_SECTIONS: readonly { kind: FindingKind; title: string; none: string }[] = [
  { kind: 'discrepancy', title: 'Discrepancies', none: 'No discrepancies were found.' },
  { kind: 'missing', title: 'Missing information', none: 'No missing information was found.' },
  { kind: 'insight', title: 'Insights', none: 'No other insights.' },
];

export function findingsOf(analysis: Analysis, kind: FindingKind): Finding[] {
  return analysis.findings.filter((finding) => finding.kind === kind);
}

export function describeOcr(confidence: number): string {
  return `Read by OCR, please check (${confidence}% confidence)`;
}

export const AGREEMENT_LABELS = {
  match: 'Match',
  different: 'Different',
  single: 'In one document',
  missing: 'Missing',
} as const;

export const PROVIDER_LABELS = {
  // Only in tests, and in results from before demo mode was removed.
  mock: 'Made with fixed rules, not a real AI',
  gemini: 'Made with Google Gemini. AI can be wrong, so check the sources.',
} as const;

export function describeRejected(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? '1 finding was left out because the extracted facts did not support it.'
    : `${count} findings were left out because the extracted facts did not support them.`;
}
