import React, { memo, useState } from 'react';
import type { NodeKind } from '../types/simulation';
import { CATEGORY_LABELS, SPRITE_GUIDES, type SpriteGuide } from '../data/explanations';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { ChevronLeft, ChevronRight, Boxes, Plus, X, Search } from 'lucide-react';

interface PartsToolboxProps {
  onAddNode: (kind: NodeKind) => void;
  defaultOpen?: boolean;
  isCompact?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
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

export const PartsToolbox: React.FC<PartsToolboxProps> = memo(
  ({ onAddNode, defaultOpen = true, isCompact = false, mobileOpen = false, onCloseMobile }) => {
    const [desktopOpen, setDesktopOpen] = useState(defaultOpen);
    const [query, setQuery] = useState('');

    if (isCompact) {
      if (!mobileOpen) return null;
    } else if (!desktopOpen) {
      return (
        <div className="toolbox-collapsed">
          <button
            type="button"
            className="pixel-btn pixel-btn-xs pixel-btn-sky toolbox-expand-btn"
            onClick={() => setDesktopOpen(true)}
            title="Open Backend Parts Toolbox"
            aria-label="Open Backend Parts Toolbox"
          >
            <ChevronRight size={14} />
            <Boxes size={14} />
            <span className="toolbox-vertical-label">PARTS</span>
          </button>
        </div>
      );
    }

    const q = query.trim().toLowerCase();

    return (
      <aside className="toolbox-panel" aria-label="Backend Parts Toolbox">
        <div className="toolbox-header">
          <div className="flex items-center gap-2">
            <Boxes size={15} className="text-sky-600" />
            <span className="pixel-heading text-xs">Backend Parts</span>
          </div>
          <button
            type="button"
            className="pixel-btn pixel-btn-xs"
            onClick={() => (isCompact ? onCloseMobile?.() : setDesktopOpen(false))}
            title="Close Toolbox"
            aria-label="Close Toolbox"
          >
            {isCompact ? <X size={13} /> : <ChevronLeft size={13} />}
          </button>
        </div>

        <div className="toolbox-search-wrap">
          <Search size={12} className="opacity-50 flex-shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search parts (database, memory, login...)"
            className="toolbox-search-input"
            aria-label="Filter backend parts"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="opacity-60 hover:opacity-100"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="toolbox-tip">
          {isCompact
            ? 'Tap any part to add it, then tap green OUT → target to wire!'
            : 'Drag onto canvas (or click), then wire OUT → IN dots.'}
        </div>

        <div className="toolbox-body">
          {CATEGORIES.map((cat) => {
            const matchingKinds = KINDS_BY_CATEGORY[cat].filter((kind) => {
              if (!q) return true;
              const g = SPRITE_GUIDES[kind];
              return (
                g.name.toLowerCase().includes(q) ||
                g.shortDesc.toLowerCase().includes(q) ||
                g.realWorldExamples.toLowerCase().includes(q) ||
                kind.includes(q)
              );
            });
            if (matchingKinds.length === 0) return null;

            return (
              <div key={cat} className="toolbox-group">
                <div className="toolbox-group-label">{CATEGORY_LABELS[cat]}</div>
                <div className="space-y-1.5">
                  {matchingKinds.map((kind) => {
                    const guide = SPRITE_GUIDES[kind];
                    return (
                      <div
                        key={kind}
                        draggable={!isCompact}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-lsslsi-kind', kind);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => {
                          onAddNode(kind);
                          if (isCompact) onCloseMobile?.();
                        }}
                        className="toolbox-item"
                        title={`${guide.name}: ${guide.summary} (${guide.baseCostNote})`}
                      >
                        <div className="toolbox-item-icon">
                          <PixelComputerSprite kind={kind} size={28} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-[11px] truncate">{guide.name}</span>
                            <Plus size={12} className="opacity-50 flex-shrink-0" />
                          </div>
                          <div className="text-[10px] opacity-70 truncate">{guide.shortDesc}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    );
  }
);
