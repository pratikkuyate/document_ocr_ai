export type Row = Record<string, unknown>;

export interface Queryable {
  /** Runs one statement. Always pass values as parameters, never inside the SQL. */
  query(sql: string, params?: unknown[]): Promise<Row[]>;
}

export interface Database extends Queryable {
  /** Commits if the work succeeds and rolls back if it throws. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
