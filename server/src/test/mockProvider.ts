import type { ComparisonRow } from '@workbench/shared';
import { toNumber } from '../analysis/values';
import { parseRows } from '../extraction/csv';
import type { ExtractedFact, SuggestedFinding } from '../llm/output';
import type { CompareFactsInput, ExtractFactsInput, LlmProvider, NumberedFact } from '../llm/provider';

/**
 * A stand-in for a real AI, used only by the automated tests. It follows fixed rules, so the
 * same documents always give the same result. It reads "Label: value" lines and
 * CSV cells with a known label. It does not understand other text.
 */
export const mockProvider: LlmProvider = {
  name: 'mock',
  async extractFacts({ fileType, chunks }) {
    const read = fileType === 'csv' ? readCsvChunk : readTextChunk;
    return { facts: chunks.flatMap(read) };
  },
  async compareFacts(input) {
    return compare(input);
  },
};

type InputChunk = ExtractFactsInput['chunks'][number];

const KNOWN_LABELS: Readonly<Record<string, readonly string[]>> = {
  company_name: ['company name', 'name of company', 'business name', 'licensee'],
  registered_address: ['registered address', 'registered office', 'company address'],
  licence_number: ['licence number', 'licence no', 'trade licence number'],
  licence_expiry_date: ['licence expiry date', 'expiry date', 'expires on', 'valid until'],
  annual_revenue: ['annual revenue', 'total annual revenue', 'annual turnover'],
};

const CATEGORIES: readonly [RegExp, string][] = [
  [/address/, 'address'],
  [/licence/, 'licence'],
  [/revenue|capital|turnover|financial/, 'financial'],
  [/name|person|employees/, 'company'],
];

/** "Annual revenue (USD)" becomes "annual revenue". */
function simplifyLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/license/g, 'licence')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function knownField(label: string): string | undefined {
  const simple = simplifyLabel(label);
  return Object.entries(KNOWN_LABELS).find(([, labels]) => labels.includes(simple))?.[0];
}

function toFact(
  field: string,
  label: string,
  value: string,
  chunkId: string,
  quote: string,
): ExtractedFact {
  const category = CATEGORIES.find(([pattern]) => pattern.test(field))?.[1] ?? 'other';
  return { field, label, value, category, chunkId, quote };
}

function readTextChunk({ id, text }: InputChunk): ExtractedFact[] {
  return text.split('\n').flatMap((line) => {
    // A short label, a colon, a space, then a value.
    const match = /^\s*([\p{L}][^:]{1,49}):\s+(\S.*)$/u.exec(line);
    const [label, value] = [match?.[1]?.trim(), match?.[2]?.trim()];
    if (!label || !value || label.split(/\s+/).length > 6) return [];
    const simple = simplifyLabel(label);
    if (!/^[a-z]/.test(simple)) return [];
    const field = knownField(label) ?? simple.replaceAll(' ', '_');
    return [toFact(field, label, value, id, line.trim())];
  });
}

function readCsvChunk({ id, text, context }: InputChunk): ExtractedFact[] {
  let rows;
  let header: string[];
  try {
    rows = parseRows(text).filter(({ raw }) => raw.trim() !== '');
    // The first chunk starts with the header. Later ones get it as context.
    header = (context === null ? rows.shift() : parseRows(context)[0])?.cells ?? [];
  } catch {
    // Part of a very long row cannot be read on its own.
    return [];
  }

  // A column with a known heading counts when every row has the same value.
  const fromColumns = header.flatMap((label, column) => {
    const field = knownField(label);
    const values = new Set(rows.map(({ cells }) => cells[column]?.trim() ?? ''));
    const [value] = values;
    const row = rows[0];
    if (!field || !value || !row || values.size !== 1) return [];
    return [toFact(field, label.trim(), value, id, row.raw)];
  });

  // A known label inside a row, such as "Annual revenue", with its value after it.
  const fromRows = rows.flatMap(({ raw, cells }) =>
    cells.flatMap((label, column) => {
      const field = knownField(label);
      const value = cells.slice(column + 1).find((cell) => cell.trim() !== '');
      return field && value ? [toFact(field, label.trim(), value.trim(), id, raw)] : [];
    }),
  );
  return [...fromColumns, ...fromRows];
}

function compare(input: CompareFactsInput): { summary: string; findings: SuggestedFinding[] } {
  const { rows, focus } = focusRows(input);
  const withAgreement = (agreement: ComparisonRow['agreement']) =>
    rows.filter((row) => row.agreement === agreement);
  const different = withAgreement('different');
  const missing = withAgreement('missing');

  const findings: SuggestedFinding[] = [
    ...different.map((row) => describeDifference(row, input)),
    ...missing.map(({ field, label }) => ({
      kind: 'missing' as const,
      field,
      summary: `${label} was not found in ${
        input.documents.length === 1 ? 'the document' : `any of the ${input.documents.length} documents`
      }.`,
      factIds: [],
    })),
    ...different.flatMap((row) => describeGap(row, input)),
  ];

  const count = input.documents.length;
  const summary = [
    `Checked ${count} ${count === 1 ? 'document' : 'documents'}.`,
    `Different: ${listLabels(different)}.`,
    `Missing: ${listLabels(missing)}.`,
    `Matching: ${listLabels(withAgreement('match'))}.`,
    ...(focus.length > 0 ? [`Limited to what the instruction names: ${listLabels(focus)}.`] : []),
  ].join(' ');
  return { summary, findings };
}

/**
 * The only use the mock makes of the instruction: if it names known fields, the
 * others are left out. Missing fields stay if it asks for missing information.
 */
function focusRows({ instruction, comparison }: CompareFactsInput): {
  rows: ComparisonRow[];
  focus: ComparisonRow[];
} {
  const text = ` ${simplifyLabel(instruction)} `;
  const focus = comparison.filter(({ field }) => {
    const names = [field.replaceAll('_', ' '), ...(KNOWN_LABELS[field] ?? [])];
    return names.some((name) => text.includes(` ${name} `) || text.includes(` ${name}s `));
  });
  if (focus.length === 0) return { rows: comparison, focus };
  const wantsMissing = /\b(missing|absent|incomplete|gaps?)\b/.test(text);
  const rows = comparison.filter(
    (row) => focus.includes(row) || (wantsMissing && row.agreement === 'missing'),
  );
  return { rows, focus };
}

function describeDifference(
  { field, label }: ComparisonRow,
  { facts, documents }: CompareFactsInput,
): SuggestedFinding {
  const cited = facts.filter((fact) => fact.field === field);
  const filesByValue = new Map<string, string[]>();
  for (const { value, documentId } of cited) {
    const filename = documents.find(({ id }) => id === documentId)?.filename ?? 'a document';
    filesByValue.set(value, [...(filesByValue.get(value) ?? []), filename]);
  }
  const sides = Array.from(filesByValue, ([value, files]) => `"${value}" in ${files.join(' and ')}`);
  return {
    kind: 'discrepancy',
    field,
    summary: `${label} differs: ${sides.join('; ')}.`,
    factIds: cited.map(({ id }) => id),
  };
}

/** For two or more different amounts, says how far apart they are. */
function describeGap({ field, label }: ComparisonRow, { facts }: CompareFactsInput): SuggestedFinding[] {
  const amounts = facts
    .filter((fact) => fact.field === field)
    .map((fact) => ({ fact, amount: toNumber(fact.value) }))
    .filter((item): item is { fact: NumberedFact; amount: number } => item.amount !== undefined)
    .sort((a, b) => a.amount - b.amount);
  const low = amounts[0];
  const high = amounts.at(-1);
  if (!low || !high || low.amount <= 0 || low.amount === high.amount) return [];
  const gap = high.amount - low.amount;
  const percent = ((gap / low.amount) * 100).toFixed(1);
  return [
    {
      kind: 'insight',
      field,
      summary: `The highest ${label.toLowerCase()} is ${gap.toLocaleString('en-GB')} (${percent}%) more than the lowest.`,
      factIds: [low.fact.id, high.fact.id],
    },
  ];
}

function listLabels(rows: ComparisonRow[]): string {
  return rows.length === 0 ? 'none' : rows.map(({ label }) => label.toLowerCase()).join(', ');
}
