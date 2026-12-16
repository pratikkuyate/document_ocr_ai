import type { Database } from './database';

const statements = [
  `CREATE TABLE IF NOT EXISTS documents (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL,
    filename text NOT NULL,
    file_type text NOT NULL CHECK (file_type IN ('pdf', 'text', 'csv', 'image')),
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    status text NOT NULL CHECK (status IN ('ready', 'failed')),
    error text,
    content bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS documents_owner ON documents (owner_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS documents_created ON documents (created_at)`,

  `CREATE TABLE IF NOT EXISTS chunks (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    text text NOT NULL,
    location jsonb NOT NULL,
    UNIQUE (document_id, position)
  )`,

  // Added after the first version of these tables.
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS warning text`,
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS ocr_confidence integer`,
  `ALTER TABLE chunks ADD COLUMN IF NOT EXISTS context text`,

  `CREATE TABLE IF NOT EXISTS analyses (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL,
    instruction text NOT NULL,
    provider text NOT NULL,
    status text NOT NULL CHECK (status IN ('completed', 'failed')),
    error text,
    summary text,
    findings jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE analyses
     ADD COLUMN IF NOT EXISTS rejected_findings integer NOT NULL DEFAULT 0`,
  `CREATE INDEX IF NOT EXISTS analyses_created ON analyses (created_at)`,

  `CREATE TABLE IF NOT EXISTS analysis_documents (
    analysis_id uuid NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
    document_id uuid NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    status text NOT NULL CHECK (status IN ('completed', 'failed')),
    error text,
    facts jsonb NOT NULL DEFAULT '[]',
    PRIMARY KEY (analysis_id, document_id)
  )`,
  `CREATE INDEX IF NOT EXISTS analysis_documents_document ON analysis_documents (document_id)`,

  // How often each internet address did something today. The address is hashed.
  `CREATE TABLE IF NOT EXISTS usage (
    address text NOT NULL,
    action text NOT NULL CHECK (action IN ('upload', 'analysis')),
    day date NOT NULL DEFAULT current_date,
    count integer NOT NULL,
    PRIMARY KEY (address, action, day)
  )`,
];

// Any fixed number works. It makes two servers starting at once take turns.
const SCHEMA_LOCK = 48291301;

/** Creates anything that is missing. Safe to run every time the server starts. */
export async function createSchema(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK]);
    for (const statement of statements) await tx.query(statement);
  });
}
