import type { AnalysedDocument, Analysis, Chunk, Document, Fact } from '@workbench/shared';
import { askForValid } from '../llm/ask';
import { comparisonOutputSchema } from '../llm/output';
import { LlmError, type LlmProvider } from '../llm/provider';
import { compareFacts } from './compare';
import { extractFacts } from './extractFacts';
import { buildFindings } from './findings';

export interface DocumentToAnalyse {
  document: Document;
  chunks: Chunk[];
}

export type AnalysisResult = Omit<Analysis, 'id' | 'instruction' | 'provider' | 'createdAt'>;

/**
 * Stage 1 reads the facts of each document in separate AI calls. Stage 2
 * compares those facts without seeing the documents. A document that fails is
 * reported and the others continue.
 */
export async function analyse(
  provider: LlmProvider,
  instruction: string,
  selected: DocumentToAnalyse[],
): Promise<AnalysisResult> {
  const documents = await Promise.all(
    selected.map((item) => analyseDocument(provider, instruction, item)),
  );
  const checked = documents.filter((document) => document.status === 'completed');
  const facts = checked.flatMap((document) => document.facts);
  const result = {
    documents,
    comparison: compareFacts(facts),
    summary: null,
    findings: [],
    rejectedFindings: 0,
  };

  if (checked.length === 0) {
    return { ...result, status: 'failed', error: 'None of the selected documents could be analysed.' };
  }
  if (facts.length === 0) {
    return { ...result, status: 'failed', error: 'Nothing that answers this instruction was found in the selected documents.' };
  }

  const factsById = new Map<string, Fact>(facts.map((fact, index) => [`f${index + 1}`, fact]));
  const shortIds = new Map(checked.map(({ documentId }, index) => [documentId, `d${index + 1}`]));
  const shortId = (documentId: string) => shortIds.get(documentId) ?? documentId;
  const input = {
    instruction,
    documents: checked.map(({ documentId, filename }) => ({ id: shortId(documentId), filename })),
    facts: Array.from(factsById, ([id, { documentId, field, label, value, quote, verified }]) => ({
      id,
      documentId: shortId(documentId),
      field,
      label,
      value,
      quote: verified ? quote : null,
    })),
    comparison: result.comparison,
  };
  try {
    const answer = await askForValid(
      (feedback) => provider.compareFacts(input, feedback),
      comparisonOutputSchema,
    );
    const { findings, rejected } = buildFindings(
      answer.findings,
      factsById,
      checked.map((document) => document.documentId),
    );
    return {
      ...result,
      status: 'completed',
      error: null,
      summary: answer.summary,
      findings,
      rejectedFindings: rejected,
    };
  } catch (error) {
    // The facts and the comparison table are still useful without the findings.
    return { ...result, status: 'failed', error: describeFailure(error) };
  }
}

async function analyseDocument(
  provider: LlmProvider,
  instruction: string,
  { document, chunks }: DocumentToAnalyse,
): Promise<AnalysedDocument> {
  const base = {
    documentId: document.id,
    filename: document.filename,
    warning: document.warning,
    ocrConfidence: document.ocrConfidence,
  };
  if (document.status === 'failed') {
    const error = document.error ?? 'This file could not be read.';
    return { ...base, status: 'failed', error, facts: [] };
  }
  try {
    const facts = await extractFacts(provider, instruction, document.fileType, chunks);
    return { ...base, status: 'completed', error: null, facts };
  } catch (error) {
    return { ...base, status: 'failed', error: describeFailure(error), facts: [] };
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof LlmError) return error.message;
  // Other messages could contain document text, so log only the error type.
  console.error('Analysis step failed:', error instanceof Error ? error.name : typeof error);
  return 'Something went wrong during the analysis. Please try again.';
}
