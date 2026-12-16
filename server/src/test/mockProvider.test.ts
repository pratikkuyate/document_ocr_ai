import { createAnalysisRequestSchema } from '@workbench/shared';
import { describe, expect, it } from 'vitest';
import { compareFacts } from '../analysis/compare';
import { mockProvider } from './mockProvider';
import { comparisonOutputSchema, extractedFactsSchema } from '../llm/output';

async function extract(fileType: 'text' | 'csv', text: string, context: string | null = null) {
  const answer = await mockProvider.extractFacts({
    instruction: 'x',
    fileType,
    chunks: [{ id: 'c', text, context }],
  });
  return extractedFactsSchema(new Set(['c']))
    .parse(answer)
    .facts.map(({ field, label, value, quote }) => ({ field, label, value, quote }));
}

describe('mock extraction', () => {
  it('reads labelled lines from whatever text it is given', async () => {
    const line = 'Annual Turnover (EUR): 12,345';
    expect(await extract('text', `Intro text\n  ${line}  \nLicense No.: X-1\nVAT number: 99`)).toEqual([
      { field: 'annual_revenue', label: 'Annual Turnover (EUR)', value: '12,345', quote: line },
      { field: 'licence_number', label: 'License No.', value: 'X-1', quote: 'License No.: X-1' },
      { field: 'vat_number', label: 'VAT number', value: '99', quote: 'VAT number: 99' },
    ]);
  });

  it('ignores lines that are not labelled values', async () => {
    const text = [
      'https://example.com',
      'Open at 10:30 today',
      'Company name:',
      'This long sentence has far too many words in it: so it is prose',
      '2024: a year',
    ].join('\n');
    expect(await extract('text', text)).toEqual([]);
  });

  it('reads CSV columns with one repeated value, and labelled cells', async () => {
    const csv = 'Company name,Period,Amount\nAcme,Jan,1\nAcme,Annual revenue,"1,500"';
    expect(await extract('csv', csv)).toEqual([
      { field: 'company_name', label: 'Company name', value: 'Acme', quote: 'Acme,Jan,1' },
      {
        field: 'annual_revenue',
        label: 'Annual revenue',
        value: '1,500',
        quote: 'Acme,Annual revenue,"1,500"',
      },
    ]);
  });

  it('uses the context as headings for later CSV chunks', async () => {
    expect(await extract('csv', 'Acme,9', 'Company name,Amount')).toMatchObject([{ value: 'Acme' }]);
    expect(await extract('csv', 'Company name\nAcme\nOther')).toEqual([]);
  });
});

describe('mock comparison', () => {
  const fact = (id: string, documentId: string, field: string, value: string) => ({
    id,
    documentId,
    field,
    label: field,
    value,
    quote: value,
  });

  async function compare(instruction: string) {
    const facts = [
      fact('f1', 'a', 'company_name', 'Acme'),
      fact('f2', 'b', 'company_name', 'Other'),
      fact('f3', 'a', 'annual_revenue', '1,100'),
      fact('f4', 'b', 'annual_revenue', '1000'),
    ];
    const full = facts.map((f) => ({
      ...f,
      category: 'x',
      chunkId: 'c',
      verified: true,
      location: { kind: 'image' as const },
    }));
    const answer = await mockProvider.compareFacts({
      instruction: createAnalysisRequestSchema.shape.instruction.parse(instruction),
      documents: [
        { id: 'a', filename: 'a.txt' },
        { id: 'b', filename: 'b.txt' },
      ],
      facts,
      comparison: compareFacts(full),
    });
    const { summary, findings } = comparisonOutputSchema.parse(answer);
    return { summary, findings, kinds: findings.map(({ kind, field }) => `${kind} ${field}`) };
  }

  it('reports differences with their values, the gap between amounts, and missing fields', async () => {
    const { findings, kinds } = await compare('Compare these documents');
    expect(kinds).toEqual([
      'discrepancy company_name',
      'discrepancy annual_revenue',
      'missing registered_address',
      'missing licence_number',
      'missing licence_expiry_date',
      'insight annual_revenue',
    ]);
    expect(findings[0]).toMatchObject({
      summary: 'Company name differs: "Acme" in a.txt; "Other" in b.txt.',
      factIds: ['f1', 'f2'],
    });
    expect(findings[5]?.summary).toBe('The highest annual revenue is 100 (10.0%) more than the lowest.');
  });

  it('follows the instruction when it names known fields, and says so', async () => {
    const { summary, kinds } = await compare('Compare the annual revenue');
    expect(kinds).toEqual(['discrepancy annual_revenue', 'insight annual_revenue']);
    expect(summary).toContain('Limited to what the instruction names: annual revenue.');
    const withMissing = await compare('Compare company names and list missing information');
    expect(withMissing.kinds).toEqual([
      'discrepancy company_name',
      'missing registered_address',
      'missing licence_number',
      'missing licence_expiry_date',
    ]);
  });

  it('always gives the same answer', async () => {
    expect(await compare('Compare')).toEqual(await compare('Compare'));
  });
});
