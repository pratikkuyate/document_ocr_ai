import { formatLocation, type Analysis, type Finding } from '@workbench/shared';
import { useEffect, useRef, useState } from 'react';
import { toMarkdown } from '../markdown';
import {
  describeRejected,
  filenameOf,
  FINDING_SECTIONS,
  findingsOf,
  ocrConfidenceOf,
  partlyRead,
  PROVIDER_LABELS,
  type Source,
} from '../results';
import { Charts } from './Charts';
import { ComparisonTable } from './ComparisonTable';
import { SourceDialog } from './SourceDialog';

interface Props {
  analysis: Analysis;
}

export function Results({ analysis }: Props) {
  const [source, setSource] = useState<Source | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Moves keyboard and screen reader users to the new results.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    // Focus alone can leave the results at the bottom edge of a small screen.
    heading.current?.scrollIntoView({ block: 'start' });
  }, [analysis.id]);

  const failed = analysis.documents.filter((document) => document.status === 'failed');
  const partial = partlyRead(analysis);
  const rejected = describeRejected(analysis.rejectedFindings);

  return (
    <section className="results" aria-labelledby="results-heading">
      <header className="results-header">
        <div>
          <h2 id="results-heading" ref={heading} tabIndex={-1}>
            Results
          </h2>
          <p className="instruction">{analysis.instruction}</p>
          <p className="hint">{PROVIDER_LABELS[analysis.provider]}</p>
        </div>
        <CopyButton key={analysis.id} analysis={analysis} />
      </header>

      {analysis.error && (
        <p role="alert" className="message error">
          {analysis.error}
        </p>
      )}
      {failed.length > 0 && (
        <div className="message warning">
          <p>
            {failed.length === 1
              ? '1 document could not be analysed and is not included:'
              : `${failed.length} documents could not be analysed and are not included:`}
          </p>
          <ul>
            {failed.map(({ documentId, filename, error }) => (
              <li key={documentId}>
                <strong>{filename}</strong>: {error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {partial.length > 0 && (
        <div className="message warning">
          <p>Not all of these documents could be read, so information may be missing:</p>
          <ul>
            {partial.map(({ documentId, filename, warning }) => (
              <li key={documentId}>
                <strong>{filename}</strong>: {warning}
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.status === 'completed' && <Overview analysis={analysis} />}

      {analysis.status === 'completed' && (
        <section className="panel interpretation" aria-labelledby="interpretation-heading">
          <h3 id="interpretation-heading">AI interpretation</h3>
          <p className="hint">Conclusions drawn from the extracted facts. Check the sources.</p>
          <p className="summary">{analysis.summary}</p>
          {FINDING_SECTIONS.map(({ kind, title, none }) => {
            const findings = findingsOf(analysis, kind);
            return (
              <section key={kind} aria-labelledby={`${kind}-heading`}>
                <h4 id={`${kind}-heading`}>
                  {title} <span className="count">({findings.length})</span>
                </h4>
                {findings.length === 0 ? (
                  <p className="empty">{none}</p>
                ) : (
                  <ul className={`findings ${kind}`}>
                    {findings.map((finding, index) => (
                      <FindingItem
                        key={index}
                        analysis={analysis}
                        finding={finding}
                        onShowSource={setSource}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {rejected && <p className="hint">{rejected}</p>}
        </section>
      )}

      <Charts analysis={analysis} onShowSource={setSource} />

      {analysis.comparison.length > 0 && (
        <section className="panel" aria-labelledby="facts-heading">
          <h3 id="facts-heading">Extracted facts</h3>
          <p className="hint">Read from the documents, as written. Choose a value to see its source.</p>
          <p className="hint scroll-hint">Scroll the table sideways to see every document.</p>
          <ComparisonTable analysis={analysis} onShowSource={setSource} />
        </section>
      )}

      {source && <SourceDialog source={source} onClose={() => setSource(null)} />}
    </section>
  );
}

/** The numbers at a glance. Each one leads to its part of the results. */
function Overview({ analysis }: Props) {
  const matching = analysis.comparison.filter(({ agreement }) => agreement === 'match').length;
  const items = [
    ...FINDING_SECTIONS.map(({ kind, title }) => ({
      kind,
      title,
      count: findingsOf(analysis, kind).length,
      target: `${kind}-heading`,
    })),
    // Without a table there is nothing to lead to.
    ...(analysis.comparison.length > 0
      ? [{ kind: 'match', title: 'Matching fields', count: matching, target: 'facts-heading' }]
      : []),
  ];
  return (
    <ul className="overview" aria-label="Overview">
      {items.map(({ kind, title, count, target }, index) => (
        <li key={kind} className={kind} style={{ animationDelay: `${150 + index * 90}ms` }}>
          <a href={`#${target}`}>
            <strong>{count}</strong> {title}
          </a>
        </li>
      ))}
    </ul>
  );
}

interface FindingItemProps {
  analysis: Analysis;
  finding: Finding;
  onShowSource: (source: Source) => void;
}

function FindingItem({ analysis, finding, onShowSource }: FindingItemProps) {
  return (
    <li>
      <p>{finding.summary}</p>
      {finding.kind === 'missing' && (
        <p className="hint">
          Documents checked:{' '}
          {finding.checkedDocumentIds.map((id) => filenameOf(analysis, id)).join(', ')}
        </p>
      )}
      {finding.citations.length > 0 && (
        <ul className="citations" aria-label="Sources">
          {finding.citations.map((citation, index) => {
            const filename = filenameOf(analysis, citation.documentId);
            const ocrConfidence = ocrConfidenceOf(analysis, citation.documentId);
            return (
              <li key={index}>
                <button type="button" onClick={() => onShowSource({ filename, ocrConfidence, citation })}>
                  {filename}, {formatLocation(citation.location)}
                </button>
                {!citation.verified && <span className="tag bad">Unverified</span>}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function CopyButton({ analysis }: { analysis: Analysis }) {
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(analysis));
      setMessage('Copied, including sources.');
    } catch {
      setMessage('Your browser did not allow copying.');
    }
  }

  return (
    <div className="copy">
      <button type="button" className="button secondary" onClick={() => void copy()}>
        Copy as Markdown
      </button>
      <span role="status" className="hint">
        {message}
      </span>
    </div>
  );
}
