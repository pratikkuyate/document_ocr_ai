import type { Chunk, Fact, FileType } from '@workbench/shared';
import { askForValid } from '../llm/ask';
import { extractedFactsSchema, type ExtractedFact } from '../llm/output';
import type { LlmProvider } from '../llm/provider';
import { checkQuote } from './quotes';
import { valuesMatch } from './values';

/** About 10,000 tokens: few requests for long documents, but still easy to read closely. */
export const MAX_BATCH_CHARACTERS = 40_000;

/**
 * Reads the facts from one document. Every chunk is sent, in as many batches as
 * needed. If any batch fails the whole document fails, because its missing
 * fields could then no longer be trusted.
 */
export async function extractFacts(
  provider: LlmProvider,
  instruction: string,
  fileType: FileType,
  chunks: Chunk[],
  maxBatchCharacters = MAX_BATCH_CHARACTERS,
): Promise<Fact[]> {
  const facts: Fact[] = [];
  for (const batch of toBatches(chunks, maxBatchCharacters)) {
    // Short ids, because an AI makes mistakes when it has to copy long ones.
    const byId = new Map(batch.map((chunk, index) => [`c${index + 1}`, chunk]));
    const input = {
      instruction,
      fileType,
      chunks: Array.from(byId, ([id, { text, context }]) => ({ id, text, context })),
    };
    const answer = await askForValid(
      (feedback) => provider.extractFacts(input, feedback),
      extractedFactsSchema(new Set(byId.keys())),
    );
    for (const extracted of answer.facts) {
      const chunk = byId.get(extracted.chunkId);
      if (chunk) addFact(facts, toFact(extracted, chunk));
    }
  }
  return facts;
}

export function toBatches(chunks: Chunk[], maxCharacters: number): Chunk[][] {
  const batches: Chunk[][] = [];
  let size = 0;
  for (const chunk of chunks) {
    const length = chunk.text.length + (chunk.context?.length ?? 0);
    const current = batches.at(-1);
    if (current && size + length <= maxCharacters) {
      current.push(chunk);
      size += length;
    } else {
      batches.push([chunk]);
      size = length;
    }
  }
  return batches;
}

/** The server decides the document, the location and whether the quote is real. */
function toFact(extracted: ExtractedFact, chunk: Chunk): Fact {
  const { field, label, value, category, quote } = extracted;
  return {
    field,
    label,
    value,
    category,
    documentId: chunk.documentId,
    chunkId: chunk.id,
    quote,
    ...checkQuote(chunk, quote, value),
  };
}

/** Keeps one copy of a repeated fact, preferring a verified one. Different values all stay. */
function addFact(facts: Fact[], fact: Fact): void {
  const index = facts.findIndex(
    (other) => other.field === fact.field && valuesMatch(other.value, fact.value),
  );
  const existing = facts[index];
  if (!existing) facts.push(fact);
  else if (!existing.verified && fact.verified) facts[index] = fact;
}
