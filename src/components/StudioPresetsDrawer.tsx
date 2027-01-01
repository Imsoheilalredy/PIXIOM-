import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Palette,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { engineRegistry } from '../core/renderingCore';
import {
  BUILTIN_STUDIO_PRESETS,
  PRESET_CATEGORIES,
  type PresetFilterId,
  type StudioPreset,
} from '../studio/presets';

export interface StudioPresetsDrawerProps {
  open: boolean;
  activePresetId: string | null;
  customPresets: readonly StudioPreset[];
  onApplyPreset: (preset: StudioPreset) => void;
  onApplyRandomPreset: () => void;
  onSaveCurrentPreset: (name: string) => void;
  onDeleteCustomPreset: (presetId: string) => void;
  onClose: () => void;
}

export const StudioPresetsDrawer: React.FC<StudioPresetsDrawerProps> = ({
  open,
  activePresetId,
  customPresets,
  onApplyPreset,
  onApplyRandomPreset,
  onSaveCurrentPreset,
  onDeleteCustomPreset,
  onClose,
}) => {
  const [filter, setFilter] = useState<PresetFilterId>('all');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const visiblePresets = useMemo(() => {
    if (filter === 'all') {
      return BUILTIN_STUDIO_PRESETS;
    }
    if (filter === 'saved') {
      return customPresets;
    }
    return BUILTIN_STUDIO_PRESETS.filter((p) => p.category === filter);
  }, [filter, customPresets]);

  const activePresetName = useMemo(() => {
    if (!activePresetId) return null;
    const found =
      BUILTIN_STUDIO_PRESETS.find((p) => p.id === activePresetId) ??
      customPresets.find((p) => p.id === activePresetId);
    return found?.name ?? null;
  }, [activePresetId, customPresets]);

  if (!open) return null;

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) return;
    onSaveCurrentPreset(trimmed);
    setDraftName('');
    setShowSaveForm(false);
    setFilter('saved');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/52 backdrop-blur-[2px] flex items-end sm:items-stretch sm:justify-end"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Studio Presets"
        data-testid="studio-presets-drawer"
        className="glass-floating w-full sm:w-[440px] max-h-[82dvh] sm:max-h-none sm:h-full rounded-t-2xl sm:rounded-t-none sm:rounded-l-2xl border-t sm:border-t-0 sm:border-l border-white/[0.11] flex flex-col overflow-hidden pb-safe"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#6EA8FE]/15 border border-[#6EA8FE]/30 flex items-center justify-center text-[#87BAFF] shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[14px] font-semibold text-white leading-tight truncate">
                  Studio Presets
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono-code text-slate-300 tabular-nums shrink-0">
                  {BUILTIN_STUDIO_PRESETS.length + customPresets.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {activePresetName ? `Active: ${activePresetName}` : 'Curated grids, engines & palettes'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio Presets"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Strip: Random Preset + Save Current */}
        <div className="px-4 py-2.5 border-b border-white/[0.07] bg-white/[0.015] space-y-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="random-preset-btn"
              onClick={onApplyRandomPreset}
              className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-medium text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
              <span>Random Preset</span>
            </button>

            <button
              type="button"
              data-testid="toggle-save-preset-btn"
              onClick={() => setShowSaveForm((v) => !v)}
              className={`h-9 px-3 rounded-xl border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                showSaveForm
                  ? 'bg-[#6EA8FE]/20 border-[#6EA8FE]/50 text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.09] text-slate-200'
              }`}
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
              <span>Save Current</span>
            </button>
          </div>

          {showSaveForm && (
            <form onSubmit={handleSaveSubmit} className="flex items-center gap-1.5 pt-0.5">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Name your studio preset…"
                maxLength={44}
                autoFocus
                data-testid="save-preset-name-input"
                className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#0D1017] border border-white/[0.12] focus:border-[#6EA8FE]/60 focus:outline-none text-[12px] text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={!draftName.trim()}
                data-testid="confirm-save-preset-btn"
                className="h-8 px-3 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:opacity-40 disabled:cursor-not-allowed text-[#070B13] text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
              >
                Save
              </button>
            </form>
          )}
        </div>

        {/* Horizontal Scrollable Category Filter Chips */}
        <div
          role="tablist"
          aria-label="Preset Categories"
          className="px-4 py-2.5 border-b border-white/[0.07] flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            data-testid="preset-filter-all"
            onClick={() => setFilter('all')}
            className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
              filter === 'all'
                ? 'bg-[#6EA8FE]/22 text-white border-[#6EA8FE]/45'
                : 'bg-white/[0.035] text-slate-300 hover:text-white hover:bg-white/[0.08] border-white/[0.07]'
            }`}
          >
            All ({BUILTIN_STUDIO_PRESETS.length})
          </button>

          {PRESET_CATEGORIES.map((cat) => {
            const active = filter === cat.id;
            const label =
              cat.id === 'saved' && customPresets.length > 0
                ? `${cat.label} (${customPresets.length})`
                : cat.label;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`preset-filter-${cat.id}`}
                onClick={() => setFilter(cat.id)}
                className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#6EA8FE]/22 text-white border-[#6EA8FE]/45'
                    : 'bg-white/[0.035] text-slate-300 hover:text-white hover:bg-white/[0.08] border-white/[0.07]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Preset Cards List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5">
          {visiblePresets.length === 0 ? (
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] p-6 text-center space-y-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-slate-400 mx-auto">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <p className="text-[12.5px] font-medium text-slate-200">No saved presets yet</p>
              <p className="text-[11.5px] text-slate-400 leading-relaxed max-w-[260px] mx-auto">
                Dial in your favorite grid, engine, and color palette, then tap <span className="text-slate-200">Save Current</span> to store it locally.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {visiblePresets.map((preset) => {
                const isActive = preset.id === activePresetId;
                const engineShort = engineRegistry.get(preset.engineId).shortName;
                const gridLabel = preset.gridMode === 'adaptive' ? 'Adaptive' : 'Regular';
                const hasSwatches =
                  Boolean(preset.previewSwatches && preset.previewSwatches.length > 0);

                return (
                  <div
                    key={preset.id}
                    data-testid={`preset-card-${preset.id}`}
                    className={`group relative rounded-xl border transition-all ${
                      isActive
                        ? 'bg-[#6EA8FE]/14 border-[#6EA8FE]/60 shadow-[0_0_0_1px_rgba(110,168,254,0.22)]'
                        : 'bg-white/[0.03] hover:bg-white/[0.065] border-white/[0.08] hover:border-white/[0.16]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onApplyPreset(preset)}
                      className="w-full text-left p-3 space-y-2.5 cursor-pointer block"
                    >
                      {/* Title + Active Check */}
                      <div className="flex items-start justify-between gap-1.5 pr-4">
                        <span
                          className={`text-[12.5px] font-semibold leading-snug line-clamp-1 ${
                            isActive ? 'text-white' : 'text-slate-100'
                          }`}
                          title={preset.name}
                        >
                          {preset.name}
                        </span>
                        {isActive && (
                          <span
                            className="w-4 h-4 rounded-full bg-[#6EA8FE] text-[#070B13] flex items-center justify-center shrink-0 mt-0.5"
                            aria-label="Active preset"
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>

                      {/* Engine + Grid Badge */}
                      <div className="flex items-center gap-1.5 text-[10.5px] font-mono-code text-slate-400 truncate">
                        <span className="truncate">{engineShort}</span>
                        <span aria-hidden="true" className="text-white/25">
                          ·
                        </span>
                        <span
                          className={
                            preset.gridMode === 'adaptive' ? 'text-[#87BAFF]' : 'text-slate-400'
                          }
                        >
                          {gridLabel}
                        </span>
                      </div>

                      {/* Color Swatch Strip or Auto Extract Badge */}
                      {hasSwatches ? (
                        <div
                          className="h-2.5 w-full rounded-md overflow-hidden flex border border-white/[0.12] bg-black/40"
                          aria-label={`Palette colors: ${preset.previewSwatches!.join(', ')}`}
                        >
                          {preset.previewSwatches!.map((hex, idx) => (
                            <span
                              key={`${preset.id}-sw-${idx}`}
                              className="flex-1 h-full"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="h-5 px-2 rounded-md bg-white/[0.045] border border-white/[0.09] inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-300">
                          <Palette className="w-3 h-3 text-[#87BAFF] shrink-0" />
                          <span className="truncate">
                            {preset.swatchBadgeLabel || 'Auto Extract'}
                          </span>
                        </div>
                      )}
                    </button>

                    {/* Delete button for user-saved custom presets */}
                    {!preset.builtIn && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustomPreset(preset.id);
                        }}
                        title={`Delete "${preset.name}"`}
                        aria-label={`Delete ${preset.name}`}
                        data-testid={`delete-preset-${preset.id}`}
                        className="absolute top-2.5 right-2.5 h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
