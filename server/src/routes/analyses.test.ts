import { readFile } from 'node:fs/promises';
import {
  analysisSchema,
  apiErrorSchema,
  documentListResponseSchema,
  formatLocation,
  uploadResponseSchema,
  type Analysis,
  type Document,
} from '@workbench/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadConfig } from '../config';
import type { Database } from '../db/database';
import { openPglite } from '../db/pglite';
import { createSchema } from '../db/schema';
import { startApp, type RunningApp } from '../test/http';
import { mockProvider } from '../test/mockProvider';

const INSTRUCTION = 'Compare these documents and list differences and missing information.';

let db: Database;
let app: RunningApp;
let cookie: string;

beforeAll(async () => {
  db = await openPglite();
  await createSchema(db);
  app = await startApp(createApp(db, loadConfig({}), mockProvider));
  cookie = await newVisitor();
});
afterAll(async () => {
  await app.close();
  await db.close();
});

async function newVisitor(): Promise<string> {
  const response = await fetch(`${app.url}/api/documents`);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

function sample(name: string): Promise<Buffer> {
  return readFile(new URL(`../../../samples/${name}`, import.meta.url));
}

async function upload(...files: [name: string, content: Buffer][]): Promise<Document[]> {
  const body = new FormData();
  for (const [name, content] of files) body.append('files', new Blob([new Uint8Array(content)]), name);
  const response = await fetch(`${app.url}/api/documents`, {
    method: 'POST',
    body,
    headers: { cookie },
  });
  return uploadResponseSchema.parse(await response.json()).results.map((result) => {
    if (result.outcome !== 'stored') throw new Error(result.error.message);
    return result.document;
  });
}

async function uploadSamples(...names: string[]): Promise<Document[]> {
  return upload(
    ...(await Promise.all(names.map(async (name) => [name, await sample(name)] as [string, Buffer]))),
  );
}

function post(body: unknown, as = cookie): Promise<Response> {
  return fetch(`${app.url}/api/analyses`, {
    method: 'POST',
    headers: { cookie: as, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function analyseDocuments(documents: Document[], instruction = INSTRUCTION): Promise<Analysis> {
  const response = await post({ instruction, documentIds: documents.map(({ id }) => id) });
  expect(response.status).toBe(201);
  return analysisSchema.parse(await response.json());
}

/** Reads the table under a heading of EXPECTED.md as rows of cells, without its header. */
function readTable(markdown: string, heading: string): string[][] {
  const section = markdown.split(`## ${heading}\n`)[1]?.split('\n## ')[0] ?? '';
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim().replaceAll('`', '')));
}

const FILES = ['application-form.pdf', 'trade-licence.txt', 'revenue-2024.csv'];

describe('the sample documents give the findings in EXPECTED.md', () => {
  let analysis: Analysis;
  let expected: string;

  beforeAll(async () => {
    expected = (await sample('EXPECTED.md')).toString('utf8');
    analysis = await analyseDocuments(await uploadSamples(...FILES, 'corrupt.pdf'));
  });

  /** What the analysis found for a field, written like a cell in EXPECTED.md. */
  function cellsFor(field: string): string[] {
    return FILES.map((filename) => {
      const facts = analysis.documents
        .find((document) => document.filename === filename)
        ?.facts.filter((fact) => fact.field === field);
      return facts?.length
        ? facts.map((fact) => `${fact.value} (${formatLocation(fact.location)})`).join('; ')
        : 'Not found';
    });
  }

  const findingsOf = (kind: string) => analysis.findings.filter((finding) => finding.kind === kind);

  it('reports exactly the expected discrepancies, citing every value', () => {
    const rows = readTable(expected, 'Discrepancies');
    expect(rows).toHaveLength(3);
    expect(findingsOf('discrepancy').map(({ field }) => field)).toEqual(rows.map(([field]) => field));
    for (const [field = '', ...cells] of rows) {
      expect(cellsFor(field)).toEqual(cells);
      const finding = findingsOf('discrepancy').find((item) => item.field === field);
      expect(finding?.citations).toHaveLength(cells.filter((cell) => cell !== 'Not found').length);
    }
  });

  it('reports exactly the expected missing information and the documents checked', () => {
    const rows = readTable(expected, 'Missing information');
    expect(rows).toHaveLength(1);
    expect(findingsOf('missing').map(({ field }) => field)).toEqual(rows.map(([field]) => field));
    const checked = analysis.documents.filter(({ filename }) => FILES.includes(filename));
    expect(findingsOf('missing')[0]?.checkedDocumentIds).toEqual(checked.map((d) => d.documentId));
  });

  it('does not report values that only look different', () => {
    const rows = readTable(expected, 'Must not be reported');
    expect(rows).toHaveLength(3);
    for (const [field = '', ...cells] of rows) {
      expect(cellsFor(field)).toEqual([...cells, 'Not found']);
      expect(analysis.comparison.find((row) => row.field === field)?.agreement).toBe('match');
      expect(analysis.findings.filter((finding) => finding.field === field)).toEqual([]);
    }
  });

  it('continues without the corrupt file and reports it', () => {
    expect(analysis.status).toBe('completed');
    expect(analysis.documents.map(({ filename, status }) => [filename, status])).toEqual([
      ...FILES.map((filename) => [filename, 'completed']),
      ['corrupt.pdf', 'failed'],
    ]);
    expect(analysis.documents[3]?.error).toBe('This PDF is damaged and could not be opened.');
  });

  it('verifies every fact and citation, and says the mock made the result', () => {
    expect(analysis.documents.flatMap(({ facts }) => facts).every((fact) => fact.verified)).toBe(true);
    expect(analysis.findings.flatMap(({ citations }) => citations).every((c) => c.verified)).toBe(true);
    expect(analysis).toMatchObject({ provider: 'mock', rejectedFindings: 0, instruction: INSTRUCTION });
  });

  it('gives the same findings with the image added, and keeps its OCR score', { timeout: 60_000 }, async () => {
    const withImage = await analyseDocuments(await uploadSamples(...FILES, 'utility-bill.png'));
    const bill = withImage.documents[3];
    const cells = bill?.facts.map(({ field, value, location }) => [
      field,
      `${value} (${formatLocation(location)})`,
    ]);
    expect(cells).toEqual(expect.arrayContaining(readTable(expected, 'Image')));
    expect(bill?.facts.every((fact) => fact.verified)).toBe(true);
    expect(bill?.ocrConfidence).toBeGreaterThan(80);
    expect(withImage.documents[0]?.ocrConfidence).toBeNull();

    const fieldsOf = (kind: string, { findings }: Analysis) =>
      findings.filter((finding) => finding.kind === kind).map(({ field }) => field);
    for (const kind of ['discrepancy', 'missing']) {
      expect(fieldsOf(kind, withImage)).toEqual(fieldsOf(kind, analysis));
    }
  });

  it('can be read again by the same visitor only', async () => {
    const url = `${app.url}/api/analyses/${analysis.id}`;
    const again = await fetch(url, { headers: { cookie } });
    expect(await again.json()).toEqual(analysis);
    expect((await fetch(url, { headers: { cookie: await newVisitor() } })).status).toBe(404);
  });
});

describe('analyses API', () => {
  it('works with other documents, so the mock is not giving fixed answers', async () => {
    const documents = await upload(
      ['a.txt', Buffer.from('Company name: Zed Ltd\nAnnual revenue: 10')],
      ['b.txt', Buffer.from('Company name: Zed Ltd\nAnnual revenue: 12')],
    );
    const { findings } = await analyseDocuments(documents, 'Compare the annual revenue');
    expect(findings.map(({ kind, field }) => [kind, field])).toEqual([
      ['discrepancy', 'annual_revenue'],
      ['insight', 'annual_revenue'],
    ]);
    expect(findings[0]?.summary).toBe('Annual revenue differs: "10" in a.txt; "12" in b.txt.');
  });

  it('says so when the server has no key for the AI, and never invents a result', async () => {
    const [document] = await upload(['a.txt', Buffer.from('Company name: A')]);
    const withoutKey = await startApp(createApp(db, loadConfig({})));
    try {
      const list = await fetch(`${withoutKey.url}/api/documents`, { headers: { cookie } });
      expect(documentListResponseSchema.parse(await list.json()).aiReady).toBe(false);
      const response = await fetch(`${withoutKey.url}/api/analyses`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ instruction: 'x', documentIds: [document?.id] }),
      });
      expect(response.status).toBe(503);
      expect(apiErrorSchema.parse(await response.json()).error.code).toBe('ai_unavailable');
    } finally {
      await withoutKey.close();
    }
  });

  it('refuses another visitor’s documents', async () => {
    const [document] = await upload(['mine.txt', Buffer.from('Company name: Mine')]);
    const response = await post({ instruction: 'x', documentIds: [document?.id] }, await newVisitor());
    expect(response.status).toBe(404);
    expect(JSON.stringify(await response.json())).not.toContain('Mine');
  });

  it.each([
    ['no instruction', { instruction: ' ', documentIds: [crypto.randomUUID()] }, 'Type an instruction.'],
    ['no documents', { instruction: 'x', documentIds: [] }, 'Select at least one document.'],
    ['an empty body', '', 'Type an instruction.'],
    ['broken JSON', '{', 'The request could not be read.'],
  ])('explains a request with %s', async (_name, body, message) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(apiErrorSchema.parse(await response.json()).error.message).toBe(message);
  });

  it.each(['not-an-id', crypto.randomUUID()])('gives 404 for the unknown analysis %s', async (id) => {
    const response = await fetch(`${app.url}/api/analyses/${id}`, { headers: { cookie } });
    expect(response.status).toBe(404);
  });

  it('hides an analysis once one of its documents has expired', async () => {
    const documents = await upload(['old.txt', Buffer.from('Company name: Old')]);
    const { id } = await analyseDocuments(documents);
    await db.query(`UPDATE documents SET created_at = now() - interval '25 hours' WHERE id = $1`, [
      documents[0]?.id,
    ]);
    const response = await fetch(`${app.url}/api/analyses/${id}`, { headers: { cookie } });
    expect(response.status).toBe(404);
  });
});
