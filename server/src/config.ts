import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});

export interface Config {
  port: number;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  // Treat "PORT=" in .env as unset rather than as zero.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(present);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return { port: result.data.PORT };
}
