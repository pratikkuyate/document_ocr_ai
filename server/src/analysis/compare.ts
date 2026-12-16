import { PREFERRED_FIELDS, type ComparisonRow, type Fact } from '@workbench/shared';
import { valuesMatch } from './values';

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

/** "licence_expiry_date" becomes "Licence expiry date". */
function toLabel(field: string): string {
  const words = field.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
