import React, { useState } from 'react';
import { saveDb, type SaveSlotRow } from '../engine/saveDb';
import { Database, Save, FolderOpen, Trash2, Download, Terminal, X, Play } from 'lucide-react';

interface SaveManagerModalProps {
  slots: SaveSlotRow[];
  currentNodeCount: number;
  currentLinkCount: number;
  currentCost: number;
  onClose: () => void;
  onSaveSlot: (slotName: string) => Promise<void>;
  onLoadSlot: (slotId: number) => void;
  onDeleteSlot: (slotId: number) => Promise<void>;
}

export const SaveManagerModal: React.FC<SaveManagerModalProps> = ({
  slots,
  currentNodeCount,
  currentLinkCount,
  currentCost,
  onClose,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
}) => {
  const [slotName, setSlotName] = useState(`My Backend #${slots.length + 1}`);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'slots' | 'sql'>('slots');
  const [sqlText, setSqlText] = useState(
    'SELECT id, slot_name, mode, node_count, link_count, total_cost, updated_at FROM game_saves ORDER BY updated_at DESC;'
  );
  const [sqlResult, setSqlResult] = useState<{
    columns: string[];
    rows: (string | number | null)[][];
    error?: string;
  } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSlot(slotName);
      setSlotName(`My Backend #${slots.length + 2}`);
    } finally {
      setSaving(false);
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

  const handleRunSql = (override?: string) => {
    const q = override ?? sqlText;
    if (override) setSqlText(override);
    setSqlResult(saveDb.runReadOnlyInspectSql(q));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Database size={16} className="text-sky-600" />
            <div>
              <div className="pixel-heading text-xs">SQLITE GAME SAVE MANAGER</div>
              <div className="text-[10px] opacity-70">
                Real <code>lsslsi-saves.sqlite</code> database · synced to browser &amp; Express
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={handleDownloadSqlite} title="Download raw .sqlite file">
              <Download size={12} /> .sqlite
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={onClose}>
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="modal-tabs">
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
            <Terminal size={12} /> Inspect Save SQL Tables
          </button>
        </div>

        <div className="modal-body">
          {tab === 'slots' ? (
            <div className="space-y-3">
              {/* Save Current Architecture Form */}
              <form onSubmit={handleSave} className="inspector-section space-y-2">
                <div className="section-label">SAVE CURRENT PIPELINE VIA SQL INSERT</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={slotName}
                    onChange={(e) => setSlotName(e.target.value)}
                    placeholder="Save slot name..."
                    className="pixel-input flex-1"
                  />
                  <button type="submit" disabled={saving} className="pixel-btn pixel-btn-sm pixel-btn-emerald">
                    <Save size={12} /> {saving ? 'Saving...' : 'Save Slot'}
                  </button>
                </div>
                <div className="text-[10px] opacity-75">
                  Current field: <b>{currentNodeCount}</b> parts · <b>{currentLinkCount}</b> wires ·{' '}
                  <b>${currentCost.toFixed(2)}/mo</b>
                </div>
              </form>

              {/* Last Executed Save SQL Query */}
              <div className="save-sql-preview">
                <div className="text-[9.5px] font-bold uppercase text-sky-300 mb-0.5">Last Executed SQL on Save DB:</div>
                <code>{saveDb.getLastSqlQuery()}</code>
              </div>

              {/* Saved Slots List */}
              <div className="space-y-1.5 max-h-60 overflow-auto">
                {slots.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-400 text-center text-xs opacity-70">
                    No rows in <code>game_saves</code> yet. Enter a name above and click <b>Save Slot</b>!
                  </div>
                ) : (
                  slots.map((slot) => (
                    <div key={slot.id} className="save-slot-row">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs truncate">
                          #{slot.id} · {slot.slotName}
                        </div>
                        <div className="text-[10px] opacity-75">
                          {slot.mode} · {slot.nodeCount} parts · {slot.linkCount} wires · ${slot.totalCost.toFixed(2)}/mo ·{' '}
                          {new Date(slot.updatedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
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
                          title="DELETE FROM game_saves"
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
                  sqlite_master (Schema)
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
                <Play size={11} /> Run SQL on lsslsi-saves.sqlite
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
