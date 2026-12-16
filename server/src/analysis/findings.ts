import type { Citation, Fact, Finding } from '@workbench/shared';
import type { SuggestedFinding } from '../llm/output';
import { allMatch } from './compare';

/**
 * Turns the AI's suggestions into findings. The AI only names facts, so every
 * citation is copied from a real fact and cannot point to an unknown document
 * or chunk. Suggestions that the facts contradict are rejected.
 */
export function buildFindings(
  suggestions: SuggestedFinding[],
  factsById: ReadonlyMap<string, Fact>,
  checkedDocumentIds: string[],
): { findings: Finding[]; rejected: number } {
  const findings: Finding[] = [];
  const allFacts = [...factsById.values()];
  for (const { kind, field, summary, factIds } of suggestions) {
    const facts = [...new Set(factIds)].map((id) => factsById.get(id));
    if (!facts.every((fact) => fact !== undefined)) continue;
    if (!isSupported(kind, field, facts, allFacts)) continue;
    findings.push({ kind, field, summary, citations: facts.map(toCitation), checkedDocumentIds });
  }
  return { findings, rejected: suggestions.length - findings.length };
}

function isSupported(
  kind: Finding['kind'],
  field: string | null,
  cited: Fact[],
  allFacts: Fact[],
): boolean {
  switch (kind) {
    case 'discrepancy': {
      // It needs two sides, and "5,000,000" against "5000000" is not a difference.
      const sameField = cited.every((fact) => fact.field === cited[0]?.field);
      return cited.length >= 2 && !(sameField && allMatch(cited));
    }
    case 'missing':
      // Missing means that none of the checked documents has it.
      return field !== null && allFacts.every((fact) => fact.field !== field);
    case 'insight':
      return cited.length > 0;
  }
}

function toCitation({ documentId, chunkId, quote, location, verified }: Fact): Citation {
  return { documentId, chunkId, quote, location, verified };
}
