import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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

const PROBE_ATTEMPTS = 3;
const PROBE_RETRY_DELAY_MS = 700;
const PROBE_TIMEOUT_MS = 30_000;
const PROBE_SCRIPT =
  "import { PGlite } from '@electric-sql/pglite'; const db = new PGlite(process.argv[1]); await db.waitReady; await db.close();";

/** Opens the data directory in a throw-away child process, so a failure leaves no file handles in this one. */
function directoryOpens(dir: string): boolean {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', PROBE_SCRIPT, dir], {
    cwd: path.dirname(fileURLToPath(import.meta.url)),
    timeout: PROBE_TIMEOUT_MS,
    stdio: 'ignore'
  });
  return result.status === 0;
}

/**
 * Opens the embedded database. A process killed mid-write (tsx watch restarts do that on Windows) leaves a
 * ".running" marker next to the data directory. Only then is the directory test-opened first. If it is still
 * unreadable after a few retries it is moved aside as a backup and a fresh database is created; seed data is
 * restored on start.
 */
async function openPglite(PGlite: typeof import('@electric-sql/pglite').PGlite) {
  if (process.env.BOXFIT_PG_MEMORY === '1') {
    const memory = new PGlite();
    await memory.waitReady;
    return { db: memory, marker: null as string | null };
  }
  const dir = path.join(dataDir(), 'pgdata');
  const marker = `${dir}.running`;

  if (fs.existsSync(dir) && fs.existsSync(marker)) {
    let healthy = false;
    for (let attempt = 1; attempt <= PROBE_ATTEMPTS && !healthy; attempt++) {
      healthy = directoryOpens(dir);
      if (!healthy) await new Promise(resolve => setTimeout(resolve, PROBE_RETRY_DELAY_MS));
    }
    if (!healthy) {
      const backup = `${dir}.corrupt-${Date.now()}`;
      console.warn(`[BoxFit 3D] The embedded database was not shut down cleanly and cannot be opened. Moving it to ${backup} and starting fresh.`);
      fs.renameSync(dir, backup);
    }
  }

  try {
    const db = new PGlite(dir);
    await db.waitReady;
    fs.writeFileSync(marker, String(process.pid));
    return { db, marker };
  } catch (err) {
    // Flag the directory so the next start test-opens it and recovers instead of failing the same way.
    fs.writeFileSync(marker, 'open-failed');
    throw new Error(`The embedded database could not be opened. Restart the server and it will recover automatically. (${(err as Error).message})`);
  }
}

async function createPgliteClient(): Promise<SqlClient> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { db, marker } = await openPglite(PGlite);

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
      if (!root) return;
      await db.close();
      if (marker) fs.rmSync(marker, { force: true });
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
