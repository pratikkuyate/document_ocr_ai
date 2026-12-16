import { MAX_INSTRUCTION_LENGTH } from '@workbench/shared';
import type { FormEvent } from 'react';

const EXAMPLES = [
  'Compare these documents. List every difference and any missing information.',
  'Check that the company name and registered address are the same in every document.',
  'Compare the annual revenue in these documents.',
];

interface Props {
  instruction: string;
  aiReady: boolean;
  selectedCount: number;
  analysing: boolean;
  onChange: (instruction: string) => void;
  onSubmit: () => void;
}

export function InstructionPanel(props: Props) {
  const { instruction, aiReady, selectedCount, analysing } = props;
  const blocker = findBlocker(props);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!blocker && !analysing) props.onSubmit();
  }

  return (
    <section className="panel" aria-labelledby="instruction-heading">
      <h2 id="instruction-heading">2. Instruction</h2>
      <form onSubmit={handleSubmit}>
        <label htmlFor="instruction">What should be compared?</label>
        <textarea
          id="instruction"
          rows={4}
          maxLength={MAX_INSTRUCTION_LENGTH}
          value={instruction}
          onChange={(event) => props.onChange(event.target.value)}
        />
        <p id="examples-label" className="hint">
          Or start from an example:
        </p>
        <ul className="examples" aria-labelledby="examples-label">
          {EXAMPLES.map((example) => (
            <li key={example}>
              <button type="button" onClick={() => props.onChange(example)}>
                {example}
              </button>
            </li>
          ))}
        </ul>
        {aiReady ? (
          <p className="message warning">
            Google Gemini does the analysis. The text and names of the selected documents, and your
            instruction, will be sent to Google. On its free tier, Google may use them to improve its
            products and people may review them. Do not use confidential documents.
          </p>
        ) : (
          <p className="message error">
            Google Gemini is not set up on this server, so documents cannot be analysed yet.
          </p>
        )}
        <div className="submit-row">
          <button
            type="submit"
            className="button"
            disabled={blocker !== null || analysing}
            aria-describedby="submit-hint"
          >
            {analysing ? 'Analysing…' : 'Analyse'}
          </button>
          <span id="submit-hint" className="hint">
            {blocker ?? `${selectedCount} ${selectedCount === 1 ? 'document' : 'documents'} selected`}
          </span>
        </div>
      </form>
    </section>
  );
}

/** Why the analysis cannot start yet, or null if it can. */
function findBlocker({ aiReady, selectedCount, instruction }: Props): string | null {
  if (!aiReady) return 'Analysis is not available.';
  if (selectedCount === 0) return 'Select at least one document.';
  if (instruction.trim() === '') return 'Type an instruction or choose an example.';
  return null;
}
