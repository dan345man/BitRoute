import React, { useRef, useState } from 'react';
import { saveDb, type SaveSlotRow } from '../engine/saveDb';
import type { BlueprintData } from '../types/simulation';
import { buildShareUrl, sanitizeBlueprint } from '../utils/blueprintShare';

function formatModeLabel(mode: string): string {
  if (mode === 'v1_scenarios') return 'Lab';
  if (mode === 'v2_builder') return 'Builder';
  if (mode === 'v3_challenges') return 'Challenges';
  return mode;
}
import {
  Database,
  Save,
  FolderOpen,
  Trash2,
  Download,
  Upload,
  Terminal,
  X,
  Play,
  Share2,
  Check,
  FileJson,
} from 'lucide-react';

interface SaveManagerModalProps {
  slots: SaveSlotRow[];
  currentBlueprint: BlueprintData;
  currentNodeCount: number;
  currentLinkCount: number;
  currentCost: number;
  onClose: () => void;
  onSaveSlot: (slotName: string) => Promise<void>;
  onLoadSlot: (slotId: number) => void;
  onDeleteSlot: (slotId: number) => Promise<void>;
  onImportBlueprintJson: (bp: BlueprintData) => void;
  onReloadFromSqliteFile: () => void;
}

export const SaveManagerModal: React.FC<SaveManagerModalProps> = ({
  slots,
  currentBlueprint,
  currentNodeCount,
  currentLinkCount,
  currentCost,
  onClose,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onImportBlueprintJson,
  onReloadFromSqliteFile,
}) => {
  const [slotName, setSlotName] = useState(`My Backend #${slots.length + 1}`);
  const [saving, setSaving] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'slots' | 'sql'>('slots');
  const [sqlText, setSqlText] = useState(
    'SELECT id, slot_name, mode, node_count, link_count, total_cost, updated_at FROM game_saves ORDER BY updated_at DESC;'
  );
  const [sqlResult, setSqlResult] = useState<{
    columns: string[];
    rows: (string | number | null)[][];
    error?: string;
  } | null>(null);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const sqliteInputRef = useRef<HTMLInputElement | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSlot(slotName);
      setSlotName(`My Backend #${slots.length + 2}`);
      setStatusMsg('Saved into your isolated SQLite workspace!');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyShareLink = async () => {
    const url = buildShareUrl(currentBlueprint);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      setStatusMsg('Shareable URL copied! Anyone opening it loads your exact backend.');
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      window.history.replaceState(null, '', url);
      setStatusMsg('Share URL applied to address bar — copy it from your browser!');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(currentBlueprint, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lsslsi-blueprint-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setStatusMsg('JSON blueprint is too large (max 512KB).');
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      const safe = sanitizeBlueprint(parsed);
      if (!safe) {
        setStatusMsg('Invalid or malformed blueprint JSON file.');
        return;
      }
      onImportBlueprintJson(safe);
      onClose();
    } catch {
      setStatusMsg('Could not parse JSON blueprint.');
    }
  };

  const handleDownloadSqlite = () => {
    const bytes = saveDb.exportBinary();
    if (!bytes) return;
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
      type: 'application/x-sqlite3',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lsslsi-saves.sqlite';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSqlite = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const res = await saveDb.importBinary(buf);
    if (res.ok) {
      onReloadFromSqliteFile();
      setStatusMsg('Imported .sqlite save database!');
    } else {
      setStatusMsg(`Import failed: ${res.error}`);
    }
  };

  const handleRunSql = (override?: string) => {
    const q = override ?? sqlText;
    if (override) setSqlText(override);
    setSqlResult(saveDb.runReadOnlyInspectSql(q));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="SQLite Save & Share Manager">
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Database size={16} className="text-sky-600" />
            <div>
              <div className="pixel-heading text-xs">SQLite Saves &amp; Share Blueprints</div>
              <div className="text-[10.5px] opacity-70">
                Isolated per-browser <code>.sqlite</code> database + shareable URLs
              </div>
            </div>
          </div>
          <button type="button" className="pixel-btn pixel-btn-xs" onClick={onClose} aria-label="Close Save Manager">
            <X size={13} />
          </button>
        </div>

        {/* Tabs & Export/Share Bar */}
        <div className="modal-tabs flex-wrap justify-between">
          <div className="flex gap-1.5">
            <button
              type="button"
              className={`pixel-btn pixel-btn-xs ${tab === 'slots' ? 'pixel-btn-sky' : ''}`}
              onClick={() => setTab('slots')}
            >
              <FolderOpen size={12} /> Save Slots ({slots.length})
            </button>
            <button
              type="button"
              className={`pixel-btn pixel-btn-xs ${tab === 'sql' ? 'pixel-btn-sky' : ''}`}
              onClick={() => {
                setTab('sql');
                if (!sqlResult) handleRunSql();
              }}
            >
              <Terminal size={12} /> SQL Tables
            </button>
          </div>

          <div className="flex gap-1.5 flex-wrap">
            <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-violet" onClick={handleCopyShareLink}>
              {copiedShare ? <Check size={12} /> : <Share2 size={12} />}
              <span>{copiedShare ? 'Copied Link!' : 'Copy Share Link'}</span>
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={handleExportJson} title="Export Blueprint JSON">
              <FileJson size={12} /> JSON
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={() => jsonInputRef.current?.click()} title="Import Blueprint JSON">
              <Upload size={11} /> Import JSON
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={handleDownloadSqlite} title="Download .sqlite DB">
              <Download size={11} /> .sqlite
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={() => sqliteInputRef.current?.click()} title="Import .sqlite DB">
              <Upload size={11} /> .sqlite
            </button>
            <input ref={jsonInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportJson} />
            <input ref={sqliteInputRef} type="file" accept=".sqlite,.db" style={{ display: 'none' }} onChange={handleImportSqlite} />
          </div>
        </div>

        <div className="modal-body">
          {statusMsg && <div className="change-effect-banner mb-3">{statusMsg}</div>}

          {tab === 'slots' ? (
            <div className="space-y-3">
              <form onSubmit={handleSave} className="inspector-section space-y-2">
                <div className="section-label">Save Current Pipeline via SQL INSERT</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={slotName}
                    onChange={(e) => setSlotName(e.target.value)}
                    placeholder="Save slot name..."
                    maxLength={48}
                    className="pixel-input flex-1"
                  />
                  <button type="submit" disabled={saving} className="pixel-btn pixel-btn-sm pixel-btn-emerald">
                    <Save size={12} /> {saving ? 'Saving...' : 'Save Slot'}
                  </button>
                </div>
                <div className="text-[10.5px] opacity-75">
                  Current canvas: <b>{currentNodeCount}</b> parts · <b>{currentLinkCount}</b> wires ·{' '}
                  <b>${currentCost.toFixed(2)}/mo</b>
                </div>
              </form>

              <div className="save-sql-preview">
                <div className="text-[9.5px] font-bold uppercase text-sky-300 mb-0.5">Last Executed SQL on Save DB:</div>
                <code>{saveDb.getLastSqlQuery()}</code>
              </div>

              <div className="space-y-1.5 max-h-60 overflow-auto">
                {slots.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-400 text-center text-xs opacity-70" style={{ borderRadius: 10 }}>
                    No rows in <code>game_saves</code> yet. Enter a name above and click <b>Save Slot</b>!
                  </div>
                ) : (
                  slots.map((slot) => (
                    <div key={slot.id} className="save-slot-row">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs truncate">
                          #{slot.id} · {slot.slotName}
                        </div>
                        <div className="text-[10.5px] opacity-75">
                          {formatModeLabel(slot.mode)} · {slot.nodeCount} parts · {slot.linkCount} wires · ${slot.totalCost.toFixed(2)}/mo ·{' '}
                          {new Date(slot.updatedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          className="pixel-btn pixel-btn-xs pixel-btn-sky"
                          onClick={() => {
                            onLoadSlot(slot.id);
                            onClose();
                          }}
                        >
                          <FolderOpen size={11} /> Load
                        </button>
                        <button
                          type="button"
                          className="pixel-btn pixel-btn-xs pixel-btn-red"
                          onClick={() => onDeleteSlot(slot.id)}
                          aria-label={`Delete save slot ${slot.slotName}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-1.5 flex-wrap">
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs"
                  onClick={() =>
                    handleRunSql(
                      'SELECT id, slot_name, mode, node_count, link_count, total_cost, updated_at FROM game_saves ORDER BY updated_at DESC;'
                    )
                  }
                >
                  game_saves
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs"
                  onClick={() => handleRunSql('SELECT * FROM challenge_progress ORDER BY challenge_id;')}
                >
                  challenge_progress
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs"
                  onClick={() => handleRunSql("SELECT name, sql FROM sqlite_master WHERE type='table';")}
                >
                  Schema
                </button>
              </div>
              <textarea
                value={sqlText}
                onChange={(e) => setSqlText(e.target.value)}
                rows={3}
                className="sql-textarea"
                spellCheck={false}
              />
              <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-emerald w-full" onClick={() => handleRunSql()}>
                <Play size={11} /> Run SQL on Save Database
              </button>

              {sqlResult && (
                <div>
                  {sqlResult.error ? (
                    <div className="p-2 border border-red-800 bg-red-50 text-red-800 text-[11px]">{sqlResult.error}</div>
                  ) : (
                    <div className="sql-table-wrap">
                      <table className="sql-table">
                        <thead>
                          <tr>
                            {sqlResult.columns.map((c) => (
                              <th key={c}>{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sqlResult.rows.map((r, ri) => (
                            <tr key={ri}>
                              {r.map((cell, ci) => (
                                <td key={ci}>{cell === null ? 'NULL' : String(cell)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
