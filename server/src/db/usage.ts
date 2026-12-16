import { z } from 'zod';
import type { Queryable } from './database';

export type Action = 'upload' | 'analysis';

/** Counts one or more uses and returns the new total for today. */
export async function countUse(
  db: Queryable,
  address: string,
  action: Action,
  amount: number,
): Promise<number> {
  // One statement, so that requests at the same moment are all counted.
  const [row] = await db.query(
    `INSERT INTO usage (address, action, count) VALUES ($1, $2, $3)
     ON CONFLICT (address, action, day) DO UPDATE SET count = usage.count + excluded.count
     RETURNING count`,
    [address, action, amount],
  );
  return z.object({ count: z.number() }).parse(row).count;
}

/** The size of all stored files in bytes, without reading them. */
export async function storedBytes(db: Queryable): Promise<number> {
  const [row] = await db.query(
    'SELECT coalesce(sum(size_bytes), 0)::float8 AS total FROM documents',
  );
  return z.object({ total: z.number() }).parse(row).total;
}
