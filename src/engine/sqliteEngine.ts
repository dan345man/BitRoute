import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type { SqlQueryResult, TableSnapshot } from '../types/simulation';

const INITIAL_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  region TEXT NOT NULL DEFAULT 'us-east',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_handle TEXT NOT NULL,
  item TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  source TEXT NOT NULL,
  payload TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO users (handle, plan, region) VALUES
  ('ada_dev', 'pro', 'us-east'),
  ('linus_edge', 'team', 'eu-west'),
  ('grace_sql', 'pro', 'ap-south'),
  ('alan_fn', 'free', 'us-west');

INSERT INTO orders (user_handle, item, amount_cents, status) VALUES
  ('ada_dev', 'Edge Worker Pack', 2900, 'paid'),
  ('linus_edge', 'SQLite WAL Turbo', 4900, 'paid'),
  ('grace_sql', 'Global Read Replica', 1900, 'shipped');

INSERT INTO events (topic, source, payload) VALUES
  ('deploy.warm', 'fn-alpha', '{"cold_ms":0,"region":"us-east"}'),
  ('wal.checkpoint', 'sqlite-primary', '{"frames":4,"mode":"WAL"}');
`;

/**
 * Per-node isolated in-browser SQLite WASM manager with version-keyed memoization.
 * Avoids re-running hundreds of SELECT COUNT(*) / SELECT * queries per second while rendering!
 */
export class SqliteWasmEngine {
  private SQL: SqlJsStatic | null = null;
  private dbs: Map<string, Database> = new Map();
  private nodeVersions: Map<string, number> = new Map();
  private rowCountCache: Map<string, { v: number; counts: Record<string, number> }> = new Map();
  private tableCache: Map<string, { v: number; tables: TableSnapshot[] }> = new Map();
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private version = 0;

  async init(): Promise<void> {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.SQL = await initSqlJs({
        locateFile: () => '/sql-wasm.wasm',
      });
      this.ensureDb('sqlite-primary');
      this.ensureDb('sqlite-replica');
      this.ready = true;
    })();

    return this.initPromise;
  }

  isReady(): boolean {
    return this.ready;
  }

  getVersion(): number {
    return this.version;
  }

  private bumpNode(nodeId: string): void {
    this.version++;
    this.nodeVersions.set(nodeId, (this.nodeVersions.get(nodeId) ?? 0) + 1);
  }

  ensureDb(nodeId: string): Database | null {
    if (!this.SQL) return null;
    const existing = this.dbs.get(nodeId);
    if (existing) return existing;
    const db = new this.SQL.Database();
    db.run(INITIAL_SCHEMA);
    this.dbs.set(nodeId, db);
    this.bumpNode(nodeId);
    return db;
  }

  removeDb(nodeId: string): void {
    const db = this.dbs.get(nodeId);
    if (db) {
      db.close();
      this.dbs.delete(nodeId);
    }
    this.nodeVersions.delete(nodeId);
    this.rowCountCache.delete(nodeId);
    this.tableCache.delete(nodeId);
  }

  resetDatabases(nodeIds: string[] = ['sqlite-primary', 'sqlite-replica']): void {
    if (!this.SQL) return;
    for (const db of this.dbs.values()) {
      db.close();
    }
    this.dbs.clear();
    this.nodeVersions.clear();
    this.rowCountCache.clear();
    this.tableCache.clear();
    for (const id of nodeIds) {
      this.ensureDb(id);
    }
  }

  execute(nodeId: string, sql: string): SqlQueryResult {
    const start = performance.now();
    const db = this.ensureDb(nodeId);
    if (!db) {
      return {
        columns: [],
        rows: [],
        durationMs: 0,
        rowCount: 0,
        error: 'SQLite WASM is still initializing...',
      };
    }

    try {
      const results = db.exec(sql);
      const durationMs = Math.max(0.1, Number((performance.now() - start).toFixed(2)));
      const trimmed = sql.trim().toUpperCase();
      if (
        trimmed.startsWith('INSERT') ||
        trimmed.startsWith('UPDATE') ||
        trimmed.startsWith('DELETE') ||
        trimmed.startsWith('CREATE') ||
        trimmed.startsWith('DROP') ||
        trimmed.startsWith('ALTER')
      ) {
        this.bumpNode(nodeId);
      }

      if (results.length === 0) {
        return {
          columns: ['status'],
          rows: [[`OK (${db.getRowsModified()} row(s) modified)`]],
          durationMs,
          rowCount: db.getRowsModified(),
        };
      }

      const first = results[results.length - 1];
      return {
        columns: first.columns,
        rows: first.values,
        durationMs,
        rowCount: first.values.length,
      };
    } catch (err) {
      return {
        columns: [],
        rows: [],
        durationMs: Number((performance.now() - start).toFixed(2)),
        rowCount: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  getTableSnapshots(nodeId: string): TableSnapshot[] {
    const db = this.ensureDb(nodeId);
    if (!db) return [];
    const curV = this.nodeVersions.get(nodeId) ?? 0;
    const cached = this.tableCache.get(nodeId);
    if (cached && cached.v === curV) return cached.tables;

    const tablesRes = db.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
    );
    if (tablesRes.length === 0) return [];

    const snapshots: TableSnapshot[] = [];
    for (const row of tablesRes[0].values) {
      const name = String(row[0]);
      try {
        const countRes = db.exec(`SELECT COUNT(*) FROM "${name}";`);
        const count = Number(countRes[0]?.values[0]?.[0] ?? 0);
        const dataRes = db.exec(`SELECT * FROM "${name}" ORDER BY id DESC LIMIT 12;`);
        if (dataRes.length > 0) {
          snapshots.push({
            name,
            columns: dataRes[0].columns,
            rows: dataRes[0].values.map((r) =>
              r.map((cell) => (cell instanceof Uint8Array ? `[BLOB ${cell.length}B]` : cell))
            ),
            count,
          });
        } else {
          const pragmaRes = db.exec(`PRAGMA table_info("${name}");`);
          const cols = pragmaRes[0]?.values.map((r) => String(r[1])) ?? [];
          snapshots.push({ name, columns: cols, rows: [], count });
        }
      } catch {
        const dataRes = db.exec(`SELECT * FROM "${name}" LIMIT 12;`);
        snapshots.push({
          name,
          columns: dataRes[0]?.columns ?? [],
          rows: (dataRes[0]?.values ?? []).map((r) =>
            r.map((cell) => (cell instanceof Uint8Array ? `[BLOB ${cell.length}B]` : cell))
          ),
          count: dataRes[0]?.values.length ?? 0,
        });
      }
    }
    this.tableCache.set(nodeId, { v: curV, tables: snapshots });
    return snapshots;
  }

  getRowCounts(nodeId: string): Record<string, number> {
    const db = this.ensureDb(nodeId);
    if (!db) return { users: 0, orders: 0, events: 0 };
    const curV = this.nodeVersions.get(nodeId) ?? 0;
    const cached = this.rowCountCache.get(nodeId);
    if (cached && cached.v === curV) return cached.counts;

    const counts: Record<string, number> = {};
    for (const table of ['users', 'orders', 'events']) {
      try {
        const res = db.exec(`SELECT COUNT(*) FROM ${table};`);
        counts[table] = Number(res[0]?.values[0]?.[0] ?? 0);
      } catch {
        counts[table] = 0;
      }
    }
    this.rowCountCache.set(nodeId, { v: curV, counts });
    return counts;
  }
}

export const sqliteEngine = new SqliteWasmEngine();
