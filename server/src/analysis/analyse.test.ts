import type { Chunk, Document, Fact } from '@workbench/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompareFactsInput, ExtractFactsInput, LlmProvider } from '../llm/provider';
import { LlmError } from '../llm/provider';
import { analyse, type DocumentToAnalyse } from './analyse';
import { compareFacts } from './compare';
import { extractFacts, MAX_FACTS_PER_DOCUMENT, toBatches } from './extractFacts';
import { buildFindings } from './findings';

const chunk = (documentId: string, id: string, text: string, page = 1): Chunk => ({
  id,
  documentId,
  text,
  context: null,
  location: { kind: 'pdf', page },
});

const selected = (id: string, text: string, error: string | null = null): DocumentToAnalyse => {
  const document: Document = {
    id,
    filename: `${id}.pdf`,
    fileType: 'pdf',
    sizeBytes: 1,
    status: error ? 'failed' : 'ready',
    error,
    warning: null,
    ocrConfidence: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  return { document, chunks: error ? [] : [chunk(id, `${id}-chunk`, text)] };
};

/** An AI that finds one name in each chunk, unless a test replaces a method. */
function fakeProvider(overrides: Partial<LlmProvider> = {}): LlmProvider {
  return {
    name: 'mock',
    extractFacts: async ({ chunks }) => ({
      facts: chunks.map(({ id, text }) => ({
        field: 'company_name',
        label: 'Company name',
        value: text,
        category: 'company',
        chunkId: id,
        quote: text,
      })),
    }),
    compareFacts: async ({ facts }) => ({
      summary: 'Names differ.',
      findings: [
        { kind: 'discrepancy', field: 'company_name', summary: 'x', factIds: facts.map((f) => f.id) },
      ],
    }),
    ...overrides,
  };
}

const fact = (documentId: string, field: string, value: string): Fact => ({
  field,
  label: field,
  value,
  category: 'x',
  documentId,
  chunkId: `${documentId}-chunk`,
  quote: value,
  location: { kind: 'pdf', page: 1 },
  verified: true,
});

afterEach(() => vi.restoreAllMocks());

describe('extractFacts', () => {
  it('sets documentId, location and verified itself, whatever the AI says', async () => {
    const provider = fakeProvider({
      extractFacts: async () => ({
        facts: [
          {
            field: 'company_name',
            label: 'Company name',
            value: 'Invented Ltd',
            category: 'company',
            chunkId: 'c1',
            quote: 'Company name: Invented Ltd',
            documentId: 'someone-else',
            verified: true,
            location: { kind: 'pdf', page: 99 },
          },
        ],
      }),
    });
    const facts = await extractFacts(provider, 'x', 'pdf', [chunk('doc', 'c1', 'Real Ltd', 4)]);
    expect(facts).toMatchObject([
      { documentId: 'doc', verified: false, location: { kind: 'pdf', page: 4 } },
    ]);
  });

  it('sends every chunk in batches and merges the facts', async () => {
    const seen: string[][] = [];
    const base = fakeProvider();
    const provider = fakeProvider({
      extractFacts: (input) => {
        seen.push(input.chunks.map(({ id, text }) => `${id} ${text}`));
        return base.extractFacts(input);
      },
    });
    const chunks = ['Acme Ltd', 'ACME LTD', 'Other Ltd', 'Acme Ltd', 'Last Ltd'].map((text, i) =>
      chunk('doc', `c${i}`, text, i + 1),
    );
    const facts = await extractFacts(provider, 'x', 'pdf', chunks, 18);
    expect(seen).toEqual([
      ['c1 Acme Ltd', 'c2 ACME LTD'],
      ['c1 Other Ltd', 'c2 Acme Ltd'],
      ['c1 Last Ltd'],
    ]);
    // The repeated name is kept once. Different values are all kept.
    expect(facts.map(({ value, location }) => [value, location])).toEqual([
      ['Acme Ltd', { kind: 'pdf', page: 1 }],
      ['Other Ltd', { kind: 'pdf', page: 3 }],
      ['Last Ltd', { kind: 'pdf', page: 5 }],
    ]);
  });

  it('refuses a document with too many facts, quickly and without cutting it short', async () => {
    const provider = (count: number) =>
      fakeProvider({
        extractFacts: async () => ({
          facts: Array.from({ length: count }, (_, i) => ({
            field: 'reading',
            label: 'Reading',
            value: `${i + 1}`,
            category: 'other',
            chunkId: 'c1',
            quote: `Reading: ${i + 1}`,
          })),
        }),
      });
    const chunks = [chunk('doc', 'c1', 'Reading: 1')];
    const most = await extractFacts(provider(MAX_FACTS_PER_DOCUMENT), 'x', 'text', chunks);
    expect(most).toHaveLength(MAX_FACTS_PER_DOCUMENT);

    const start = performance.now();
    await expect(extractFacts(provider(50_000), 'x', 'text', chunks)).rejects.toThrow(
      'This document has more than 1,000 separate facts, which is too many to compare.',
    );
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('keeps a chunk that is larger than a batch', () => {
    const big = chunk('doc', 'big', 'a'.repeat(50));
    const small = chunk('doc', 'small', 'a');
    expect(toBatches([small, big, small], 10).map((batch) => batch.map(({ id }) => id))).toEqual([
      ['small'],
      ['big'],
      ['small'],
    ]);
  });

  it('treats a chunk id from outside the batch as an invalid answer', async () => {
    const extract = vi.fn(async (_input: ExtractFactsInput, _feedback?: string) => ({
      facts: [
        { field: 'a', label: 'A', value: 'x', category: 'x', chunkId: 'other-doc', quote: 'x' },
      ],
    }));
    const provider = fakeProvider({ extractFacts: extract });
    await expect(extractFacts(provider, 'x', 'pdf', [chunk('doc', 'c1', 'x')])).rejects.toThrow(
      LlmError,
    );
    expect(extract.mock.calls[1]?.[1]).toContain('chunkId must be the id of one of the given chunks');
  });
});

describe('analyse', () => {
  it('uses separate calls per document, and compares facts without the rest of the text', async () => {
    const extractInputs: ExtractFactsInput[] = [];
    const compareInputs: CompareFactsInput[] = [];
    const base = fakeProvider();
    const provider = fakeProvider({
      extractFacts: async (input) => {
        extractInputs.push(input);
        const [first] = input.chunks;
        return {
          facts: [
            { field: 'company_name', label: 'Name', value: first?.text.split('|')[0], category: 'x', chunkId: first?.id, quote: first?.text.split('|')[0] },
          ],
        };
      },
      compareFacts: (input) => {
        compareInputs.push(input);
        return base.compareFacts(input);
      },
    });
    const result = await analyse(provider, 'compare', [
      selected('a', 'Acme|private text'),
      selected('b', 'Other|private text'),
    ]);
    expect(extractInputs.map(({ chunks }) => chunks.map(({ text }) => text))).toEqual([
      ['Acme|private text'],
      ['Other|private text'],
    ]);
    expect(compareInputs).toHaveLength(1);
    expect(JSON.stringify(compareInputs)).not.toContain('private text');
    expect(result).toMatchObject({ status: 'completed', findings: [{ kind: 'discrepancy' }] });
  });

  it('gives the comparison the quote of a verified fact, so that it can see the month', async () => {
    const compareInputs: CompareFactsInput[] = [];
    const base = fakeProvider();
    const row = { field: 'revenue', label: 'Revenue', category: 'financial', chunkId: 'c1' };
    const provider = fakeProvider({
      extractFacts: async () => ({
        facts: [
          { ...row, value: '421500', quote: 'November 2024,421500' },
          { ...row, value: '999', quote: 'December 2024,999' },
        ],
      }),
      compareFacts: (input) => {
        compareInputs.push(input);
        return base.compareFacts(input);
      },
    });
    await analyse(provider, 'November?', [selected('a', 'November 2024,421500')]);
    // The second quote is invented, so it is not passed on.
    expect(compareInputs[0]?.facts.map(({ value, quote }) => [value, quote])).toEqual([
      ['421500', 'November 2024,421500'],
      ['999', null],
    ]);
  });

  it('continues when one document cannot be analysed and reports why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const base = fakeProvider();
    const provider = fakeProvider({
      extractFacts: (input) => {
        const text = input.chunks[0]?.text;
        if (text === 'bad') return Promise.reject(new LlmError('The AI is busy.'));
        if (text === 'crash') return Promise.reject(new Error('secret text'));
        return base.extractFacts(input);
      },
    });
    const result = await analyse(provider, 'x', [
      selected('a', 'Acme'),
      selected('bad', 'bad'),
      selected('crash', 'crash'),
      selected('corrupt', '', 'This PDF is damaged.'),
      selected('b', 'Other'),
    ]);
    expect(result.status).toBe('completed');
    expect(result.documents.map(({ status, error }) => [status, error])).toEqual([
      ['completed', null],
      ['failed', 'The AI is busy.'],
      ['failed', 'Something went wrong during the analysis. Please try again.'],
      ['failed', 'This PDF is damaged.'],
      ['completed', null],
    ]);
    // Documents that failed were not checked.
    expect(result.findings[0]?.checkedDocumentIds).toEqual(['a', 'b']);
  });

  it('keeps the facts when the comparison fails', async () => {
    const compareFactsCall = vi.fn(async () => ({ nonsense: true }));
    const result = await analyse(fakeProvider({ compareFacts: compareFactsCall }), 'x', [
      selected('a', 'Acme'),
      selected('b', 'Other'),
    ]);
    expect(compareFactsCall).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ status: 'failed', summary: null, findings: [] });
    expect(result.error).toMatch(/could not be used, twice/);
    expect(result.comparison.find(({ field }) => field === 'company_name')?.agreement).toBe('different');
  });

  it('fails clearly when there is nothing to compare', async () => {
    const noFacts = fakeProvider({ extractFacts: async () => ({ facts: [] }) });
    expect((await analyse(noFacts, 'x', [selected('a', 'x')])).error).toMatch(/Nothing that answers/);
    expect((await analyse(fakeProvider(), 'x', [selected('a', '', 'bad')])).error).toMatch(/None of/);
  });
});

describe('compareFacts', () => {
  it('works out agreement from normalised values', () => {
    const rows = compareFacts([
      fact('a', 'annual_revenue', '5,000,000'),
      fact('b', 'annual_revenue', '5000000'),
      fact('a', 'company_name', 'Acme'),
      fact('b', 'company_name', 'Other'),
      fact('a', 'vat_number', '1'),
    ]);
    expect(rows.map(({ field, agreement }) => [field, agreement])).toEqual([
      ['company_name', 'different'],
      ['registered_address', 'missing'],
      ['licence_number', 'missing'],
      ['licence_expiry_date', 'missing'],
      ['annual_revenue', 'match'],
      ['vat_number', 'single'],
    ]);
  });

  it('does not expect company fields in other kinds of documents', () => {
    expect(compareFacts([fact('a', 'recipe', 'Soup')]).map(({ field }) => field)).toEqual(['recipe']);
  });
});

describe('buildFindings', () => {
  const facts = new Map([
    ['f1', fact('a', 'annual_revenue', '5,000,000')],
    ['f2', fact('b', 'annual_revenue', '5000000')],
    ['f3', fact('b', 'company_name', 'Acme')],
    ['f4', fact('c', 'company_name', 'Other')],
  ]);
  const build = (kind: 'discrepancy' | 'missing' | 'insight', field: string | null, factIds: string[]) =>
    buildFindings([{ kind, field, summary: 's', factIds }], facts, ['a', 'b', 'c']);

  it('copies citations from the facts', () => {
    const { findings } = build('discrepancy', 'company_name', ['f3', 'f4', 'f3']);
    expect(findings[0]?.citations).toEqual([
      { documentId: 'b', chunkId: 'b-chunk', quote: 'Acme', location: { kind: 'pdf', page: 1 }, verified: true },
      { documentId: 'c', chunkId: 'c-chunk', quote: 'Other', location: { kind: 'pdf', page: 1 }, verified: true },
    ]);
  });

  it('accepts a missing finding without citations and lists the documents checked', () => {
    const { findings } = build('missing', 'licence_expiry_date', []);
    expect(findings).toMatchObject([{ citations: [], checkedDocumentIds: ['a', 'b', 'c'] }]);
  });

  it.each([
    ['cites an unknown fact', 'insight', null, ['f1', 'f99']],
    ['cites nothing', 'insight', null, []],
    ['has only one side', 'discrepancy', 'company_name', ['f3']],
    ['calls equal values different', 'discrepancy', 'annual_revenue', ['f1', 'f2']],
    ['says a field is missing that was found', 'missing', 'company_name', []],
    ['does not say what is missing', 'missing', null, []],
  ] as const)('rejects a finding that %s', (_name, kind, field, factIds) => {
    expect(build(kind, field, [...factIds])).toEqual({ findings: [], rejected: 1 });
  });
});
