import type { Chunk, Fact, FileType } from '@workbench/shared';
import { askForValid } from '../llm/ask';
import { extractedFactsSchema, type ExtractedFact } from '../llm/output';
import { LlmError, type LlmProvider } from '../llm/provider';
import { checkQuote } from './quotes';
import { matchKey, valuesMatch } from './values';

/** About 10,000 tokens: few requests for long documents, but still easy to read closely. */
export const MAX_BATCH_CHARACTERS = 40_000;

/** More than this cannot be compared usefully, and would keep the server busy for long. */
export const MAX_FACTS_PER_DOCUMENT = 1000;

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
  const facts = new FactList();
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
      if (chunk) facts.add(toFact(extracted, chunk));
    }
  }
  return facts.all;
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
class FactList {
  readonly all: Fact[] = [];
  /** Positions in the list, by field and value. Comparing every pair would be too slow. */
  private readonly positions = new Map<string, number[]>();

  add(fact: Fact): void {
    const key = `${fact.field} ${matchKey(fact.value)}`;
    const candidates = this.positions.get(key) ?? [];
    for (const position of candidates) {
      const existing = this.all[position];
      if (!existing || !valuesMatch(existing.value, fact.value)) continue;
      if (!existing.verified && fact.verified) this.all[position] = fact;
      return;
    }
    if (this.all.length >= MAX_FACTS_PER_DOCUMENT) {
      // Refused instead of cut short, because leaving facts out would be misleading.
      throw new LlmError(
        `This document has more than ${MAX_FACTS_PER_DOCUMENT.toLocaleString('en-GB')} separate facts, which is too many to compare.`,
      );
    }
    this.positions.set(key, [...candidates, this.all.length]);
    this.all.push(fact);
  }
}
