type Comparable =
  | { kind: 'date'; date: string }
  | { kind: 'number'; amount: string; currency: string | null }
  | { kind: 'text'; text: string };

/**
 * True when two values mean the same thing, however they are written. Only
 * copies are changed: the facts keep the value exactly as it was written.
 */
export function valuesMatch(first: string, second: string): boolean {
  const a = toComparable(first);
  const b = toComparable(second);
  if (a.kind === 'date' && b.kind === 'date') return a.date === b.date;
  if (a.kind === 'number' && b.kind === 'number') {
    // A currency that is only given once is not a difference.
    const sameCurrency = !a.currency || !b.currency || a.currency === b.currency;
    return a.amount === b.amount && sameCurrency;
  }
  // An amount is never the same as something that is not one, such as "5%".
  return a.kind === 'text' && b.kind === 'text' && a.text === b.text;
}

/**
 * The same for any two values that match, so it can be used to look them up.
 * Values with the same key can still differ in currency: check with valuesMatch.
 */
export function matchKey(value: string): string {
  const comparable = toComparable(value);
  switch (comparable.kind) {
    case 'date':
      return `date ${comparable.date}`;
    case 'number':
      return `number ${comparable.amount}`;
    case 'text':
      return `text ${comparable.text}`;
  }
}

export interface Amount {
  amount: number;
  /** Null when no currency is given, or only "$", which many currencies use. */
  currency: string | null;
}

/** The value as a number, or undefined when it is not a plain number or amount. */
export function toAmount(value: string): Amount | undefined {
  const comparable = toComparable(value);
  if (comparable.kind !== 'number') return undefined;
  return { amount: Number(comparable.amount), currency: comparable.currency };
}

function toComparable(value: string): Comparable {
  const trimmed = value.normalize('NFKC').trim();
  const date = toDate(trimmed);
  if (date) return { kind: 'date', date };
  return parseAmount(trimmed) ?? { kind: 'text', text: toText(value) };
}

function toText(value: string): string {
  const text = value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/gu, '')
    // Signs such as % and & change the meaning, so they stay.
    .replace(/(?:(?![%&#@])\p{P}|\s)+/gu, ' ')
    .trim();
  return text === '' ? value.trim() : text;
}

export const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** An ISO date, or undefined if this is not a date or could be read in two ways. */
function toDate(value: string): string | undefined {
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (iso) return isoDate(iso[1], Number(iso[2]), Number(iso[3]));

  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4})$/i.exec(value);
  if (dayFirst) return isoDate(dayFirst[3], toMonth(dayFirst[2]), Number(dayFirst[1]));

  const monthFirst = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(value);
  if (monthFirst) return isoDate(monthFirst[3], toMonth(monthFirst[1]), Number(monthFirst[2]));

  const numeric = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(value);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[3]);
    // 03/04/2024 is 3 April in some countries and March 4 in others. Do not guess.
    if (first > 12 || first === second) return isoDate(numeric[4], second, first);
    if (second > 12) return isoDate(numeric[4], first, second);
  }
  return undefined;
}

/** 1 to 12, or 0 if this is not the name of a month. */
export function toMonth(name = ''): number {
  const wanted = name.toLowerCase().replace(/^sept$/, 'sep');
  return MONTHS.findIndex((month) => month === wanted || month.slice(0, 3) === wanted) + 1;
}

function isoDate(year = '', month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(Number(year), month - 1, day));
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal ? date.toISOString().slice(0, 10) : undefined;
}

// "$" is left out because many currencies use it.
const CURRENCY_SYMBOLS = new Map([
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['₹', 'INR'],
  ['¥', 'JPY'],
]);

function parseAmount(value: string): Comparable | undefined {
  const match = /^([A-Z]{3}|[$€£₹¥])?\s*(-?)\s*(\d[\d.,' ]*?)\s*([A-Z]{3}|[$€£₹¥])?$/.exec(value);
  const digits = match?.[3] && toPlainDigits(match[3]);
  if (!match || !digits) return undefined;
  const unit = match[1] ?? match[4];
  return {
    kind: 'number',
    amount: digits === '0' ? '0' : `${match[2]}${digits}`,
    currency: unit === undefined || unit === '$' ? null : (CURRENCY_SYMBOLS.get(unit) ?? unit),
  };
}

/** "5,000,000.00", "50,00,000" and "5 000 000" become "5000000". */
function toPlainDigits(text: string): string | undefined {
  // A leading zero means an identifier, such as a phone or account number.
  if (/^0\d/.test(text)) return undefined;
  const separatorStyles = [
    { pattern: /^\d+(\.\d+)?$/, thousands: '' },
    { pattern: /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/, thousands: ',' },
    { pattern: /^\d{1,3}( \d{3})+(\.\d+)?$/, thousands: ' ' },
    { pattern: /^\d{1,3}('\d{3})+(\.\d+)?$/, thousands: "'" },
  ];
  const style = separatorStyles.find(({ pattern }) => pattern.test(text));
  if (style) return dropEmptyDecimals(text.replaceAll(style.thousands, ''));
  // 5.000.000,50 as written in much of Europe. "5.000" alone is read as 5.
  if (/^\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(text) || /^\d{1,3}(\.\d{3})+,\d+$/.test(text)) {
    return dropEmptyDecimals(text.replaceAll('.', '').replace(',', '.'));
  }
  return undefined;
}

function dropEmptyDecimals(digits: string): string {
  return digits.includes('.') ? digits.replace(/\.?0+$/, '') : digits;
}
