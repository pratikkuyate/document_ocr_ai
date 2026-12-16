import type { DocumentListResponse, UploadResponse } from '@workbench/shared';
import { Router } from 'express';
import type { Config } from '../config';
import type { Database } from '../db/database';
import { listDocuments } from '../db/documents';
import { HttpError } from '../errors';
import { limitUploads } from '../limits';
import type { Providers } from '../llm/providers';
import { receiveFiles } from '../upload/receive';
import { storeFiles } from '../upload/store';
import { identifyVisitor } from '../visitor';

export function documentsRouter(db: Database, config: Config, providers: Providers): Router {
  const router = Router();

  router.get('/documents', async (req, res) => {
    const ownerId = identifyVisitor(req, res, config);
    const { maxFileSizeBytes, maxFilesPerUpload, retentionHours } = config;
    const body: DocumentListResponse = {
      documents: await listDocuments(db, ownerId, retentionHours),
      limits: { maxFileSizeBytes, maxFilesPerUpload, retentionHours },
      providers: [...providers.keys()],
    };
    res.json(body);
  });

  router.post('/documents', receiveFiles(config), async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) throw new HttpError(400, 'no_files', 'Choose at least one file.');
    await limitUploads(db, config, req, files);

    const ownerId = identifyVisitor(req, res, config);
    const received = files.map((file) => ({
      filename: file.originalname,
      size: file.size,
      content: file.buffer,
    }));
    const body: UploadResponse = {
      results: await storeFiles(db, ownerId, received, config),
    };
    res.json(body);
  });

  return router;
}
