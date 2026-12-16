import {
  MONTHS,
  PREFERRED_FIELDS,
  valuesMatch,
  type ComparisonRow,
  type Fact,
} from '@workbench/shared';

const preferredFields: readonly string[] = PREFERRED_FIELDS;

/** One row per field, with the preferred fields first. Uses only the facts. */
export function compareFacts(facts: Fact[]): ComparisonRow[] {
  const byField = new Map<string, Fact[]>();
  // Expect the preferred fields only when these look like company documents.
  // Otherwise every set of other documents would be "missing" a licence number.
  if (facts.some((fact) => preferredFields.includes(fact.field))) {
    for (const field of preferredFields) byField.set(field, []);
  }
  for (const fact of facts) {
    const sameField = byField.get(fact.field);
    if (sameField) sameField.push(fact);
    else byField.set(fact.field, [fact]);
  }
  return Array.from(byField, ([field, found]) => ({
    field,
    label: toLabel(field),
    agreement: agreementOf(found),
  }));
}

function agreementOf(facts: Fact[]): ComparisonRow['agreement'] {
  if (facts.length === 0) return 'missing';
  if (!allMatch(facts)) return 'different';
  return new Set(facts.map((fact) => fact.documentId)).size > 1 ? 'match' : 'single';
}

export function allMatch(facts: Pick<Fact, 'value'>[]): boolean {
  return facts.every((a, index) => facts.slice(index + 1).every((b) => valuesMatch(a.value, b.value)));
}

/** "revenue_november_2024" becomes "Revenue November 2024". */
function toLabel(field: string): string {
  return field
    .split('_')
    .map((word, index) =>
      index === 0 || MONTHS.includes(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word,
    )
    .join(' ');
}
