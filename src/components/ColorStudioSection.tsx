import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Lock,
  Pipette,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  BUILTIN_PALETTES,
  sanitizeHexColor,
  type BuiltinPaletteId,
  type ChannelSeparationMode,
  type ColorCoreConfig,
  type ColorDistanceMetric,
  type ColorMode,
  type CustomColorPalette,
  type PaletteSource,
} from '../core/colorCore';

export interface ColorStudioSectionProps {
  color: ColorCoreConfig;
  hasAsset: boolean;
  savedPalettes: readonly CustomColorPalette[];
  onUpdateColor: (patch: Partial<ColorCoreConfig>) => void;
  onUpdateMonochrome: (patch: Partial<ColorCoreConfig['monochrome']>) => void;
  onExtractPalette: (count?: number) => void;
  onSaveCustomPalette: (name: string) => void;
  onLoadCustomPalette: (palette: CustomColorPalette) => void;
  onDeleteCustomPalette: (id: string) => void;
}

const CHANNEL_OPTIONS: { id: ChannelSeparationMode; short: string; label: string }[] = [
  { id: 'rgb', short: 'RGB', label: 'Full RGB' },
  { id: 'luminance', short: 'Lum', label: 'Luminance' },
  { id: 'red', short: 'R', label: 'Red Channel' },
  { id: 'green', short: 'G', label: 'Green Channel' },
  { id: 'blue', short: 'B', label: 'Blue Channel' },
];

export const ColorStudioSection: React.FC<ColorStudioSectionProps> = ({
  color,
  hasAsset,
  savedPalettes,
  onUpdateColor,
  onUpdateMonochrome,
  onExtractPalette,
  onSaveCustomPalette,
  onLoadCustomPalette,
  onDeleteCustomPalette,
}) => {
  const [selectedSwatchIdx, setSelectedSwatchIdx] = useState(0);
  const [hexDraft, setHexDraft] = useState(color.customColors[0] ?? '#6ea8fe');
  const [paletteNameDraft, setPaletteNameDraft] = useState('');

  const safeIdx = Math.min(selectedSwatchIdx, Math.max(0, color.customColors.length - 1));
  const activeCustomHex = color.customColors[safeIdx] ?? '#6ea8fe';

  useEffect(() => {
    setHexDraft(activeCustomHex);
  }, [activeCustomHex, safeIdx]);

  const swapMonochrome = () => {
    onUpdateMonochrome({
      darkColor: color.monochrome.lightColor,
      lightColor: color.monochrome.darkColor,
    });
  };

  const handleEditCustomSwatch = (idx: number, nextHex: string) => {
    const clean = sanitizeHexColor(nextHex);
    if (!clean) return;
    const next = [...color.customColors];
    next[idx] = clean;
    onUpdateColor({
      paletteSource: 'custom',
      customColors: next,
    });
  };

  const handleAddCustomSwatch = () => {
    if (color.customColors.length >= 32) return;
    const seedHex = '#6ea8fe';
    const next = [...color.customColors, seedHex];
    onUpdateColor({
      paletteSource: 'custom',
      customColors: next,
    });
    setSelectedSwatchIdx(next.length - 1);
  };

  const handleRemoveCustomSwatch = (idx: number) => {
    if (color.customColors.length <= 2) return;
    const next = color.customColors.filter((_, i) => i !== idx);
    onUpdateColor({
      paletteSource: 'custom',
      customColors: next,
    });
    setSelectedSwatchIdx(Math.min(idx, next.length - 1));
  };

  const handlePromoteExtractedToCustom = () => {
    if (color.extractedColors.length < 2) return;
    onUpdateColor({
      paletteSource: 'custom',
      customColors: [...color.extractedColors],
      activeCustomPaletteId: null,
    });
    setSelectedSwatchIdx(0);
  };

  const handleSavePaletteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = paletteNameDraft.trim() || `Custom ${color.customColors.length}c`;
    onSaveCustomPalette(label);
    setPaletteNameDraft('');
  };

  return (
    <section aria-label="Color Core Controls" className="space-y-3.5">
      {/* Header + Palette Lock */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-slate-100">Color Core</h3>
        <button
          type="button"
          data-testid="palette-lock-btn"
          aria-pressed={color.paletteLocked}
          onClick={() => onUpdateColor({ paletteLocked: !color.paletteLocked })}
          title={
            color.paletteLocked
              ? 'Palette locked — preserved when importing new images or switching engines'
              : 'Lock active palette across image imports and engine switches'
          }
          className={`h-6 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border transition-colors cursor-pointer ${
            color.paletteLocked
              ? 'bg-[#6EA8FE]/20 border-[#6EA8FE]/45 text-[#B4D3FF]'
              : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200 hover:bg-white/[0.07]'
          }`}
        >
          {color.paletteLocked ? (
            <Lock className="w-3 h-3" />
          ) : (
            <Unlock className="w-3 h-3" />
          )}
          <span>{color.paletteLocked ? 'Locked' : 'Lock'}</span>
        </button>
      </div>

      {/* Color Mode Segmented Control */}
      <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-3 gap-0.5">
        {(
          [
            { id: 'full', label: 'Full Color' },
            { id: 'monochrome', label: 'Mono' },
            { id: 'palette', label: 'Palette' },
          ] as { id: ColorMode; label: string }[]
        ).map((m) => {
          const active = color.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              data-testid={`color-mode-${m.id}`}
              onClick={() => onUpdateColor({ mode: m.id })}
              className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Pre-Rendering Channel Separation */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-slate-400 font-medium">Channel Separation</span>
          <span className="text-slate-300 font-mono-code text-[11px]">
            {CHANNEL_OPTIONS.find((c) => c.id === color.channel)?.label}
          </span>
        </div>
        <div
          role="group"
          aria-label="Channel Separation"
          className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-5 gap-0.5"
        >
          {CHANNEL_OPTIONS.map((ch) => {
            const active = color.channel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                data-testid={`channel-btn-${ch.id}`}
                aria-label={ch.label}
                aria-pressed={active}
                onClick={() => onUpdateColor({ channel: ch.id })}
                className={`h-6 rounded-lg text-[11px] font-mono-code transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.15] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ch.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Monochrome Ink Controls */}
      {color.mode === 'monochrome' && (
        <div className="space-y-2.5" data-testid="color-monochrome-controls">
          <div className="flex items-center gap-2">
            <label className="flex-1 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08] cursor-pointer">
              <span className="text-[11.5px] text-slate-300">Dark Ink</span>
              <input
                type="color"
                aria-label="Dark Ink Color"
                value={color.monochrome.darkColor}
                onChange={(e) => onUpdateMonochrome({ darkColor: e.target.value })}
                className="studio-color"
              />
            </label>

            <button
              type="button"
              onClick={swapMonochrome}
              title="Swap dark and light ink colors"
              aria-label="Swap dark and light ink colors"
              className="h-9 w-9 shrink-0 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>

            <label className="flex-1 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08] cursor-pointer">
              <span className="text-[11.5px] text-slate-300">Light Ink</span>
              <input
                type="color"
                aria-label="Light Ink Color"
                value={color.monochrome.lightColor}
                onChange={(e) => onUpdateMonochrome({ lightColor: e.target.value })}
                className="studio-color"
              />
            </label>
          </div>
        </div>
      )}

      {/* Palette Studio (Built-in / Extract / Custom + Quantization Metric) */}
      {color.mode === 'palette' && (
        <div className="space-y-3" data-testid="color-palette-studio">
          {/* Palette Source Sub-tabs */}
          <div className="p-0.5 rounded-xl bg-white/[0.035] border border-white/[0.075] grid grid-cols-3 gap-0.5">
            {(
              [
                { id: 'builtin', label: 'Built-in' },
                { id: 'extracted', label: 'Extract' },
                { id: 'custom', label: 'Custom' },
              ] as { id: PaletteSource; label: string }[]
            ).map((src) => {
              const active = color.paletteSource === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  data-testid={`palette-source-${src.id}`}
                  onClick={() => onUpdateColor({ paletteSource: src.id })}
                  className={`h-6 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.14] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {src.label}
                </button>
              );
            })}
          </div>

          {/* Perceptual Quantization Metric */}
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="text-slate-400">Quantization</span>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'cie76', label: 'CIE Lab' },
                  { id: 'weighted-rgb', label: 'RGB' },
                ] as { id: ColorDistanceMetric; label: string }[]
              ).map((metric) => {
                const active = color.distanceMetric === metric.id;
                return (
                  <button
                    key={metric.id}
                    type="button"
                    data-testid={`metric-btn-${metric.id}`}
                    onClick={() => onUpdateColor({ distanceMetric: metric.id })}
                    className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                        : 'bg-white/[0.03] text-slate-400 border border-white/[0.07] hover:text-slate-200'
                    }`}
                  >
                    {metric.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Built-in Palettes */}
          {color.paletteSource === 'builtin' && (
            <div className="space-y-1.5" data-testid="color-palette-list">
              {BUILTIN_PALETTES.map((pal) => {
                const active = color.paletteId === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    data-testid={`palette-btn-${pal.id}`}
                    onClick={() =>
                      onUpdateColor({
                        paletteSource: 'builtin',
                        paletteId: pal.id as BuiltinPaletteId,
                      })
                    }
                    className={`w-full px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      active
                        ? 'bg-[#6EA8FE]/[0.12] border-[#6EA8FE]/45 text-white'
                        : 'bg-white/[0.025] border-white/[0.075] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium">{pal.name}</span>
                      <span className="text-[10.5px] font-mono-code text-slate-400">
                        {pal.colors.length} colors
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-md overflow-hidden flex ring-1 ring-white/10">
                      {pal.colors.map((hex) => (
                        <span
                          key={hex}
                          className="flex-1 h-full"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Palette Extraction (Median Cut) */}
          {color.paletteSource === 'extracted' && (
            <div className="space-y-3" data-testid="palette-extract-panel">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <label htmlFor="extract-color-count" className="text-slate-300 font-medium">
                    Extracted Colors
                  </label>
                  <span
                    data-testid="extract-count-readout"
                    className="font-mono-code text-slate-200 tabular-nums"
                  >
                    {color.extractCount}
                  </span>
                </div>
                <input
                  id="extract-color-count"
                  type="range"
                  min={2}
                  max={32}
                  value={color.extractCount}
                  onChange={(e) => {
                    const nextCount = Number(e.target.value);
                    onUpdateColor({ extractCount: nextCount });
                    if (hasAsset) {
                      onExtractPalette(nextCount);
                    }
                  }}
                  className="studio-slider"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="run-extract-palette-btn"
                  disabled={!hasAsset}
                  onClick={() => onExtractPalette(color.extractCount)}
                  className="flex-1 h-8 px-2.5 rounded-xl bg-[#6EA8FE]/20 hover:bg-[#6EA8FE]/30 disabled:opacity-40 border border-[#6EA8FE]/40 text-[#D7E8FF] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Extract Dominant</span>
                </button>
                <button
                  type="button"
                  data-testid="promote-extracted-btn"
                  onClick={handlePromoteExtractedToCustom}
                  title="Copy extracted colors into Custom Palette Editor"
                  className="h-8 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-slate-300 hover:text-white text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Pipette className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </div>

              {/* Active Extracted Swatch Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Median Cut Palette</span>
                  <span className="font-mono-code tabular-nums">
                    {color.extractedColors.length} swatches
                  </span>
                </div>
                <div
                  data-testid="extracted-swatch-strip"
                  className="h-4 w-full rounded-lg overflow-hidden flex ring-1 ring-white/15"
                >
                  {color.extractedColors.map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      title={hex}
                      className="flex-1 h-full"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Custom Palette Editor & Local Persistence */}
          {color.paletteSource === 'custom' && (
            <div className="space-y-3" data-testid="custom-palette-editor">
              {/* Swatch Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Swatches ({color.customColors.length}/32)</span>
                  <button
                    type="button"
                    data-testid="add-custom-swatch-btn"
                    disabled={color.customColors.length >= 32}
                    onClick={handleAddCustomSwatch}
                    className="text-[#87BAFF] hover:text-white disabled:opacity-35 inline-flex items-center gap-1 font-medium cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Color</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {color.customColors.map((hex, idx) => {
                    const selected = idx === safeIdx;
                    return (
                      <button
                        key={`${hex}-${idx}`}
                        type="button"
                        data-testid={`custom-swatch-${idx}`}
                        aria-label={`Select swatch ${idx + 1} (${hex})`}
                        onClick={() => setSelectedSwatchIdx(idx)}
                        className={`w-6 h-6 rounded-md transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-[#6EA8FE] ring-offset-1 ring-offset-[#12141b] scale-105'
                            : 'ring-1 ring-white/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Active Swatch Inspector Row */}
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="Edit selected swatch color"
                  value={activeCustomHex}
                  onChange={(e) => handleEditCustomSwatch(safeIdx, e.target.value)}
                  className="studio-color shrink-0"
                />
                <input
                  type="text"
                  data-testid="custom-hex-input"
                  aria-label="Swatch hex value"
                  value={hexDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setHexDraft(raw);
                    const valid = sanitizeHexColor(raw);
                    if (valid) handleEditCustomSwatch(safeIdx, valid);
                  }}
                  className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-white/[0.05] border border-white/[0.1] text-[11.5px] font-mono-code text-slate-100 focus:outline-none focus:border-[#6EA8FE]/60"
                />
                <button
                  type="button"
                  data-testid="remove-custom-swatch-btn"
                  disabled={color.customColors.length <= 2}
                  onClick={() => handleRemoveCustomSwatch(safeIdx)}
                  title="Remove selected color (minimum 2 colors)"
                  aria-label="Remove selected color"
                  className="h-7 w-7 shrink-0 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 border border-white/[0.08] text-slate-400 hover:text-rose-200 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Save Named Custom Palette Locally */}
              <form onSubmit={handleSavePaletteSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="custom-palette-name-input"
                  placeholder="Save palette name…"
                  value={paletteNameDraft}
                  onChange={(e) => setPaletteNameDraft(e.target.value)}
                  className="flex-1 min-w-0 h-7 px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#6EA8FE]/60"
                />
                <button
                  type="submit"
                  data-testid="save-custom-palette-btn"
                  className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[11.5px] font-medium text-slate-100 inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </form>

              {/* Saved Local Palettes List */}
              {savedPalettes.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/[0.07]" data-testid="saved-palettes-list">
                  <div className="text-[11px] text-slate-400">Saved Local Palettes</div>
                  {savedPalettes.map((pal) => {
                    const isLoaded = color.activeCustomPaletteId === pal.id;
                    return (
                      <div
                        key={pal.id}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border ${
                          isLoaded
                            ? 'bg-[#6EA8FE]/[0.11] border-[#6EA8FE]/40'
                            : 'bg-white/[0.025] border-white/[0.07]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onLoadCustomPalette(pal)}
                          className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-medium text-slate-200 truncate">
                              {pal.name}
                            </span>
                            <span className="text-[10px] font-mono-code text-slate-400 shrink-0">
                              {pal.colors.length}c
                            </span>
                          </div>
                          <div className="h-2 w-full rounded overflow-hidden flex">
                            {pal.colors.map((hex, i) => (
                              <span
                                key={`${hex}-${i}`}
                                className="flex-1 h-full"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomPalette(pal.id)}
                          aria-label={`Delete palette "${pal.name}"`}
                          className="h-6 w-6 shrink-0 rounded-md text-slate-500 hover:text-rose-300 hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {color.mode === 'full' && (
        <p className="text-[11.5px] text-slate-400 leading-relaxed">
          Samples original source channels directly before rendering.
        </p>
      )}
    </section>
  );
};
