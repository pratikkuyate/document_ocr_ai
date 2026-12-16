import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

function wholeNumber(min: number, max: number, defaultValue: number) {
  return z.coerce.number().int().min(min).max(max).default(defaultValue);
}

const modelName = z
  .string()
  .regex(/^[a-z0-9.-]+$/, 'Must be a model name such as gemini-3.5-flash-lite');

const envSchema = z
  .object({
    PORT: wholeNumber(1, 65535, 3001),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, 'Must start with postgres:// or postgresql://')
      .optional(),
    DATA_DIR: z.string().default('data'),
    MAX_FILE_SIZE_MB: z.coerce.number().positive().max(100).default(4),
    MAX_FILES_PER_UPLOAD: wholeNumber(1, 100, 10),
    MAX_PDF_PAGES: wholeNumber(1, 1000, 50),
    MAX_IMAGE_MEGAPIXELS: wholeNumber(1, 200, 40),
    MAX_DOCUMENT_CHARACTERS: wholeNumber(1000, 10_000_000, 300_000),
    MAX_UPLOADS_PER_DAY: wholeNumber(1, 1_000_000, 100),
    MAX_ANALYSES_PER_DAY: wholeNumber(1, 1_000_000, 50),
    MAX_STORED_MB: wholeNumber(1, 1_000_000, 300),
    RETENTION_HOURS: wholeNumber(1, 24 * 365, 24),
    GEMINI_API_KEY: z.string().trim().optional(),
    GEMINI_MODEL: modelName.default('gemini-3.5-flash-lite'),
    GEMINI_FALLBACK_MODEL: modelName.default('gemini-3.1-flash-lite'),
    // Set to "1" by Vercel itself.
    VERCEL: z.string().optional(),
  })
  .refine((env) => env.VERCEL !== '1' || env.DATABASE_URL !== undefined, {
    path: ['DATABASE_URL'],
    message: 'Required on Vercel, which does not keep local files',
  });

export interface Config {
  port: number;
  /** When missing, the database is stored in dataDir. */
  databaseUrl: string | undefined;
  dataDir: string;
  maxFileSizeBytes: number;
  maxFilesPerUpload: number;
  maxPdfPages: number;
  maxImageMegapixels: number;
  /** Limits how much work one document can cause. A longer one is refused, never cut. */
  maxDocumentCharacters: number;
  /** For each internet address, so that one visitor cannot use up everything. */
  maxUploadsPerDay: number;
  maxAnalysesPerDay: number;
  /** For all visitors together, to stay within the size of the database. */
  maxStoredBytes: number;
  retentionHours: number;
  /** Missing when there is no key. Then documents cannot be analysed. */
  gemini: { apiKey: string; models: string[] } | undefined;
  /** On Vercel there is HTTPS, and Vercel sets the header with the visitor's address. */
  onVercel: boolean;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  // Treat "PORT=" in .env as unset rather than as zero.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(present);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  const values = result.data;
  return {
    port: values.PORT,
    databaseUrl: values.DATABASE_URL,
    dataDir: path.resolve(projectRoot, values.DATA_DIR),
    maxFileSizeBytes: Math.floor(values.MAX_FILE_SIZE_MB * 1024 * 1024),
    maxFilesPerUpload: values.MAX_FILES_PER_UPLOAD,
    maxPdfPages: values.MAX_PDF_PAGES,
    maxImageMegapixels: values.MAX_IMAGE_MEGAPIXELS,
    maxDocumentCharacters: values.MAX_DOCUMENT_CHARACTERS,
    maxUploadsPerDay: values.MAX_UPLOADS_PER_DAY,
    maxAnalysesPerDay: values.MAX_ANALYSES_PER_DAY,
    maxStoredBytes: values.MAX_STORED_MB * 1024 * 1024,
    retentionHours: values.RETENTION_HOURS,
    gemini: values.GEMINI_API_KEY
      ? {
          apiKey: values.GEMINI_API_KEY,
          models: [...new Set([values.GEMINI_MODEL, values.GEMINI_FALLBACK_MODEL])],
        }
      : undefined,
    onVercel: values.VERCEL === '1',
  };
}
