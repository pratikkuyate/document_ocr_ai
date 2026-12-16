import type { ApiError } from '@workbench/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';

/** An error whose message is safe to send to the client. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'not_found', 'This endpoint does not exist.'));
};

/** Sends only HttpError messages to the client. Anything else becomes a generic 500. */
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const safe =
    error instanceof HttpError
      ? error
      : new HttpError(500, 'internal_error', 'Something went wrong on the server.');
  if (safe !== error) {
    // Log only the error type: the message could contain document content or a path.
    console.error('Unhandled error:', error instanceof Error ? error.name : typeof error);
  }
  const body: ApiError = { error: { code: safe.code, message: safe.message } };
  res.status(safe.status).json(body);
};
