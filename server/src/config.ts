import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

function wholeNumber(min: number, max: number, defaultValue: number) {
  return z.coerce.number().int().min(min).max(max).default(defaultValue);
}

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
    RETENTION_HOURS: wholeNumber(1, 24 * 365, 24),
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
  retentionHours: number;
  /** Secure cookies only work over HTTPS, so they are off for local use. */
  secureCookies: boolean;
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
    retentionHours: values.RETENTION_HOURS,
    secureCookies: values.VERCEL === '1',
  };
}
