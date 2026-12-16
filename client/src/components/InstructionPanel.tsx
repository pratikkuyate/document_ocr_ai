import { MAX_INSTRUCTION_LENGTH, type ProviderName } from '@workbench/shared';
import type { FormEvent } from 'react';

const EXAMPLES = [
  'Compare these documents. List every difference and any missing information.',
  'Check that the company name and registered address are the same in every document.',
  'Compare the annual revenue in these documents.',
];

const CHOICES: Readonly<Record<ProviderName, string>> = {
  mock: 'Demo mode: fixed rules, no real AI',
  gemini: 'Google Gemini',
};

interface Props {
  instruction: string;
  provider: ProviderName;
  /** The ones this server can use. */
  providers: ProviderName[];
  selectedCount: number;
  analysing: boolean;
  onChange: (instruction: string) => void;
  onChooseProvider: (provider: ProviderName) => void;
  onSubmit: () => void;
}

export function InstructionPanel(props: Props) {
  const { instruction, provider, providers, selectedCount, analysing } = props;
  const blocker =
    selectedCount === 0
      ? 'Select at least one document.'
      : instruction.trim() === ''
        ? 'Type an instruction or choose an example.'
        : null;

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
        {providers.length > 1 && (
          <fieldset>
            <legend>Analyse with</legend>
            {providers.map((name) => (
              <label key={name} className="choice">
                <input
                  type="radio"
                  name="provider"
                  checked={provider === name}
                  onChange={() => props.onChooseProvider(name)}
                />
                {CHOICES[name]}
              </label>
            ))}
            {provider === 'gemini' && (
              <p className="message warning">
                The text and names of the selected documents, and your instruction, will be sent to
                Google. On its free tier, Google may use them to improve its products and people may
                review them. Do not use confidential documents.
              </p>
            )}
          </fieldset>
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
