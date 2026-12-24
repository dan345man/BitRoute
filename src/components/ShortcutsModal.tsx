import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Drag OUT → IN', desc: 'Wire any output port to any target computer (or click OUT then click target)' },
  { keys: 'Click Wire', desc: 'Inspect what flows over a connection, or click Cut Wire to remove it' },
  { keys: 'Drag Background', desc: 'Pan around the infinite canvas freely (or Scroll Wheel to zoom)' },
  { keys: 'Ctrl + Z / Ctrl + Y', desc: 'Undo or Redo any placed part, move, or wire edit' },
  { keys: 'Delete / Backspace', desc: 'Remove the currently selected computer sprite or highlighted wire' },
  { keys: 'Space', desc: 'Pause or Resume the simulation clock & flying packets' },
  { keys: 'Escape', desc: 'Cancel active wiring or close any open modal/drawer' },
  { keys: '?', desc: 'Open or close this Controls & Shortcuts reference' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Keyboard size={16} className="text-sky-600" />
            <span className="pixel-heading text-xs">Controls &amp; Keyboard Shortcuts</span>
          </div>
          <button type="button" className="pixel-btn pixel-btn-xs" onClick={onClose} aria-label="Close shortcuts">
            <X size={13} />
          </button>
        </div>
        <div className="modal-body space-y-2">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-200 text-xs">
              <kbd className="kbd-chip">{s.keys}</kbd>
              <span className="text-right opacity-80 text-[11px]">{s.desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
