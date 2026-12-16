import type { ComparisonRow, Fact, FileType, ProviderName } from '@workbench/shared';

/** Stage 1: one batch of chunks from one document. */
export interface ExtractFactsInput {
  instruction: string;
  fileType: FileType;
  chunks: { id: string; text: string; context: string | null }[];
}

export interface NumberedFact extends Pick<Fact, 'documentId' | 'field' | 'label' | 'value'> {
  /** Short id that findings use to say which facts they are based on. */
  id: string;
  /** Shows what the value belongs to, such as its month. Null if it was not verified. */
  quote: string | null;
}

/** Stage 2: the facts of every document, and no other text from the documents. */
export interface CompareFactsInput {
  instruction: string;
  documents: { id: string; filename: string }[];
  facts: NumberedFact[];
  /** Which fields match or differ, already worked out by code. */
  comparison: ComparisonRow[];
}

/**
 * An AI service. Results are unknown on purpose: the caller must check them
 * before use. feedback is set when the previous answer was not valid, and says
 * what was wrong with it.
 */
export interface LlmProvider {
  readonly name: ProviderName;
  extractFacts(input: ExtractFactsInput, feedback?: string): Promise<unknown>;
  compareFacts(input: CompareFactsInput, feedback?: string): Promise<unknown>;
}

/** A failed AI call. The message is safe to show to users. */
export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmError';
  }
}
