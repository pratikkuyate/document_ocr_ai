import { describe, expect, it } from 'vitest';
import { toMarkdown } from './markdown';
import { createAnalysis, createFact } from './test/fixture';

describe('toMarkdown', () => {
  it('includes the findings, the table and a source for everything', () => {
    expect(toMarkdown(createAnalysis())).toBe(`# Document comparison

**Instruction:** Compare the names

**Produced by:** Made with Google Gemini. AI can be wrong, so check the sources.

## Documents that could not be analysed

- c.pdf: It is damaged.

## AI interpretation

The names differ.

### Discrepancies

- Two names are used.
  - Source: a.txt, line 3: "Company name: Acme Ltd"
  - Source: b.txt, line 3: "Company name: Other Ltd" **Unverified**

### Missing information

- No licence number was found.
  - Documents checked: a.txt, b.txt

### Insights

No other insights.

1 finding was left out because the extracted facts did not support it.

## Extracted facts

| Field | Result | a.txt | b.txt |
| --- | --- | --- | --- |
| Company name | Different | Acme Ltd (line 3) | Other Ltd (line 3) **Unverified** |
| Licence number | Missing | Not found | Not found |

### Sources

- Company name: a.txt, line 3: "Company name: Acme Ltd"
- Company name: b.txt, line 3: "Company name: Other Ltd" **Unverified**
`);
  });

  it('says when a document was only partly read', () => {
    const analysis = createAnalysis();
    const [first, ...others] = analysis.documents;
    if (!first) throw new Error('no document');
    const documents = [{ ...first, warning: 'Page 2 has no text.' }, ...others];
    expect(toMarkdown({ ...analysis, documents })).toContain(
      '## Documents that were only partly read\n\n- a.txt: Page 2 has no text.\n',
    );
  });

  it('says when a source was read by OCR', () => {
    const analysis = createAnalysis();
    const documents = analysis.documents.map((document) => ({ ...document, ocrConfidence: 91 }));
    expect(toMarkdown({ ...analysis, documents })).toContain(
      'a.txt, line 3: "Company name: Acme Ltd" (Read by OCR, please check (91% confidence))',
    );
  });

  it('does not let document text become links, images, HTML or table cells', () => {
    const hostile = '![x](http://evil.test/?q) <img src=x> a | b\n# Title www.evil.test';
    const base = createAnalysis();
    const [document] = base.documents;
    if (!document) throw new Error('fixture');
    const markdown = toMarkdown({
      ...base,
      documents: [{ ...document, facts: [createFact('a', hostile)] }],
      findings: [],
    });
    const row = markdown.split('\n').find((line) => line.startsWith('| Company name'));
    expect(row).toContain('\\!\\[x\\](http:\\/\\/evil.test/?q) \\<img src=x\\> a \\| b # Title www\\.evil.test');
    expect(row?.match(/(?<!\\)\|/g)).toHaveLength(4);
  });

  it('keeps the facts but leaves out the interpretation when the comparison failed', () => {
    const markdown = toMarkdown(
      createAnalysis({ status: 'failed', error: 'The AI is busy.', summary: null, findings: [] }),
    );
    expect(markdown).toContain('**Problem:** The AI is busy.');
    expect(markdown).not.toContain('AI interpretation');
    expect(markdown).toContain('| Company name | Different |');
  });
});
