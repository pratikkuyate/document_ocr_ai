import { formatLocation, type Analysis } from '@workbench/shared';
import {
  AGREEMENT_LABELS,
  checkedDocuments,
  describeOcr,
  factsFor,
  type Source,
} from '../results';

interface Props {
  analysis: Analysis;
  onShowSource: (source: Source) => void;
}

export function ComparisonTable({ analysis, onShowSource }: Props) {
  const documents = checkedDocuments(analysis);
  return (
    // Focusable, so that a wide table can be scrolled with the keyboard.
    <div className="table-scroll" role="region" aria-label="Comparison table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Result</th>
            {documents.map(({ documentId, filename, ocrConfidence }) => (
              <th key={documentId} scope="col">
                {filename}
                {ocrConfidence !== null && (
                  <span className="ocr-note">{describeOcr(ocrConfidence)}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {analysis.comparison.map(({ field, label, agreement }) => (
            <tr key={field} className={agreement}>
              <th scope="row">{label}</th>
              <td>
                <span className={`tag ${agreement}`}>{AGREEMENT_LABELS[agreement]}</span>
              </td>
              {documents.map(({ documentId, filename, ocrConfidence }) => {
                const facts = factsFor(analysis, documentId, field);
                return (
                  <td key={documentId}>
                    {facts.length === 0 && <span className="not-found">Not found</span>}
                    {facts.map((fact, index) => (
                      <div key={index} className="fact">
                        <button
                          type="button"
                          className="value"
                          onClick={() => onShowSource({ filename, ocrConfidence, citation: fact })}
                        >
                          {fact.value}
                          <span className="location">{formatLocation(fact.location)}</span>
                        </button>
                        {!fact.verified && <span className="tag bad">Unverified</span>}
                      </div>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
