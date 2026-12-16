import { describe, expect, it } from 'vitest';
import { chunkLocationSchema, fieldNameSchema, findingSchema, PREFERRED_FIELDS } from './index';

const citation = { documentId: 'doc-1', chunkId: 'chunk-1', quote: 'Company name: Example' };

describe('findingSchema', () => {
  it('accepts a missing finding with no citations when it lists the documents checked', () => {
    const finding = {
      kind: 'missing',
      summary: 'No licence expiry date was found',
      citations: [],
      checkedDocumentIds: ['doc-1', 'doc-2'],
    };
    expect(findingSchema.safeParse(finding).success).toBe(true);
  });

  it('rejects a missing finding that does not list the documents checked', () => {
    const finding = { kind: 'missing', summary: 'x', citations: [], checkedDocumentIds: [] };
    expect(findingSchema.safeParse(finding).success).toBe(false);
  });

  it.each(['discrepancy', 'insight'])('rejects a %s finding with no citations', (kind) => {
    const finding = { kind, summary: 'x', citations: [], checkedDocumentIds: ['doc-1'] };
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
