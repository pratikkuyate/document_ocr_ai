import type { RequestHandler } from 'express';
import multer, { MulterError, type StorageEngine } from 'multer';
import type { Config } from '../config';
import { HttpError } from '../errors';

/**
 * Keeps each file in memory and nothing on disk. A file over the limit has its
 * content discarded but is still reported, so it does not fail the other files
 * in the same upload.
 */
function cappedMemoryStorage(maxFileSizeBytes: number): StorageEngine {
  return {
    _handleFile(_req, file, done) {
      const parts: Buffer[] = [];
      let size = 0;
      file.stream.on('data', (part: Buffer) => {
        size += part.length;
        if (size <= maxFileSizeBytes) parts.push(part);
        else parts.length = 0;
      });
      file.stream.on('error', done);
      file.stream.on('end', () => done(null, { size, buffer: Buffer.concat(parts) }));
    },
    _removeFile(_req, _file, done) {
      done(null);
    },
  };
}

export const UPLOAD_FIELD = 'files';

export function receiveFiles(config: Config): RequestHandler {
  const upload = multer({
    storage: cappedMemoryStorage(config.maxFileSizeBytes),
    defParamCharset: 'utf8',
    limits: {
      files: config.maxFilesPerUpload,
      fields: 0,
      // Stops an endless file. Normal oversized files are reported one by one.
      fileSize: config.maxFileSizeBytes * config.maxFilesPerUpload,
    },
  }).array(UPLOAD_FIELD);

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error) next(toHttpError(error, config));
      else next();
    });
  };
}

function toHttpError(error: unknown, config: Config): HttpError {
  if (error instanceof MulterError && error.code === 'LIMIT_FILE_COUNT') {
    const count = config.maxFilesPerUpload;
    return new HttpError(
      400,
      'too_many_files',
      `You can upload up to ${count} ${count === 1 ? 'file' : 'files'} at a time.`,
    );
  }
  if (error instanceof MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return new HttpError(413, 'upload_too_large', 'This upload is too large.');
  }
  return new HttpError(400, 'invalid_upload', 'The upload could not be read. Please try again.');
}
