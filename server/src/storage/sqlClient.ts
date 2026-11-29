import fs from 'fs';
import path from 'path';

export type Row = Record<string, unknown>;

/** Minimal async SQL surface shared by the embedded PGlite driver and a real PostgreSQL server. */
export interface SqlClient {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  /** Runs several statements without parameters (schema scripts). */
  exec(text: string): Promise<void>;
  /** Runs a statement and returns the number of affected rows. */
  run(text: string, params?: unknown[]): Promise<number>;
  transaction<T>(work: (tx: SqlClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function dataDir(): string {
  const dir = process.env.BOXFIT_DATA_DIR
    ? path.resolve(process.env.BOXFIT_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function createPgliteClient(): Promise<SqlClient> {
  const { PGlite } = await import('@electric-sql/pglite');
  // BOXFIT_PG_MEMORY=1 keeps everything in RAM (throwaway runs); otherwise data persists under the data dir.
  const db = process.env.BOXFIT_PG_MEMORY === '1' ? new PGlite() : new PGlite(path.join(dataDir(), 'pgdata'));
  await db.waitReady;

  type Queryable = {
    query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[]; affectedRows?: number }>;
    exec: (text: string) => Promise<unknown>;
  };
  const wrap = (target: Queryable, root: boolean): SqlClient => ({
    query: async (text, params) => (await target.query(text, params)).rows as never,
    exec: async text => void (await target.exec(text)),
    run: async (text, params) => (await target.query(text, params)).affectedRows ?? 0,
    transaction: async work => {
      if (!root) return work(wrap(target, false));
      return db.transaction(tx => work(wrap(tx as unknown as Queryable, false)));
    },
    close: async () => {
      if (root) await db.close();
    }
  });
  return wrap(db as unknown as Queryable, true);
}

async function createPgClient(connectionString: string): Promise<SqlClient> {
  const pg = await import('pg');
  const pool = new pg.default.Pool({
    connectionString,
    max: Number(process.env.BOXFIT_PG_POOL ?? 10),
    // TLS verifies the server certificate by default. BOXFIT_PG_SSL=no-verify is an explicit opt-out for self-signed hosts.
    ssl:
      process.env.BOXFIT_PG_SSL === '1'
        ? { rejectUnauthorized: true }
        : process.env.BOXFIT_PG_SSL === 'no-verify'
          ? { rejectUnauthorized: false }
          : undefined
  });

  type Queryable = {
    query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }>;
  };
  const wrap = (target: Queryable, root: boolean): SqlClient => ({
    query: async (text, params) => (await target.query(text, params)).rows as never,
    exec: async text => void (await target.query(text)),
    run: async (text, params) => (await target.query(text, params)).rowCount ?? 0,
    transaction: async work => {
      if (!root) return work(wrap(target, false));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(wrap(client as unknown as Queryable, false));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    close: async () => {
      if (root) await pool.end();
    }
  });
  return wrap(pool as unknown as Queryable, true);
}

/** DATABASE_URL selects a real PostgreSQL server; otherwise an embedded PostgreSQL (PGlite) is used. */
export async function createSqlClient(): Promise<SqlClient> {
  const url = process.env.DATABASE_URL;
  return url ? createPgClient(url) : createPgliteClient();
}
