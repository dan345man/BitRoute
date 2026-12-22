import React, { useState } from 'react';
import type { NodeKind } from '../types/simulation';
import { CATEGORY_LABELS, SPRITE_GUIDES, type SpriteGuide } from '../data/explanations';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { ChevronLeft, ChevronRight, Boxes, Plus } from 'lucide-react';

interface PartsToolboxProps {
  onAddNode: (kind: NodeKind) => void;
  defaultOpen?: boolean;
}

const CATEGORIES: SpriteGuide['category'][] = ['traffic', 'edge', 'routing', 'compute', 'async', 'data'];

const KINDS_BY_CATEGORY: Record<SpriteGuide['category'], NodeKind[]> = {
  traffic: ['client', 'cron'],
  edge: ['gateway', 'auth', 'cache'],
  routing: ['router', 'loadbalancer', 'breaker'],
  compute: ['serverless', 'server'],
  async: ['queue', 'dlq'],
  data: ['sqlite_primary', 'sqlite_replica', 'blob'],
};

export const PartsToolbox: React.FC<PartsToolboxProps> = ({ onAddNode, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);

  if (!open) {
    return (
      <div className="toolbox-collapsed">
        <button
          type="button"
          className="pixel-btn pixel-btn-xs pixel-btn-sky toolbox-expand-btn"
          onClick={() => setOpen(true)}
          title="Open Backend Parts Toolbox"
        >
          <ChevronRight size={14} />
          <Boxes size={14} />
          <span className="toolbox-vertical-label">PARTS</span>
        </button>
      </div>
    );
  }

  return (
    <aside className="toolbox-panel">
      <div className="toolbox-header">
        <div className="flex items-center gap-1.5">
          <Boxes size={14} />
          <span className="pixel-heading text-[11px]">BACKEND PARTS</span>
        </div>
        <button
          type="button"
          className="pixel-btn pixel-btn-xs"
          onClick={() => setOpen(false)}
          title="Collapse Toolbox"
        >
          <ChevronLeft size={13} />
        </button>
      </div>

      <div className="toolbox-tip">
        Drag any part onto the field (or click) — then drag <b>OUT → IN</b> dots to wire!
      </div>

      <div className="toolbox-body">
        {CATEGORIES.map((cat) => (
          <div key={cat} className="toolbox-group">
            <div className="toolbox-group-label">{CATEGORY_LABELS[cat]}</div>
            <div className="space-y-1">
              {KINDS_BY_CATEGORY[cat].map((kind) => {
                const guide = SPRITE_GUIDES[kind];
                return (
                  <div
                    key={kind}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-lsslsi-kind', kind);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onAddNode(kind)}
                    className="toolbox-item"
                    title={`${guide.name}: ${guide.summary} (${guide.baseCostNote})`}
                  >
                    <div className="toolbox-item-icon">
                      <PixelComputerSprite kind={kind} size={28} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[10.5px] truncate">{guide.name}</span>
                        <Plus size={11} className="opacity-60 flex-shrink-0" />
                      </div>
                      <div className="text-[9.5px] opacity-70 truncate">{guide.shortDesc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
};
