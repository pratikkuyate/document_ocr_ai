import { useEffect, useState } from 'react';
import { getHealth } from './api';

type ServerState =
  | { kind: 'checking' }
  | { kind: 'connected' }
  | { kind: 'error'; message: string };

export function App() {
  const [server, setServer] = useState<ServerState>({ kind: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setServer({ kind: 'checking' });
    getHealth(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setServer({ kind: 'connected' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setServer({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Something went wrong.',
        });
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main>
      <h1>Multi-Document Intelligence Workbench</h1>
      <p>Compare several documents and trace every finding back to its source.</p>
      <p role="status" className={`server-status ${server.kind}`}>
        {server.kind === 'checking' && 'Checking the server…'}
        {server.kind === 'connected' && 'Server connected'}
        {server.kind === 'error' && server.message}
      </p>
      {server.kind === 'error' && (
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      )}
    </main>
  );
}
