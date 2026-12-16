// @vitest-environment jsdom
import type { Analysis, Document, ProviderName, UploadResult } from '@workbench/shared';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { createAnalysis, createDocument, createFact } from './test/fixture';

interface FakeServer {
  documents: Document[];
  /** Replies to uploads by filename. */
  uploads: Record<string, UploadResult>;
  analysis: () => Promise<Response>;
  saved: Analysis | null;
  providers: ProviderName[];
  requests: { path: string; method: string; body: unknown }[];
}

let server: FakeServer;

function error(status: number, message: string): Response {
  return Response.json({ error: { code: 'x', message } }, { status });
}

beforeEach(() => {
  server = {
    documents: [],
    uploads: {},
    analysis: async () => Response.json(createAnalysis(), { status: 201 }),
    saved: null,
    providers: ['mock'],
    requests: [],
  };
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    server.requests.push({ path, method, body: init?.body });
    if (path === '/api/documents' && method === 'GET') {
      const limits = { maxFileSizeBytes: 100, maxFilesPerUpload: 3, retentionHours: 24 };
      return Response.json({ documents: server.documents, limits, providers: server.providers });
    }
    if (path === '/api/documents' && init?.body instanceof FormData) {
      const file = init.body.get('files');
      const result = file instanceof File ? server.uploads[file.name] : undefined;
      return result ? Response.json({ results: [result] }) : error(500, 'Upload broke.');
    }
    if (path === '/api/analyses') return server.analysis();
    return server.saved ? Response.json(server.saved) : error(404, 'This analysis does not exist any more.');
  });
  // jsdom has no support for scrolling or for opening dialogs.
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const file = (name: string, size = 5) => new File(['x'.repeat(size)], name);
const analyseButton = () => screen.getByRole('button', { name: /^Analys/ });

async function runAnalysis() {
  const user = userEvent.setup();
  server.documents = [createDocument('a'), createDocument('b')];
  render(<App />);
  await user.click(await screen.findByRole('checkbox', { name: 'a.txt' }));
  await user.click(screen.getByRole('checkbox', { name: 'b.txt' }));
  await user.type(screen.getByRole('textbox'), 'Compare the names');
  await user.click(analyseButton());
  return user;
}

describe('loading', () => {
  it('shows a server error and can try again', async () => {
    const user = userEvent.setup();
    const working = fetch;
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not reach the server');
    vi.stubGlobal('fetch', working);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No documents yet/)).toBeTruthy();
    expect(screen.getByText('Results will appear here.')).toBeTruthy();
  });

  it('opens the analysis named in the address again after a reload', async () => {
    server.saved = createAnalysis();
    server.documents = [createDocument('a'), createDocument('b'), createDocument('other')];
    window.history.replaceState(null, '', `/?analysis=${server.saved.id}`);
    render(<App />);
    expect(await screen.findByText('The names differ.')).toBeTruthy();
    const ticked = screen.getAllByRole('checkbox', { checked: true });
    expect(ticked.map((box) => box.closest('label')?.textContent)).toEqual(['a.txt', 'b.txt']);
  });

  it('explains when that analysis has expired', async () => {
    window.history.replaceState(null, '', '/?analysis=gone');
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('does not exist any more');
    expect(window.location.search).toBe('');
  });
});

describe('uploading', () => {
  it('shows a status or an error for every file, and selects those that are ready', async () => {
    const user = userEvent.setup();
    server.uploads = {
      'good.txt': { outcome: 'stored', document: createDocument('good', { warning: 'Page 2 is blank.' }) },
      'corrupt.pdf': {
        outcome: 'stored',
        document: createDocument('bad', { filename: 'corrupt.pdf', status: 'failed', error: 'It is damaged.' }),
      },
      'fake.pdf': {
        outcome: 'rejected',
        filename: 'fake.pdf',
        error: { code: 'content_mismatch', message: 'This is not a PDF.' },
      },
    };
    render(<App />);
    await user.upload(await screen.findByLabelText('Add files'), [
      file('corrupt.pdf'),
      file('fake.pdf'),
      file('good.txt'),
    ]);

    const good = await screen.findByRole('checkbox', { name: 'good.txt' });
    expect((good as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Page 2 is blank.')).toBeTruthy();
    expect(screen.getByText('It is damaged.')).toBeTruthy();
    expect(screen.getByText('This is not a PDF.')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    // One request per file.
    expect(server.requests.filter(({ method }) => method === 'POST')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Dismiss fake.pdf' }));
    expect(screen.queryByText('This is not a PDF.')).toBeNull();
  });

  it('does not send a file that is too large, and continues after a failed request', async () => {
    const user = userEvent.setup();
    server.uploads = { 'good.txt': { outcome: 'stored', document: createDocument('good') } };
    render(<App />);
    await user.upload(await screen.findByLabelText('Add files'), [
      file('big.txt', 101),
      file('breaks.txt'),
      file('good.txt'),
    ]);
    expect(await screen.findByRole('checkbox', { name: 'good.txt' })).toBeTruthy();
    expect(screen.getByText('This file is larger than the limit.')).toBeTruthy();
    expect(screen.getByText('Upload broke.')).toBeTruthy();
    expect(server.requests.filter(({ method }) => method === 'POST')).toHaveLength(2);
  });

  it('explains when too many files are chosen', async () => {
    const user = userEvent.setup();
    render(<App />);
    const files = ['1.txt', '2.txt', '3.txt', '4.txt'].map((name) => file(name));
    await user.upload(await screen.findByLabelText('Add files'), files);
    expect(screen.getByRole('alert').textContent).toBe('Choose up to 3 files at a time.');
  });
});

describe('analysing', () => {
  it('needs a document and an instruction, and offers examples', async () => {
    const user = userEvent.setup();
    server.documents = [createDocument('a')];
    render(<App />);
    const checkbox = await screen.findByRole('checkbox', { name: 'a.txt' });
    expect(analyseButton()).toHaveProperty('disabled', true);
    expect(screen.getByText('Select at least one document.')).toBeTruthy();
    await user.click(checkbox);
    expect(screen.getByText(/Type an instruction/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Compare the annual revenue in these documents.' }));
    expect(screen.getByRole('textbox')).toHaveProperty('value', 'Compare the annual revenue in these documents.');
    expect(analyseButton()).toHaveProperty('disabled', false);
  });

  it('starts with Gemini, and lets the user choose demo mode', async () => {
    server.providers = ['mock', 'gemini'];
    server.analysis = async () =>
      Response.json(createAnalysis({ provider: 'gemini' }), { status: 201 });
    const sent = () =>
      server.requests
        .filter(({ path }) => path === '/api/analyses')
        .map(({ body }) => JSON.parse(String(body)).provider);
    const user = await runAnalysis();
    expect(sent()).toEqual(['gemini']);
    expect(await screen.findByText(/Made with Google Gemini/)).toBeTruthy();

    server.analysis = async () => Response.json(createAnalysis({ provider: 'mock' }), { status: 201 });
    await user.click(screen.getByRole('radio', { name: /Demo mode/ }));
    await user.click(analyseButton());
    expect(sent()).toEqual(['gemini', 'mock']);
    expect(await screen.findByText(/Demo mode: made with fixed rules/)).toBeTruthy();
  });

  it('offers no choice when the server only has demo mode', async () => {
    render(<App />);
    await screen.findByText(/No documents yet/);
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows progress, then labelled results with unverified facts flagged', async () => {
    let finish = () => {};
    const waiting = new Promise<void>((resolve) => (finish = resolve));
    const reply = server.analysis;
    server.analysis = async () => {
      await waiting;
      return reply();
    };
    await runAnalysis();
    expect(screen.getByText(/Reading the documents/)).toBeTruthy();
    expect(analyseButton()).toHaveProperty('disabled', true);
    finish();

    const interpretation = await screen.findByRole('region', { name: 'AI interpretation' });
    expect(within(interpretation).getByText('Two names are used.')).toBeTruthy();
    expect(within(interpretation).getByText('Documents checked: a.txt, b.txt')).toBeTruthy();
    expect(within(interpretation).getByText(/1 finding was left out/)).toBeTruthy();

    const facts = screen.getByRole('region', { name: 'Extracted facts' });
    const row = within(facts).getByRole('row', { name: /^Company name/ });
    expect(within(row).getByText('Different')).toBeTruthy();
    expect(within(row).getAllByText('Unverified')).toHaveLength(1);
    expect(within(facts).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Field',
      'Result',
      'a.txt',
      'b.txt',
    ]);
    expect(screen.getByText(/not a real AI/)).toBeTruthy();
    expect(screen.getByText('It is damaged.', { exact: false })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Results');
  });

  it('counts the findings, and links each number to its part of the results', async () => {
    server.analysis = async () => Response.json(createAnalysis(), { status: 201 });
    await runAnalysis();
    const overview = await screen.findByRole('list', { name: 'Overview' });
    const links = within(overview).getAllByRole('link');
    const { findings, comparison } = createAnalysis();
    const count = (kind: string) => findings.filter((finding) => finding.kind === kind).length;
    expect(links.map(({ textContent }) => textContent)).toEqual([
      `${count('discrepancy')} Discrepancies`,
      `${count('missing')} Missing information`,
      `${count('insight')} Insights`,
      `${comparison.filter(({ agreement }) => agreement === 'match').length} Matching fields`,
    ]);
    for (const link of links) {
      expect(document.querySelector(link.getAttribute('href') ?? '')).toBeTruthy();
    }
  });

  it('opens the filename, location and quote of a citation, and closes again', async () => {
    const user = await runAnalysis();
    await user.click(await screen.findByRole('button', { name: 'b.txt, line 3' }));
    const dialog = screen.getByRole('dialog', { name: 'Source' });
    expect(within(dialog).getByText('b.txt')).toBeTruthy();
    expect(within(dialog).getByText('line 3')).toBeTruthy();
    expect(within(dialog).getByText('Company name: Other Ltd')).toBeTruthy();
    expect(within(dialog).getByText(/^Unverified/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Acme Ltd/ }));
    expect(screen.getByText('This quote was found in the document.')).toBeTruthy();
  });

  it('warns in the results about text read by OCR and pages that were not read', async () => {
    const analysis = createAnalysis();
    const documents = analysis.documents.map((document) =>
      document.documentId === 'a'
        ? { ...document, ocrConfidence: 91, warning: 'Page 2 has no text.' }
        : document,
    );
    server.analysis = async () => Response.json({ ...analysis, documents }, { status: 201 });
    const user = userEvent.setup();
    server.documents = [createDocument('a', { fileType: 'image', ocrConfidence: 91 })];
    render(<App />);
    const label = /Read by OCR, please check \(91% confidence\)/;
    expect(await screen.findAllByText(label)).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: 'a.txt' }));
    await user.type(screen.getByRole('textbox'), 'Compare the names');
    await user.click(analyseButton());
    expect(await screen.findByRole('columnheader', { name: label })).toBeTruthy();
    expect(screen.getByText(/Page 2 has no text/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^Acme Ltd/ }));
    expect(within(screen.getByRole('dialog')).getByText(label)).toBeTruthy();
    expect(screen.getByText('This quote was found in the recognised text.')).toBeTruthy();
  });

  it('draws charts from the facts, and opens the source of a bar', async () => {
    const analysis = createAnalysis();
    const fact = (documentId: string, field: string, value: string) =>
      createFact(documentId, value, { field, label: field, quote: `${field} ${value}` });
    const documents = analysis.documents.map((document) => {
      const { documentId } = document;
      if (documentId === 'a') {
        const months = [
          fact('a', 'revenue_october_2024', '407000'),
          fact('a', 'revenue_november_2024', '421500'),
        ];
        return { ...document, facts: [fact('a', 'annual_revenue', '5,000,000'), ...months] };
      }
      return documentId === 'b'
        ? { ...document, facts: [fact('b', 'annual_revenue', '4650000')] }
        : document;
    });
    const comparison = [
      { field: 'annual_revenue', label: 'Annual revenue', agreement: 'different' as const },
    ];
    server.analysis = async () =>
      Response.json({ ...analysis, documents, comparison }, { status: 201 });
    const user = await runAnalysis();

    const differences = await screen.findByRole('figure', { name: 'Annual revenue' });
    expect(within(differences).getByText(/350,000 \(7\.5%\) more than the lowest/)).toBeTruthy();
    expect(within(differences).getAllByRole('button')).toHaveLength(2);
    const months = screen.getByRole('figure', { name: 'Revenue by month' });
    const november = within(months).getByRole('button', { name: 'November 2024: 421,500. Show source' });
    await user.hover(november);
    expect(within(months).getByText('November 2024, line 3')).toBeTruthy();
    await user.click(november);
    expect(within(screen.getByRole('dialog')).getByText('revenue_november_2024 421500')).toBeTruthy();
  });

  it('shows no chart section when there is nothing to draw', async () => {
    await runAnalysis();
    expect(await screen.findByRole('heading', { name: 'Extracted facts' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Charts' })).toBeNull();
  });

  it('copies the results as Markdown', async () => {
    const user = await runAnalysis();
    await user.click(await screen.findByRole('button', { name: 'Copy as Markdown' }));
    expect(await screen.findByText('Copied, including sources.')).toBeTruthy();
    expect(await navigator.clipboard.readText()).toContain('Source: a.txt, line 3');
  });

  it('shows an error when the request fails', async () => {
    server.analysis = async () => error(500, 'Something went wrong on the server.');
    await runAnalysis();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong on the server.'),
    );
    expect(analyseButton()).toHaveProperty('disabled', false);
  });

  it('still shows the facts when only the comparison failed', async () => {
    const failed = createAnalysis({ status: 'failed', error: 'The AI is busy.', summary: null, findings: [] });
    server.analysis = async () => Response.json(failed, { status: 201 });
    await runAnalysis();
    expect((await screen.findByRole('alert')).textContent).toBe('The AI is busy.');
    expect(screen.getByRole('region', { name: 'Extracted facts' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'AI interpretation' })).toBeNull();
  });
});
