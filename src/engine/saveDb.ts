import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type { BlueprintData } from '../types/simulation';

export interface SaveSlotRow {
  id: number;
  slotName: string;
  mode: string;
  nodeCount: number;
  linkCount: number;
  totalCost: number;
  blueprintJson: string;
  updatedAt: string;
}

const SAVE_SCHEMA = `
CREATE TABLE IF NOT EXISTS game_saves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_name TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL,
  node_count INTEGER NOT NULL DEFAULT 0,
  link_count INTEGER NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  blueprint_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS challenge_progress (
  challenge_id TEXT PRIMARY KEY,
  best_stars INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT NOT NULL
);
`;

const LS_KEY = 'lsslsi_saves_sqlite_b64';
const WS_KEY = 'lsslsi_workspace_id';

export function getWorkspaceId(): string {
  try {
    let id = localStorage.getItem(WS_KEY);
    if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
      id = `ws_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(WS_KEY, id);
    }
    return id;
  } catch {
    return 'ws_browser_session';
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Real SQLite database dedicated to persisting game save slots & challenge stars via actual SQL queries!
 * Exports a genuine .sqlite binary file to both localStorage and Express (/api/save-db).
 */
export class GameSaveSqliteDb {
  private SQL: SqlJsStatic | null = null;
  private db: Database | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private lastSqlQuery = 'SELECT id, slot_name, mode, node_count, link_count, total_cost, updated_at FROM game_saves ORDER BY updated_at DESC;';

  async init(): Promise<void> {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.SQL = await initSqlJs({
        locateFile: () => '/sql-wasm.wasm',
      });

      let loadedBytes: Uint8Array | null = null;

      // 1. Try loading this browser's isolated .sqlite binary from Express backend first
      try {
        const res = await fetch('/api/save-db', {
          headers: { 'X-LSSLSI-Workspace': getWorkspaceId() },
        });
        if (res.ok && res.status === 200) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength >= 100) {
            loadedBytes = new Uint8Array(buf);
          }
        }
      } catch {
        // offline / browser-only fallback
      }

      // 2. Fallback to localStorage base64 .sqlite binary
      if (!loadedBytes) {
        try {
          const b64 = localStorage.getItem(LS_KEY);
          if (b64) loadedBytes = base64ToUint8(b64);
        } catch {
          // ignore
        }
      }

      try {
        this.db = loadedBytes ? new this.SQL.Database(loadedBytes) : new this.SQL.Database();
        this.db.run(SAVE_SCHEMA);
      } catch {
        this.db = new this.SQL.Database();
        this.db.run(SAVE_SCHEMA);
      }

      this.ready = true;
    })();

    return this.initPromise;
  }

  isReady(): boolean {
    return this.ready;
  }

  getLastSqlQuery(): string {
    return this.lastSqlQuery;
  }

  private async persist(): Promise<void> {
    if (!this.db) return;
    const bytes = this.db.export();
    try {
      localStorage.setItem(LS_KEY, uint8ToBase64(bytes));
    } catch {
      // ignore quota
    }
    try {
      await fetch('/api/save-db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-LSSLSI-Workspace': getWorkspaceId(),
        },
        body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      });
    } catch {
      // ignore if Express is offline
    }
  }

  async saveSlot(slotName: string, blueprint: BlueprintData, totalCost: number): Promise<void> {
    await this.init();
    if (!this.db) return;
    const cleanName = slotName.trim() || `Save ${new Date().toLocaleTimeString()}`;
    const now = new Date().toISOString();
    const sql = `INSERT INTO game_saves (slot_name, mode, node_count, link_count, total_cost, blueprint_json, updated_at)
VALUES ($name, $mode, $nodes, $links, $cost, $json, $now)
ON CONFLICT(slot_name) DO UPDATE SET
  mode=excluded.mode, node_count=excluded.node_count, link_count=excluded.link_count,
  total_cost=excluded.total_cost, blueprint_json=excluded.blueprint_json, updated_at=excluded.updated_at;`;

    this.db.run(sql, {
      $name: cleanName,
      $mode: blueprint.mode,
      $nodes: blueprint.nodes.length,
      $links: blueprint.links.length,
      $cost: Number(totalCost.toFixed(2)),
      $json: JSON.stringify(blueprint),
      $now: now,
    });
    this.lastSqlQuery = `INSERT INTO game_saves (slot_name, mode, node_count, link_count, total_cost) VALUES ('${cleanName.replace(/'/g, "''")}', '${blueprint.mode}', ${blueprint.nodes.length}, ${blueprint.links.length}, ${totalCost.toFixed(2)}) ON CONFLICT DO UPDATE;`;
    await this.persist();
  }

  listSlots(): SaveSlotRow[] {
    if (!this.db) return [];
    const sql =
      'SELECT id, slot_name, mode, node_count, link_count, total_cost, blueprint_json, updated_at FROM game_saves ORDER BY updated_at DESC;';
    const res = this.db.exec(sql);
    if (res.length === 0) return [];
    return res[0].values.map((row) => ({
      id: Number(row[0]),
      slotName: String(row[1]),
      mode: String(row[2]),
      nodeCount: Number(row[3]),
      linkCount: Number(row[4]),
      totalCost: Number(row[5]),
      blueprintJson: String(row[6]),
      updatedAt: String(row[7]),
    }));
  }

  loadSlotBlueprint(id: number): BlueprintData | null {
    if (!this.db) return null;
    const sql = `SELECT blueprint_json FROM game_saves WHERE id = ${Number(id)};`;
    this.lastSqlQuery = sql;
    const res = this.db.exec(sql);
    if (res.length === 0 || res[0].values.length === 0) return null;
    try {
      return JSON.parse(String(res[0].values[0][0])) as BlueprintData;
    } catch {
      return null;
    }
  }

  async deleteSlot(id: number): Promise<void> {
    if (!this.db) return;
    const sql = `DELETE FROM game_saves WHERE id = ${Number(id)};`;
    this.db.run(sql);
    this.lastSqlQuery = sql;
    await this.persist();
  }

  async saveChallengeStars(challengeId: string, stars: number): Promise<void> {
    await this.init();
    if (!this.db) return;
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO challenge_progress (challenge_id, best_stars, completed_at)
       VALUES ($id, $stars, $now)
       ON CONFLICT(challenge_id) DO UPDATE SET
         best_stars = MAX(challenge_progress.best_stars, excluded.best_stars),
         completed_at = excluded.completed_at;`,
      { $id: challengeId, $stars: stars, $now: now }
    );
    this.lastSqlQuery = `INSERT INTO challenge_progress (challenge_id, best_stars) VALUES ('${challengeId}', ${stars}) ON CONFLICT DO UPDATE;`;
    await this.persist();
  }

  getChallengeStars(): Record<string, number> {
    if (!this.db) return {};
    const res = this.db.exec('SELECT challenge_id, best_stars FROM challenge_progress;');
    if (res.length === 0) return {};
    const map: Record<string, number> = {};
    for (const row of res[0].values) {
      map[String(row[0])] = Number(row[1]);
    }
    return map;
  }

  exportBinary(): Uint8Array | null {
    return this.db ? this.db.export() : null;
  }

  async importBinary(bytes: Uint8Array): Promise<{ ok: boolean; error?: string }> {
    await this.init();
    if (!this.SQL) return { ok: false, error: 'SQLite WASM not ready' };
    try {
      const candidate = new this.SQL.Database(bytes);
      candidate.run(SAVE_SCHEMA);
      if (this.db) this.db.close();
      this.db = candidate;
      this.lastSqlQuery = '-- Imported external .sqlite database file!';
      await this.persist();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid SQLite file' };
    }
  }

  runReadOnlyInspectSql(sql: string): { columns: string[]; rows: (string | number | null)[][]; error?: string } {
    if (!this.db) return { columns: [], rows: [], error: 'Save DB initializing...' };
    try {
      this.lastSqlQuery = sql;
      const res = this.db.exec(sql);
      if (res.length === 0) return { columns: ['result'], rows: [['OK (0 rows)']] };
      return {
        columns: res[0].columns,
        rows: res[0].values.map((r) => r.map((c) => (c instanceof Uint8Array ? `[BLOB ${c.length}B]` : c))),
      };
    } catch (err) {
      return { columns: [], rows: [], error: err instanceof Error ? err.message : String(err) };
    }
  }
}

export const saveDb = new GameSaveSqliteDb();
