import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type { BlueprintData } from '../types/simulation';
import { sanitizeBlueprint } from '../utils/blueprintShare';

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
const MAX_SQLITE_IMPORT_BYTES = 4 * 1024 * 1024;
const SQLITE_HEADER = 'SQLite format 3\0';

/** Generates a 128-bit cryptographically random workspace ID so browser saves cannot be guessed. */
function generateSecureWorkspaceId(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ws_${hex}`;
}

export function getWorkspaceId(): string {
  try {
    let id = localStorage.getItem(WS_KEY);
    if (!id || !/^[a-zA-Z0-9_-]{12,64}$/.test(id)) {
      id = generateSecureWorkspaceId();
      localStorage.setItem(WS_KEY, id);
    }
    return id;
  } catch {
    return 'ws_browser_session_local';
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

function hasSqliteMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 100) return false;
  for (let i = 0; i < SQLITE_HEADER.length; i++) {
    if (bytes[i] !== SQLITE_HEADER.charCodeAt(i)) return false;
  }
  return true;
}

/** Strict single-statement read-only SQL allowlist for the Save DB SQL inspector. */
function validateReadOnlySql(sql: string): string | null {
  const stripped = sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();

  if (!stripped) return 'Please enter a SELECT query.';
  const withoutTrailingSemi = stripped.replace(/;+\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    return 'Blocked: Multiple SQL statements are not allowed in the read-only Save Inspector.';
  }
  if (!/^(SELECT|EXPLAIN\s+QUERY\s+PLAN\s+SELECT|PRAGMA\s+(table_info|table_list|database_list|integrity_check))\b/i.test(withoutTrailingSemi)) {
    return 'Blocked: Save DB Inspector is strictly READ-ONLY (SELECT / read-only PRAGMA only).';
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX|TRIGGER)\b/i.test(withoutTrailingSemi)) {
    return 'Blocked: Write/DDL statements cannot modify save records or challenge stars directly.';
  }
  return null;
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
        if (res.ok && res.status === 200 && res.headers.get('X-LSSLSI-Empty') !== '1') {
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          if (hasSqliteMagicHeader(bytes)) {
            loadedBytes = bytes;
          }
        }
      } catch {
        // offline / browser-only fallback
      }

      // 2. Fallback to localStorage base64 .sqlite binary
      if (!loadedBytes) {
        try {
          const b64 = localStorage.getItem(LS_KEY);
          if (b64) {
            const bytes = base64ToUint8(b64);
            if (hasSqliteMagicHeader(bytes)) loadedBytes = bytes;
          }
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
    const cleanName =
      slotName
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim()
        .slice(0, 48) || `Save ${new Date().toLocaleTimeString()}`;
    const safeBp = sanitizeBlueprint(blueprint) ?? blueprint;
    const now = new Date().toISOString();
    const sql = `INSERT INTO game_saves (slot_name, mode, node_count, link_count, total_cost, blueprint_json, updated_at)
VALUES ($name, $mode, $nodes, $links, $cost, $json, $now)
ON CONFLICT(slot_name) DO UPDATE SET
  mode=excluded.mode, node_count=excluded.node_count, link_count=excluded.link_count,
  total_cost=excluded.total_cost, blueprint_json=excluded.blueprint_json, updated_at=excluded.updated_at;`;

    this.db.run(sql, {
      $name: cleanName,
      $mode: safeBp.mode,
      $nodes: safeBp.nodes.length,
      $links: safeBp.links.length,
      $cost: Number(Math.max(0, totalCost).toFixed(2)),
      $json: JSON.stringify(safeBp),
      $now: now,
    });
    this.lastSqlQuery = `INSERT INTO game_saves (slot_name, mode, node_count, link_count, total_cost) VALUES ('${cleanName.replace(/'/g, "''")}', '${safeBp.mode}', ${safeBp.nodes.length}, ${safeBp.links.length}, ${Math.max(0, totalCost).toFixed(2)}) ON CONFLICT DO UPDATE;`;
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
    if (!this.db || !Number.isInteger(id) || id < 1) return null;
    const stmt = this.db.prepare('SELECT blueprint_json FROM game_saves WHERE id = $id;');
    this.lastSqlQuery = `SELECT blueprint_json FROM game_saves WHERE id = ${id};`;
    try {
      stmt.bind({ $id: id });
      if (!stmt.step()) return null;
      const row = stmt.get();
      const parsed = JSON.parse(String(row[0]));
      return sanitizeBlueprint(parsed);
    } catch {
      return null;
    } finally {
      stmt.free();
    }
  }

  async deleteSlot(id: number): Promise<void> {
    if (!this.db || !Number.isInteger(id) || id < 1) return;
    this.db.run('DELETE FROM game_saves WHERE id = $id;', { $id: id });
    this.lastSqlQuery = `DELETE FROM game_saves WHERE id = ${id};`;
    await this.persist();
  }

  async saveChallengeStars(challengeId: string, stars: number): Promise<void> {
    await this.init();
    if (!this.db) return;
    const safeStars = Math.max(0, Math.min(3, Math.round(stars)));
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO challenge_progress (challenge_id, best_stars, completed_at)
       VALUES ($id, $stars, $now)
       ON CONFLICT(challenge_id) DO UPDATE SET
         best_stars = MAX(challenge_progress.best_stars, excluded.best_stars),
         completed_at = excluded.completed_at;`,
      { $id: challengeId, $stars: safeStars, $now: now }
    );
    this.lastSqlQuery = `INSERT INTO challenge_progress (challenge_id, best_stars) VALUES ('${challengeId.replace(/'/g, "''")}', ${safeStars}) ON CONFLICT DO UPDATE;`;
    await this.persist();
  }

  getChallengeStars(): Record<string, number> {
    if (!this.db) return {};
    const res = this.db.exec('SELECT challenge_id, best_stars FROM challenge_progress;');
    if (res.length === 0) return {};
    const map: Record<string, number> = {};
    for (const row of res[0].values) {
      const stars = Math.max(0, Math.min(3, Math.round(Number(row[1]) || 0)));
      map[String(row[0])] = stars;
    }
    return map;
  }

  exportBinary(): Uint8Array | null {
    return this.db ? this.db.export() : null;
  }

  async importBinary(bytes: Uint8Array): Promise<{ ok: boolean; error?: string }> {
    await this.init();
    if (!this.SQL) return { ok: false, error: 'SQLite WASM not ready' };
    if (bytes.byteLength > MAX_SQLITE_IMPORT_BYTES) {
      return { ok: false, error: 'File too large (max 4MB SQLite file).' };
    }
    if (!hasSqliteMagicHeader(bytes)) {
      return { ok: false, error: 'Invalid file — missing SQLite 3 binary header.' };
    }
    try {
      const candidate = new this.SQL.Database(bytes);
      candidate.run(SAVE_SCHEMA);
      // Integrity smoke test before replacing active DB
      candidate.exec('SELECT COUNT(*) FROM game_saves;');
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
    const blockedReason = validateReadOnlySql(sql);
    if (blockedReason) {
      return { columns: [], rows: [], error: blockedReason };
    }
    try {
      this.lastSqlQuery = sql;
      const res = this.db.exec(sql);
      if (res.length === 0) return { columns: ['result'], rows: [['OK (0 rows)']] };
      return {
        columns: res[0].columns,
        rows: res[0].values.slice(0, 100).map((r) =>
          r.map((c) => (c instanceof Uint8Array ? `[BLOB ${c.length}B]` : c))
        ),
      };
    } catch (err) {
      return { columns: [], rows: [], error: err instanceof Error ? err.message : String(err) };
    }
  }
}

export const saveDb = new GameSaveSqliteDb();
