import { describe, expect, it } from 'vitest';
import {
  chunkLocationSchema,
  createAnalysisRequestSchema,
  fieldNameSchema,
  findingSchema,
  formatLocation,
  toStorableText,
  PREFERRED_FIELDS,
} from './index';

const citation = {
  documentId: 'doc-1',
  chunkId: 'chunk-1',
  quote: 'Company name: Example',
  location: { kind: 'pdf', page: 1 },
  verified: true,
};

describe('findingSchema', () => {
  it('accepts a missing finding with no citations when it lists the documents checked', () => {
    const finding = {
      kind: 'missing',
      field: 'licence_expiry_date',
      summary: 'No licence expiry date was found',
      citations: [],
      checkedDocumentIds: ['doc-1', 'doc-2'],
    };
    expect(findingSchema.safeParse(finding).success).toBe(true);
  });

  it('rejects a missing finding that does not list the documents checked', () => {
    const finding = {
      kind: 'missing',
      field: null,
      summary: 'x',
      citations: [],
      checkedDocumentIds: [],
    };
    expect(findingSchema.safeParse(finding).success).toBe(false);
  });

  it.each(['discrepancy', 'insight'])('rejects a %s finding with no citations', (kind) => {
    const finding = {
      kind,
      field: null,
      summary: 'x',
      citations: [],
      checkedDocumentIds: ['doc-1'],
    };
    expect(findingSchema.safeParse(finding).success).toBe(false);
    expect(findingSchema.safeParse({ ...finding, citations: [citation] }).success).toBe(true);
  });
});

describe('chunkLocationSchema', () => {
  it.each([
    { kind: 'pdf', page: 1 },
    { kind: 'csv', rowStart: 2, rowEnd: 10 },
    { kind: 'text', lineStart: 3, lineEnd: 3 },
    { kind: 'image' },
  ])('accepts $kind locations', (location) => {
    expect(chunkLocationSchema.safeParse(location).success).toBe(true);
  });

  it.each([
    { kind: 'pdf', page: 0 },
    { kind: 'csv', rowStart: 10, rowEnd: 2 },
    { kind: 'text', lineStart: 1 },
  ])('rejects %o', (location) => {
    expect(chunkLocationSchema.safeParse(location).success).toBe(false);
  });
});

describe('fieldNameSchema', () => {
  it('accepts every preferred field and rejects other styles', () => {
    for (const field of PREFERRED_FIELDS) {
      expect(fieldNameSchema.safeParse(field).success).toBe(true);
    }
    for (const field of ['companyName', 'Company Name', 'company__name', '']) {
      expect(fieldNameSchema.safeParse(field).success).toBe(false);
    }
  });
});

describe('formatLocation', () => {
  it('describes each kind of location', () => {
    expect(formatLocation({ kind: 'pdf', page: 2 })).toBe('page 2');
    expect(formatLocation({ kind: 'text', lineStart: 9, lineEnd: 9 })).toBe('line 9');
    expect(formatLocation({ kind: 'csv', rowStart: 2, rowEnd: 14 })).toBe('rows 2-14');
    expect(formatLocation({ kind: 'image' })).toBe('image');
  });
});

describe('toStorableText', () => {
  it('removes only what the database cannot store', () => {
    expect(toStorableText('a\u0000b \ud800 Zoë 😀')).toBe('ab \ufffd Zoë 😀');
  });
});

describe('createAnalysisRequestSchema', () => {
  const id = '3f0e8a52-7c0f-4f0e-9d3b-0d2f6a1b9c11';

  it('trims the instruction', () => {
    const parsed = createAnalysisRequestSchema.parse({ instruction: ' compare ', documentIds: [id] });
    expect(parsed.instruction).toBe('compare');
  });

  it.each([
    [{ instruction: '  ', documentIds: [id] }, 'Type an instruction.'],
    [{ documentIds: [id] }, 'Type an instruction.'],
    [{ instruction: 'x', documentIds: [] }, 'Select at least one document.'],
    [{ instruction: 'x', documentIds: [id, id] }, 'Select each document only once.'],
    [{ instruction: 'x', documentIds: ['1'] }, 'One of the selected documents is not valid.'],
  ])('explains what is wrong with %j', (request, message) => {
    const result = createAnalysisRequestSchema.safeParse(request);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});
