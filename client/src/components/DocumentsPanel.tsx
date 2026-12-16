import type { Document, Limits } from '@workbench/shared';
import { useId, type ChangeEvent } from 'react';
import { guessKind } from '../fileKind';
import { describeOcr } from '../results';
import { FileBadge } from './Art';

/** A file that is being sent, or that the server refused. */
export interface PendingUpload {
  key: string;
  filename: string;
  error: string | null;
}

interface Props {
  documents: Document[];
  uploads: PendingUpload[];
  limits: Limits;
  selectedIds: ReadonlySet<string>;
  uploading: boolean;
  notice: string | null;
  onUpload: (files: File[]) => void;
  onToggle: (id: string) => void;
  onDismiss: (key: string) => void;
}

export function DocumentsPanel(props: Props) {
  const { documents, uploads, limits, selectedIds, uploading, notice } = props;
  const inputId = useId();
  const megabytes = Number((limits.maxFileSizeBytes / (1024 * 1024)).toFixed(1));

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Cleared so that choosing the same file again still counts as a change.
    event.target.value = '';
    if (files.length > 0) props.onUpload(files);
  }

  return (
    <section className="panel documents-panel" aria-labelledby="documents-heading">
      <h2 id="documents-heading">1. Documents</h2>
      <div className="file-picker">
        <input
          id={inputId}
          type="file"
          multiple
          accept=".pdf,.txt,.csv,.png,.jpg,.jpeg"
          disabled={uploading}
          onChange={handleChange}
          aria-describedby={`${inputId}-hint`}
        />
        <label htmlFor={inputId} className="button">
          {uploading ? 'Uploading…' : 'Add files'}
        </label>
        <p id={`${inputId}-hint`} className="hint">
          PDF, TXT, CSV, PNG or JPEG, up to {megabytes} MB each and {limits.maxFilesPerUpload} at a
          time. Files are deleted after {limits.retentionHours} hours.
        </p>
      </div>
      {notice && (
        <p role="alert" className="message error">
          {notice}
        </p>
      )}

      {documents.length === 0 && uploads.length === 0 ? (
        <div className="documents-empty">
          <div className="badges">
            <FileBadge kind="pdf" />
            <FileBadge kind="csv" />
            <FileBadge kind="image" />
          </div>
          <p className="empty">No documents yet. Add two or more to compare them.</p>
        </div>
      ) : (
        <ul className="documents" aria-live="polite">
          {documents.map((document) => (
            <DocumentItem
              key={document.id}
              document={document}
              selected={selectedIds.has(document.id)}
              onToggle={() => props.onToggle(document.id)}
            />
          ))}
          {uploads.map(({ key, filename, error }) => (
            <li key={key} className={error ? 'failed' : 'uploading'}>
              <div className="document-row">
                <FileBadge kind={guessKind(filename)} />
                <span className="filename">{filename}</span>
                <span className={`tag ${error ? 'bad' : 'neutral'}`}>
                  {error ? 'Not uploaded' : 'Uploading…'}
                </span>
                {error && (
                  <button
                    type="button"
                    className="link"
                    aria-label={`Dismiss ${filename}`}
                    onClick={() => props.onDismiss(key)}
                  >
                    Dismiss
                  </button>
                )}
              </div>
              {error && <p className="detail">{error}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ItemProps {
  document: Document;
  selected: boolean;
  onToggle: () => void;
}

function DocumentItem({ document, selected, onToggle }: ItemProps) {
  const ready = document.status === 'ready';
  const ocr = document.ocrConfidence === null ? null : describeOcr(document.ocrConfidence);
  const detail = document.error ?? ([ocr, document.warning].filter(Boolean).join('. ') || null);
  const detailId = `detail-${document.id}`;
  return (
    <li className={ready ? undefined : 'failed'}>
      <div className="document-row">
        <FileBadge kind={document.fileType} />
        {ready ? (
          <label className="filename">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggle}
              aria-describedby={detail ? detailId : undefined}
            />
            {document.filename}
          </label>
        ) : (
          <span className="filename">{document.filename}</span>
        )}
        <span className={`tag ${ready ? 'good' : 'bad'}`}>{ready ? 'Ready' : 'Could not be read'}</span>
      </div>
      {detail && (
        <p id={detailId} className="detail">
          {detail}
        </p>
      )}
    </li>
  );
}
