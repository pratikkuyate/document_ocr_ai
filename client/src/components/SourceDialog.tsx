import { formatLocation } from '@workbench/shared';
import { useEffect, useRef } from 'react';
import { describeOcr, type Source } from '../results';

interface Props {
  source: Source;
  onClose: () => void;
}

/** A native dialog, so Escape, focus and screen readers work without extra code. */
export function SourceDialog({ source, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const { filename, ocrConfidence, citation } = source;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="source-heading"
      onClose={onClose}
      onClick={(event) => {
        // The dialog itself is only hit when the click is on the backdrop.
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="dialog-body">
        <h2 id="source-heading">Source</h2>
        <dl>
          <dt>File</dt>
          <dd>{filename}</dd>
          <dt>Location</dt>
          <dd>{formatLocation(citation.location)}</dd>
          <dt>Quote</dt>
          <dd>
            <blockquote>
              {citation.verified ? <mark>{citation.quote}</mark> : citation.quote}
            </blockquote>
          </dd>
        </dl>
        {ocrConfidence !== null && (
          <p className="message warning">
            {describeOcr(ocrConfidence)}. The quote is compared with the recognised text, not with
            the image itself.
          </p>
        )}
        {citation.verified ? (
          <p className="message good">This quote was found in the {ocrConfidence === null ? 'document' : 'recognised text'}.</p>
        ) : (
          <p className="message error">
            Unverified: this quote or its value could not be found in the document. Please check the
            original.
          </p>
        )}
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
