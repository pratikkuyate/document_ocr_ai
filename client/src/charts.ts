import { MONTHS, toAmount, toMonth, type Analysis, type Fact } from '@workbench/shared';
import { checkedDocuments } from './results';

/** One bar. Every bar comes from a verified fact, so it can show its source. */
export interface Point {
  amount: number;
  fact: Fact;
  filename: string;
  ocrConfidence: number | null;
}

interface ChartBase {
  key: string;
  title: string;
  /** Values that are not drawn because they could not be verified. */
  unverified: number;
  /** The end of the scale. It always starts at zero. */
  max: number;
  ticks: number[];
}

/** How one value changes over time in one document. */
export interface PeriodChart extends ChartBase {
  kind: 'periods';
  filename: string;
  ocrConfidence: number | null;
  /** In order. A period without a value stays in the list, so the gap is visible. */
  slots: { name: string; tick: string; year: string | null; point: Point | null }[];
}

/** One value that differs between documents. */
export interface DocumentChart extends ChartBase {
  kind: 'documents';
  points: Point[];
  difference: string | null;
}

export type Chart = PeriodChart | DocumentChart;

export const MAX_CHARTS = 12;
const MAX_PERIODS = 60;

/** Numbers that name something. Their size means nothing, so they are never drawn. */
const IDENTIFIER =
  /(^|_)(number|no|id|code|reference|ref|account|registration|year|phone|telephone|mobile|fax|postcode|zip|vat|iban)$/;

export function findCharts(analysis: Analysis): { charts: Chart[]; omitted: number } {
  const periods = periodCharts(analysis);
  const drawn = new Set(
    periods.flatMap(({ slots }) => slots.flatMap(({ point }) => (point ? [point.fact.field] : []))),
  );
  const charts = [...documentCharts(analysis, drawn), ...periods];
  return { charts: charts.slice(0, MAX_CHARTS), omitted: Math.max(0, charts.length - MAX_CHARTS) };
}

interface Candidate extends Omit<Point, 'amount'> {
  amount: ReturnType<typeof toAmount>;
}

function candidates(analysis: Analysis): Candidate[] {
  return checkedDocuments(analysis).flatMap(({ facts, filename, ocrConfidence }) =>
    facts.map((fact) => ({ fact, filename, ocrConfidence, amount: toAmount(fact.value) })),
  );
}

/**
 * The values as bars, or undefined when a chart could mislead: some value is not
 * an amount or is negative, or the currencies differ.
 */
function toPoints(group: Candidate[]): { points: Point[]; unit: string; unverified: number } | undefined {
  const points: Point[] = [];
  const currencies = new Set<string>();
  for (const { amount, ...rest } of group) {
    if (!amount || amount.amount < 0) return undefined;
    if (amount.currency) currencies.add(amount.currency);
    if (rest.fact.verified) points.push({ ...rest, amount: amount.amount });
  }
  if (currencies.size > 1 || points.every(({ amount }) => amount === 0)) return undefined;
  const [currency] = currencies;
  return { points, unit: currency ? ` (${currency})` : '', unverified: group.length - points.length };
}

function documentCharts(analysis: Analysis, alreadyDrawn: ReadonlySet<string>): DocumentChart[] {
  const byField = Map.groupBy(candidates(analysis), ({ fact }) => fact.field);
  return analysis.comparison.flatMap(({ field, label, agreement }) => {
    // Equal bars would say nothing that the table does not.
    if (agreement !== 'different' || IDENTIFIER.test(field) || alreadyDrawn.has(field)) return [];
    const found = toPoints(byField.get(field) ?? []);
    if (!found) return [];
    const { points, unit, unverified } = found;
    if (new Set(points.map(({ fact }) => fact.documentId)).size < 2) return [];
    const amounts = points.map(({ amount }) => amount);
    return [
      {
        kind: 'documents',
        key: `documents ${field}`,
        title: `${label}${unit}`,
        points,
        unverified,
        difference: describeDifference(Math.min(...amounts), Math.max(...amounts)),
        ...scale(Math.max(...amounts)),
      },
    ];
  });
}

function describeDifference(low: number, high: number): string | null {
  if (low === high) return null;
  // Beyond ten times as much, a percentage is harder to read than the numbers.
  const percent =
    low > 0 && high <= low * 10 ? ` (${formatNumber(((high - low) / low) * 100, 1)}%)` : '';
  return `The highest is ${formatNumber(high - low)}${percent} more than the lowest.`;
}

type Unit = 'month' | 'quarter' | 'year';

interface Period {
  /** The field without the period, such as "revenue". */
  base: string;
  unit: Unit;
  /** Counts up by one from each period to the next. */
  position: number;
  hasYear: boolean;
}

const PER_YEAR: Readonly<Record<Unit, number>> = { month: 12, quarter: 4, year: 1 };

/** Reads the period from a field name such as "revenue_november_2024". */
export function parsePeriod(field: string): Period | undefined {
  let month = 0;
  let quarter = 0;
  let year = 0;
  const rest: string[] = [];
  for (const word of field.split('_')) {
    if (!month && toMonth(word)) month = toMonth(word);
    else if (!quarter && /^q[1-4]$/.test(word)) quarter = Number(word[1]);
    else if (!year && /^(19|20)\d\d$/.test(word)) year = Number(word);
    else rest.push(word);
  }
  const unit = month ? 'month' : quarter ? 'quarter' : 'year';
  if (rest.length === 0 || (month && quarter) || (unit === 'year' && !year)) return undefined;
  const position = year * PER_YEAR[unit] + (unit === 'year' ? 0 : (month || quarter) - 1);
  return { base: rest.join('_'), unit, position, hasYear: year > 0 };
}

function periodCharts(analysis: Analysis): PeriodChart[] {
  const dated = candidates(analysis).flatMap((candidate) => {
    const period = parsePeriod(candidate.fact.field);
    return period && !IDENTIFIER.test(period.base) ? [{ ...candidate, period }] : [];
  });
  const groups = Map.groupBy(
    dated,
    ({ fact, period }) => `${fact.documentId} ${period.base} ${period.unit} ${period.hasYear}`,
  );

  const charts = Array.from(groups).flatMap(([key, group]) => {
    const [first] = group;
    const found = toPoints(group.map(({ period: _period, ...candidate }) => candidate));
    if (!first || !found || found.points.length < 2) return [];
    const { base, unit, hasYear } = first.period;

    const positions = group.map(({ period }) => period.position);
    const start = Math.min(...positions);
    const length = Math.max(...positions) - start + 1;
    // Two values for one month cannot both be right, so leave that to the table.
    if (new Set(positions).size < positions.length || length > MAX_PERIODS) return [];

    const byField = new Map(found.points.map((point) => [point.fact.field, point]));
    const fields = new Map(group.map(({ fact, period }) => [period.position, fact.field]));
    const slots = Array.from({ length }, (_, index) => {
      const point = byField.get(fields.get(start + index) ?? '') ?? null;
      return { ...describePeriod(unit, start + index, hasYear, index === 0), point };
    });
    const highest = Math.max(...found.points.map(({ amount }) => amount));
    const title = `${sentence(base)} by ${unit}${found.unit}`;
    const { filename, ocrConfidence } = first;
    const { unverified } = found;
    return [{ key, base: `${base} ${unit}`, title, filename, ocrConfidence, slots, unverified, highest }];
  });

  return charts.map(({ base, highest, ...chart }) => {
    // The same scale in every document, so that the charts can be compared.
    const same = charts.filter((other) => other.base === base && other.title === chart.title);
    return { kind: 'periods', ...chart, ...scale(Math.max(...same.map((other) => other.highest))) };
  });
}

function describePeriod(unit: Unit, position: number, hasYear: boolean, isFirst: boolean) {
  const part = position % PER_YEAR[unit];
  const year = String(Math.floor(position / PER_YEAR[unit]));
  if (unit === 'year') return { name: year, tick: year, year: null };
  const long = unit === 'month' ? sentence(MONTHS[part] ?? '') : `Q${part + 1}`;
  return {
    name: hasYear ? `${long} ${year}` : long,
    tick: long.slice(0, 3),
    year: hasYear && (isFirst || part === 0) ? year : null,
  };
}

function sentence(name: string): string {
  const words = name.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Round steps from zero, with the last one at or above the highest value. */
export function scale(highest: number): { max: number; ticks: number[] } {
  const rough = highest / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 2.5, 5].find((factor) => factor * power >= rough) ?? 10);
  const count = Math.ceil(highest / step);
  const ticks = Array.from({ length: count + 1 }, (_, index) => index * step);
  return { max: count * step, ticks };
}

export function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString('en-GB', { maximumFractionDigits: decimals });
}

/** "431.5K", for places with little room. */
export function formatShort(value: number): string {
  return value.toLocaleString('en-US', {
    notation: value >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 2,
  });
}
