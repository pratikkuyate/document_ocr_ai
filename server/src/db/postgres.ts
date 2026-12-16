import { Pool, type PoolClient } from 'pg';
import type { Database, Queryable, Row } from './database';

/** A Postgres server such as Neon. */
export function openPostgres(connectionString: string, maxConnections = 5): Database {
  const pool = new Pool({
    connectionString,
    max: maxConnections,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  });
  // Neon closes idle connections. Without a listener that would crash the process.
  pool.on('error', (error) => console.error('Idle database connection closed:', error.name));

  return {
    query: async (sql, params) => (await pool.query<Row>(sql, params)).rows,
    transaction: async (work) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(queryable(client));
        await client.query('COMMIT');
        client.release();
        return result;
      } catch (error) {
        // If even the rollback fails, the connection is broken and must not be reused.
        const rollbackFailed = await client.query('ROLLBACK').then(
          () => false,
          () => true,
        );
        client.release(rollbackFailed);
        throw error;
      }
    },
    close: () => pool.end(),
  };
}

function queryable(client: PoolClient): Queryable {
  return { query: async (sql, params) => (await client.query<Row>(sql, params)).rows };
}
