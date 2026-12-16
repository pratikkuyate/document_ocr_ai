import type { Analysis, Document, Fact } from '@workbench/shared';

export function createDocument(id: string, overrides: Partial<Document> = {}): Document {
  return {
    id,
    filename: `${id}.txt`,
    fileType: 'text',
    sizeBytes: 10,
    status: 'ready',
    error: null,
    warning: null,
    ocrConfidence: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createFact(documentId: string, value: string, overrides: Partial<Fact> = {}): Fact {
  return {
    field: 'company_name',
    label: 'Company name',
    value,
    category: 'company',
    documentId,
    chunkId: `${documentId}-chunk`,
    quote: `Company name: ${value}`,
    location: { kind: 'text', lineStart: 3, lineEnd: 3 },
    verified: true,
    ...overrides,
  };
}

/** Two documents that disagree on a name, a third that failed, and an unverified fact. */
export function createAnalysis(overrides: Partial<Analysis> = {}): Analysis {
  const first = createFact('a', 'Acme Ltd');
  const second = createFact('b', 'Other Ltd', { verified: false });
  const completed = { status: 'completed' as const, error: null, warning: null, ocrConfidence: null, facts: [] };
  return {
    id: '3f0e8a52-7c0f-4f0e-9d3b-0d2f6a1b9c11',
    instruction: 'Compare the names',
    provider: 'gemini',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    error: null,
    documents: [
      { ...completed, documentId: 'a', filename: 'a.txt', facts: [first] },
      { ...completed, documentId: 'b', filename: 'b.txt', facts: [second] },
      { ...completed, documentId: 'c', filename: 'c.pdf', status: 'failed', error: 'It is damaged.' },
    ],
    comparison: [
      { field: 'company_name', label: 'Company name', agreement: 'different' },
      { field: 'licence_number', label: 'Licence number', agreement: 'missing' },
    ],
    summary: 'The names differ.',
    findings: [
      {
        kind: 'discrepancy',
        field: 'company_name',
        summary: 'Two names are used.',
        citations: [first, second].map(({ documentId, chunkId, quote, location, verified }) => ({
          documentId,
          chunkId,
          quote,
          location,
          verified,
        })),
        checkedDocumentIds: ['a', 'b'],
      },
      {
        kind: 'missing',
        field: 'licence_number',
        summary: 'No licence number was found.',
        citations: [],
        checkedDocumentIds: ['a', 'b'],
      },
    ],
    rejectedFindings: 1,
    ...overrides,
  };
}
