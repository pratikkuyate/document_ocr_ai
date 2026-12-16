import { createAnalysisRequestSchema } from '@workbench/shared';
import express, { Router, type ErrorRequestHandler } from 'express';
import { z } from 'zod';
import { analyse } from '../analysis/analyse';
import type { Config } from '../config';
import { findAnalysis, insertAnalysis } from '../db/analyses';
import { listChunks } from '../db/chunks';
import type { Database } from '../db/database';
import { listDocuments } from '../db/documents';
import { HttpError } from '../errors';
import { limitAnalyses } from '../limits';
import type { Providers } from '../llm/providers';
import { identifyVisitor } from '../visitor';

const invalidJson: ErrorRequestHandler = (_error, _req, _res, next) => {
  next(new HttpError(400, 'invalid_request', 'The request could not be read.'));
};

export function analysesRouter(db: Database, config: Config, providers: Providers): Router {
  const router = Router();

  async function requireAnalysis(ownerId: string, id: string) {
    const analysis = await findAnalysis(db, ownerId, id, config.retentionHours);
    if (!analysis) throw new HttpError(404, 'not_found', 'This analysis does not exist any more.');
    return analysis;
  }

  router.use('/analyses', express.json({ limit: '50kb' }), invalidJson);

  router.post('/analyses', async (req, res) => {
    const parsed = createAnalysisRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'The request is not valid.';
      throw new HttpError(400, 'invalid_request', message);
    }
    const { instruction, documentIds } = parsed.data;
    const provider = providers.get(parsed.data.provider);
    if (!provider) {
      throw new HttpError(400, 'provider_unavailable', 'This AI is not set up on the server.');
    }

    const ownerId = identifyVisitor(req, res, config);
    const owned = await listDocuments(db, ownerId, config.retentionHours);
    const selected = await Promise.all(
      documentIds.map(async (id) => {
        const document = owned.find((candidate) => candidate.id === id);
        if (!document) {
          throw new HttpError(404, 'not_found', 'One of the selected documents does not exist any more.');
        }
        return { document, chunks: await listChunks(db, id) };
      }),
    );

    // Counted only now, so that a mistake in the request does not use up the limit.
    await limitAnalyses(db, config, req);
    const result = await analyse(provider, instruction, selected);
    const id = await insertAnalysis(db, ownerId, { instruction, provider: provider.name }, result);
    res.status(201).json(await requireAnalysis(ownerId, id));
  });

  router.get('/analyses/:id', async (req, res) => {
    const ownerId = identifyVisitor(req, res, config);
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new HttpError(404, 'not_found', 'This analysis does not exist any more.');
    res.json(await requireAnalysis(ownerId, id.data));
  });

  return router;
}
