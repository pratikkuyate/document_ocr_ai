import { formatLocation, type Analysis, type Citation } from '@workbench/shared';
import {
  AGREEMENT_LABELS,
  checkedDocuments,
  describeOcr,
  describeRejected,
  factsFor,
  filenameOf,
  FINDING_SECTIONS,
  findingsOf,
  ocrConfidenceOf,
  partlyRead,
  PROVIDER_LABELS,
} from './results';

const UNVERIFIED = '**Unverified**';

/**
 * Document text is untrusted. Escaping it stops a quote from turning into a
 * link, an image or extra table cells where the Markdown is pasted.
 */
function escape(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_{}[\]<>|~&!]/g, '\\$&')
    .replace(/^([#+-])/, '\\$1')
    .replace(/^(\d+)([.)])/, '$1\\$2')
    // Stops bare web addresses from becoming links.
    .replace(/\b(https?|ftp):\/\//gi, '$1:\\/\\/')
    .replace(/\bwww\./gi, 'www\\.');
}

function source(analysis: Analysis, citation: Citation): string {
  const filename = escape(filenameOf(analysis, citation.documentId));
  const flag = citation.verified ? '' : ` ${UNVERIFIED}`;
  const confidence = ocrConfidenceOf(analysis, citation.documentId);
  const ocr = confidence === null ? '' : ` (${describeOcr(confidence)})`;
  return `${filename}, ${formatLocation(citation.location)}: "${escape(citation.quote)}"${ocr}${flag}`;
}

export function toMarkdown(analysis: Analysis): string {
  const documents = checkedDocuments(analysis);
  const failed = analysis.documents.filter((document) => document.status === 'failed');
  const lines: string[] = ['# Document comparison', ''];
  lines.push(`**Instruction:** ${escape(analysis.instruction)}`, '');
  lines.push(`**Produced by:** ${PROVIDER_LABELS[analysis.provider]}`, '');
  if (analysis.error) lines.push(`**Problem:** ${escape(analysis.error)}`, '');

  if (failed.length > 0) {
    lines.push('## Documents that could not be analysed', '');
    for (const { filename, error } of failed) lines.push(`- ${escape(filename)}: ${escape(error ?? '')}`);
    lines.push('');
  }

  const partial = partlyRead(analysis);
  if (partial.length > 0) {
    lines.push('## Documents that were only partly read', '');
    for (const { filename, warning } of partial) lines.push(`- ${escape(filename)}: ${escape(warning ?? '')}`);
    lines.push('');
  }

  if (analysis.status === 'completed') {
    lines.push('## AI interpretation', '', escape(analysis.summary ?? ''), '');
    for (const { kind, title, none } of FINDING_SECTIONS) {
      lines.push(`### ${title}`, '');
      const findings = findingsOf(analysis, kind);
      if (findings.length === 0) lines.push(none);
      for (const finding of findings) {
        lines.push(`- ${escape(finding.summary)}`);
        for (const citation of finding.citations) lines.push(`  - Source: ${source(analysis, citation)}`);
        if (kind === 'missing') {
          const names = finding.checkedDocumentIds.map((id) => escape(filenameOf(analysis, id)));
          lines.push(`  - Documents checked: ${names.join(', ')}`);
        }
      }
      lines.push('');
    }
    const rejected = describeRejected(analysis.rejectedFindings);
    if (rejected) lines.push(rejected, '');
  }

  if (documents.length > 0 && analysis.comparison.length > 0) {
    const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
    lines.push('## Extracted facts', '');
    lines.push(row(['Field', 'Result', ...documents.map(({ filename }) => escape(filename))]));
    lines.push(row(['---', '---', ...documents.map(() => '---')]));
    for (const { field, label, agreement } of analysis.comparison) {
      const cells = documents.map(({ documentId }) => {
        const facts = factsFor(analysis, documentId, field);
        if (facts.length === 0) return 'Not found';
        return facts
          .map((fact) => {
            const flag = fact.verified ? '' : ` ${UNVERIFIED}`;
            return `${escape(fact.value)} (${formatLocation(fact.location)})${flag}`;
          })
          .join('; ');
      });
      lines.push(row([escape(label), AGREEMENT_LABELS[agreement], ...cells]));
    }
    lines.push('', '### Sources', '');
    for (const { field, label } of analysis.comparison) {
      for (const { documentId } of documents) {
        for (const fact of factsFor(analysis, documentId, field)) {
          lines.push(`- ${escape(label)}: ${source(analysis, fact)}`);
        }
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}
