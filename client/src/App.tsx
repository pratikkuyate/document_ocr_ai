import {
  MAX_DOCUMENTS_PER_ANALYSIS,
  type Analysis,
  type Document,
  type Limits,
  type ProviderName,
} from '@workbench/shared';
import { useCallback, useEffect, useState } from 'react';
import {
  createAnalysis,
  getAnalysis,
  listDocuments,
  messageOf,
  RequestError,
  uploadDocument,
} from './api';
import { ComparePages, ReadingPages } from './components/Art';
import { DocumentsPanel, type PendingUpload } from './components/DocumentsPanel';
import { InstructionPanel } from './components/InstructionPanel';
import { Results } from './components/Results';

type Loading =
  | { state: 'loading' }
  | { state: 'ready'; limits: Limits; providers: ProviderName[] }
  | { state: 'error'; message: string };

/** The open analysis is kept in the address, so reloading the page shows it again. */
function analysisInAddress(): string | null {
  return new URLSearchParams(window.location.search).get('analysis');
}

function setAnalysisInAddress(id: string | null): void {
  window.history.replaceState(null, '', id ? `?analysis=${id}` : window.location.pathname);
}

export function App() {
  const [loading, setLoading] = useState<Loading>({ state: 'loading' });
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [provider, setProvider] = useState<ProviderName>('mock');
  const [analysing, setAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);

  const load = useCallback(async () => {
    setLoading({ state: 'loading' });
    try {
      const { documents: found, limits, providers } = await listDocuments();
      setDocuments(found);
      setProvider(providers.includes('gemini') ? 'gemini' : 'mock');
      setLoading({ state: 'ready', limits, providers });
    } catch (error) {
      setLoading({ state: 'error', message: messageOf(error) });
      return;
    }
    const id = analysisInAddress();
    if (!id) return;
    try {
      const saved = await getAnalysis(id);
      setAnalysis(saved);
      setInstruction(saved.instruction);
      const readable = saved.documents.filter(({ status }) => status === 'completed');
      setSelectedIds(new Set(readable.map(({ documentId }) => documentId)));
    } catch (error) {
      // Expired or someone else's. Anything else may work after a reload.
      if (error instanceof RequestError && error.status === 404) setAnalysisInAddress(null);
      setAnalysisError(messageOf(error));
    }
  }, []);

  useEffect(() => void load(), [load]);

  function select(id: string, selected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (selected && next.size < MAX_DOCUMENTS_PER_ANALYSIS) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggle(id: string) {
    const adding = !selectedIds.has(id);
    const full = adding && selectedIds.size >= MAX_DOCUMENTS_PER_ANALYSIS;
    setNotice(full ? `You can compare up to ${MAX_DOCUMENTS_PER_ANALYSIS} documents at once.` : null);
    if (!full) select(id, adding);
  }

  async function upload(files: File[], limits: Limits) {
    if (files.length > limits.maxFilesPerUpload) {
      setNotice(`Choose up to ${limits.maxFilesPerUpload} files at a time.`);
      return;
    }
    setNotice(null);
    setUploading(true);
    const pending = files.map((file) => ({ key: crypto.randomUUID(), file }));
    setUploads(pending.map(({ key, file }) => ({ key, filename: file.name, error: null })));
    const fail = (key: string, error: string) =>
      setUploads((current) => current.map((item) => (item.key === key ? { ...item, error } : item)));

    for (const { key, file } of pending) {
      // Checked here too, so that a large file is not sent for nothing.
      if (file.size > limits.maxFileSizeBytes) {
        fail(key, 'This file is larger than the limit.');
        continue;
      }
      try {
        const result = await uploadDocument(file);
        if (result.outcome === 'rejected') {
          fail(key, result.error.message);
          continue;
        }
        setUploads((current) => current.filter((item) => item.key !== key));
        setDocuments((current) => [...current, result.document]);
        if (result.document.status === 'ready') select(result.document.id, true);
      } catch (error) {
        fail(key, messageOf(error));
      }
    }
    setUploading(false);
  }

  async function analyse() {
    setAnalysing(true);
    setAnalysisError(null);
    setAnalysis(null);
    setAnalysisInAddress(null);
    try {
      // In the order shown, so the table columns match the list.
      const documentIds = documents.map(({ id }) => id).filter((id) => selectedIds.has(id));
      const created = await createAnalysis({ instruction, documentIds, provider });
      setAnalysis(created);
      setAnalysisInAddress(created.id);
    } catch (error) {
      setAnalysisError(messageOf(error));
    } finally {
      setAnalysing(false);
    }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1>Multi-Document Intelligence Workbench</h1>
            <p>Compare several documents and trace every finding back to its source.</p>
          </div>
          <ComparePages />
        </div>
      </header>
      <main>
        {loading.state === 'loading' && (
          <p role="status" className="panel">
            Loading…
          </p>
        )}
        {loading.state === 'error' && (
          <div role="alert" className="message error">
            <p>{loading.message}</p>
            <button type="button" className="button" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}
        {loading.state === 'ready' && (
          <>
            <div className="steps">
              <DocumentsPanel
                documents={documents}
                uploads={uploads}
                limits={loading.limits}
                selectedIds={selectedIds}
                uploading={uploading}
                notice={notice}
                onUpload={(files) => void upload(files, loading.limits)}
                onToggle={toggle}
                onDismiss={(key) => setUploads((current) => current.filter((item) => item.key !== key))}
              />
              <InstructionPanel
                instruction={instruction}
                provider={provider}
                providers={loading.providers}
                selectedCount={selectedIds.size}
                analysing={analysing}
                onChange={setInstruction}
                onChooseProvider={setProvider}
                onSubmit={() => void analyse()}
              />
            </div>
            <div role="status">
              {analysing && (
                <div className="panel busy">
                  <ReadingPages
                    kinds={documents
                      .filter(({ id }) => selectedIds.has(id))
                      .map(({ fileType }) => fileType)}
                  />
                  <p>
                    Reading the documents and comparing them…{' '}
                    {provider === 'gemini' && 'This can take a minute or two.'}
                  </p>
                </div>
              )}
            </div>
            {analysisError && (
              <p role="alert" className="message error">
                {analysisError}
              </p>
            )}
            {analysis && <Results analysis={analysis} />}
            {!analysis && !analysing && !analysisError && (
              <p className="panel empty results-empty">Results will appear here.</p>
            )}
          </>
        )}
      </main>
    </>
  );
}
