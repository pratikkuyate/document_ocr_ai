import type { Analysis, ComparisonRow, Fact } from '@workbench/shared';
import { describe, expect, it } from 'vitest';
import { findCharts, formatShort, parsePeriod, scale, type Chart } from './charts';
import { createAnalysis, createFact } from './test/fixture';

type Values = Record<string, string | [value: string, overrides: Partial<Fact>]>;

/** One document for each set of values. Every field is marked as different. */
function analysisOf(...documents: Values[]): Analysis {
  const rows = new Map<string, ComparisonRow>();
  const analysed = documents.map((values, index) => {
    const documentId = `d${index + 1}`;
    const facts = Object.entries(values).map(([field, value]) => {
      rows.set(field, { field, label: field, agreement: 'different' });
      const [text, overrides] = typeof value === 'string' ? [value, {}] : value;
      return createFact(documentId, text, { field, ...overrides });
    });
    const status = 'completed' as const;
    const filename = `${documentId}.csv`;
    return { documentId, filename, status, error: null, warning: null, ocrConfidence: null, facts };
  });
  return createAnalysis({ documents: analysed, comparison: [...rows.values()] });
}

const chartsOf = (...documents: Values[]) => findCharts(analysisOf(...documents)).charts;
const slotsOf = (chart: Chart | undefined) =>
  chart?.kind === 'periods'
    ? chart.slots.map(({ name, point }) => [name, point?.amount ?? null])
    : undefined;

describe('differences between documents', () => {
  it('draws amounts that differ, on a scale from zero, and says by how much', () => {
    expect(chartsOf({ annual_revenue: '5,000,000' }, { annual_revenue: 'USD 4650000' })).toMatchObject([
      {
        kind: 'documents',
        title: 'annual_revenue (USD)',
        difference: 'The highest is 350,000 (7.5%) more than the lowest.',
        points: [
          { amount: 5_000_000, filename: 'd1.csv' },
          { amount: 4_650_000, filename: 'd2.csv' },
        ],
        ticks: [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000],
      },
    ]);
  });

  it('leaves out the percentage when the difference is extreme', () => {
    expect(chartsOf({ total: '12' }, { total: '4,000' })).toMatchObject([
      { difference: 'The highest is 3,988 more than the lowest.' },
    ]);
  });

  it('does not draw equal values, or values from one document', () => {
    const same = analysisOf({ total: '5' }, { total: '5.00' });
    const comparison = same.comparison.map((row) => ({ ...row, agreement: 'match' as const }));
    expect(findCharts({ ...same, comparison }).charts).toEqual([]);
    expect(chartsOf({ total: '5' }, {})).toEqual([]);
  });

  it.each([
    ['text', '5', 'about 6'],
    ['percentages', '5%', '6%'],
    ['different currencies', 'USD 5', 'EUR 6'],
    ['negative amounts', '-5', '6'],
    ['only zeros', '0', '0.00'],
  ])('does not draw %s', (_name, first, second) => {
    expect(chartsOf({ total: first }, { total: second })).toEqual([]);
  });

  it('does not draw numbers that only name something', () => {
    const values = (n: string) => ({ account_number: n, financial_year: n, tax_id: n, phone: n });
    expect(chartsOf(values('2023'), values('2024'))).toEqual([]);
    expect(chartsOf({ number_of_employees: '40' }, { number_of_employees: '42' })).toHaveLength(1);
  });

  it('never draws an unverified value, and counts it', () => {
    const unverified: Values = { total: ['9', { verified: false }] };
    expect(chartsOf({ total: '5' }, unverified)).toEqual([]);
    expect(chartsOf({ total: '5' }, { total: '6' }, unverified)).toMatchObject([
      { unverified: 1, points: [{ amount: 5 }, { amount: 6 }] },
    ]);
  });
});

describe('change over time', () => {
  it('puts months in order across years and keeps a missing month as a gap', () => {
    const [chart] = chartsOf({
      revenue_february_2025: '3',
      revenue_november_2024: '1',
      revenue_december_2024: '2',
      annual_revenue: '99',
    });
    expect(chart?.title).toBe('Revenue by month');
    expect(slotsOf(chart)).toEqual([
      ['November 2024', 1],
      ['December 2024', 2],
      ['January 2025', null],
      ['February 2025', 3],
    ]);
  });

  it('leaves a gap for an unverified month', () => {
    const [chart] = chartsOf({
      sales_q1_2024: '1',
      sales_q2_2024: ['2', { verified: false }],
      sales_q3_2024: '3',
    });
    expect(chart).toMatchObject({ title: 'Sales by quarter', unverified: 1 });
    expect(slotsOf(chart)).toEqual([
      ['Q1 2024', 1],
      ['Q2 2024', null],
      ['Q3 2024', 3],
    ]);
  });

  it('uses one scale for the same value in several documents, and does not repeat it', () => {
    const charts = chartsOf(
      { revenue_2023: '10', revenue_2024: '20' },
      { revenue_2023: '10', revenue_2024: '50' },
    );
    expect(charts.map(({ kind, max }) => [kind, max])).toEqual([
      ['periods', 50],
      ['periods', 50],
    ]);
  });

  it('does not draw one period, text, or a range that is far too long', () => {
    expect(chartsOf({ revenue_may_2024: '5', revenue_2024: '5' })).toEqual([]);
    expect(chartsOf({ revenue_may_2024: '5', revenue_june_2024: 'unknown' })).toEqual([]);
    expect(chartsOf({ revenue_may_1990: '5', revenue_may_2024: '6' })).toEqual([]);
  });

  it('does not take other names for periods', () => {
    expect(parsePeriod('company_name')).toBeUndefined();
    expect(parsePeriod('march')).toBeUndefined();
    expect(parsePeriod('revenue_march')).toMatchObject({ base: 'revenue', unit: 'month', hasYear: false });
  });
});

describe('limits and scale', () => {
  it('draws at most 12 charts and says how many are left out', () => {
    const values = (n: string) =>
      Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`cost_${i}x`.replace('_', '_a'), n]));
    expect(findCharts(analysisOf(values('1'), values('2')))).toMatchObject({ omitted: 3 });
  });

  it.each([
    [431_500, 500_000],
    [5_000_000, 5_000_000],
    [0.3, 0.3],
    [7, 8],
  ])('ends the scale for %d at a round number', (highest, max) => {
    expect(scale(highest).max).toBeCloseTo(max);
    expect(scale(highest).ticks.length).toBeLessThanOrEqual(6);
  });

  it('shortens large numbers only', () => {
    expect([9_500, 431_500, 4_650_000].map(formatShort)).toEqual(['9,500', '431.5K', '4.65M']);
  });
});
