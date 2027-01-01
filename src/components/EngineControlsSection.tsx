import React from 'react';
import { Lock, RotateCcw } from 'lucide-react';
import {
  CGA_IRGB_16,
  CGA_PALETTE_OPTIONS,
  engineRegistry,
  PATTERN_BITMAP_OPTIONS,
  type BayerMatrixSize,
  type BlockCharacterSet,
  type CgaPalettePreset,
  type ChromaSubsamplingMode,
  type ClusterMatrixSize,
  type EgaPaletteMode,
  type EngineConfigMap,
  type EngineId,
  type HalftoneColorMode,
  type LedDiodeShape,
  type PatternBitmapMode,
  type PhosphorMaskLayout,
  type RenderGridOutput,
  type ScanlineTint,
  type StippleSizeVariation,
  type ThermalPaperTone,
} from '../core/renderingCore';
import type { PixomStudioState } from '../studio/types';

export type UpdateEngineConfigFn = <TId extends EngineId>(
  engineId: TId,
  patch: Partial<EngineConfigMap[TId]>
) => void;

export interface EngineControlsSectionProps {
  state: PixomStudioState;
  renderOutput: RenderGridOutput | null;
  onUpdateEngineConfig: UpdateEngineConfigFn;
  onResetActiveEngine: () => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export const StudioSliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  disabled = false,
  onChange,
}) => (
  <div className={`space-y-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <label htmlFor={id} className="text-slate-300 font-medium">
        {label}
      </label>
      <span className="font-mono-code text-[11.5px] text-slate-200 tabular-nums">
        {valueLabel}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider"
    />
  </div>
);

interface ToggleRowProps {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const StudioToggleRow: React.FC<ToggleRowProps> = ({
  id,
  label,
  hint,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3 py-0.5">
    <div className="min-w-0">
      <label htmlFor={id} className="text-[12px] font-medium text-slate-200 block cursor-pointer">
        {label}
      </label>
      {hint && <p className="text-[11px] text-slate-400 leading-snug">{hint}</p>}
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer border ${
        checked ? 'bg-[#6EA8FE] border-[#87BAFF]' : 'bg-white/[0.08] border-white/[0.12]'
      }`}
    >
      <span
        className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  </div>
);

const CGA_SHORT_LABELS: Record<CgaPalettePreset, string> = {
  'p1-high': 'P1 High',
  'p1-low': 'P1 Low',
  'p0-high': 'P0 High',
  'p0-low': 'P0 Low',
  'mode5-high': 'Mode 5 Hi',
  'mode5-low': 'Mode 5 Lo',
};

function signedLabel(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

const PatternMiniGlyph: React.FC<{ mode: PatternBitmapMode }> = ({ mode }) => {
  switch (mode) {
    case 'line-screen':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M2 3.5h12M2 8h12M2 12.5h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'wave-line':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M1.5 5.5c2-2 4.5-2 6.5 0s4.5 2 6.5 0M1.5 11c2-2 4.5-2 6.5 0s4.5 2 6.5 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'concentric':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'plus-cross':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M4.5 2.5v4M2.5 4.5h4M11.5 9.5v4M9.5 11.5h4M11.5 2.5v4M9.5 4.5h4M4.5 9.5v4M2.5 11.5h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
        </svg>
      );
    case 'hollow-ring':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="5" cy="5" r="2.3" stroke="currentColor" strokeWidth="1.35" />
          <circle cx="11" cy="5" r="2.3" stroke="currentColor" strokeWidth="1.35" />
          <circle cx="5" cy="11" r="2.3" stroke="currentColor" strokeWidth="1.35" />
          <circle cx="11" cy="11" r="2.3" stroke="currentColor" strokeWidth="1.35" />
        </svg>
      );
    case 'diamond-star':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M8 1.5Q9.4 6.6 14.5 8Q9.4 9.4 8 14.5Q6.6 9.4 1.5 8Q6.6 6.6 8 1.5Z" fill="currentColor" />
        </svg>
      );
    case 'cluster-dot':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <circle cx="5" cy="5" r="2.4" fill="currentColor" />
          <circle cx="11.2" cy="11.2" r="2.4" fill="currentColor" />
          <circle cx="11.2" cy="4.8" r="1.15" fill="currentColor" opacity="0.7" />
          <circle cx="4.8" cy="11.2" r="1.15" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'basketweave':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
          <path d="M2 3.5h5M2 6h5M9 10h5M9 12.5h5M10.5 2v5M13 2v5M3.5 9v5M6 9v5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
        </svg>
      );
    case 'chevron':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M1.5 6.5L5 3.5l3.5 3L12 3.5l2.5 2.5M1.5 12L5 9l3.5 3L12 9l2.5 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" strokeLinejoin="miter" />
        </svg>
      );
    case 'hex-lattice':
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <polygon points="8,1.8 13.4,4.9 13.4,11.1 8,14.2 2.6,11.1 2.6,4.9" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
  }
};

export const EngineControlsSection: React.FC<EngineControlsSectionProps> = ({
  state,
  renderOutput,
  onUpdateEngineConfig,
  onResetActiveEngine,
}) => {
  const activeId = state.activeEngine;
  const activeMeta = engineRegistry.get(activeId);
  const isPaletteLockedOverride = state.color.paletteLocked && state.color.mode === 'palette';

  return (
    <section aria-label="Engine Controls" className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold text-slate-100 truncate">
            {activeMeta.name} Controls
          </h3>
          <p className="text-[11px] text-slate-400">{activeMeta.familyLabel}</p>
        </div>
        <button
          type="button"
          onClick={onResetActiveEngine}
          title="Reset engine parameters"
          className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.07] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* 1. ONE-BIT BITMAP */}
      {activeId === 'one-bit' && (() => {
        const cfg = state.engines['one-bit'];
        return (
          <div className="space-y-3.5" data-testid="controls-one-bit">
            <StudioToggleRow
              id="onebit-auto-otsu"
              label="Auto Threshold (Otsu)"
              hint="Maximizes inter-class luminance variance"
              checked={cfg.autoOtsu}
              onChange={(autoOtsu) => onUpdateEngineConfig('one-bit', { autoOtsu })}
            />

            <StudioSliderRow
              id="onebit-threshold"
              label="Threshold"
              valueLabel={
                cfg.autoOtsu && renderOutput?.computedThreshold !== undefined
                  ? `${renderOutput.computedThreshold} (Auto)`
                  : `${cfg.threshold}`
              }
              min={0}
              max={255}
              value={
                cfg.autoOtsu && renderOutput?.computedThreshold !== undefined
                  ? renderOutput.computedThreshold
                  : cfg.threshold
              }
              disabled={cfg.autoOtsu}
              onChange={(threshold) => onUpdateEngineConfig('one-bit', { threshold })}
            />

            <StudioSliderRow
              id="onebit-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('one-bit', { brightness })}
            />

            <StudioSliderRow
              id="onebit-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('one-bit', { contrast })}
            />

            <StudioToggleRow
              id="onebit-invert"
              label="Invert Binary Output"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('one-bit', { invert })}
            />

            {state.color.mode === 'full' && (
              <StudioToggleRow
                id="onebit-rgb-channels"
                label="Per-Channel RGB 1-Bit"
                hint="Thresholds R, G, and B independently (8 primary tones)"
                checked={cfg.rgbChannelMode}
                onChange={(rgbChannelMode) => onUpdateEngineConfig('one-bit', { rgbChannelMode })}
              />
            )}
          </div>
        );
      })()}

      {/* 2. 2-BIT BITMAP */}
      {activeId === '2bit' && (() => {
        const cfg = state.engines['2bit'];
        return (
          <div className="space-y-3.5" data-testid="controls-2bit">
            <StudioSliderRow
              id="twobit-gamma"
              label="Tone Gamma"
              valueLabel={cfg.gamma.toFixed(2)}
              min={40}
              max={240}
              step={5}
              value={Math.round(cfg.gamma * 100)}
              onChange={(v) => onUpdateEngineConfig('2bit', { gamma: v / 100 })}
            />

            <StudioSliderRow
              id="twobit-spread"
              label="Threshold Spread"
              valueLabel={`${Math.round(cfg.spread * 100)}%`}
              min={25}
              max={160}
              step={5}
              value={Math.round(cfg.spread * 100)}
              onChange={(v) => onUpdateEngineConfig('2bit', { spread: v / 100 })}
            />

            <StudioSliderRow
              id="twobit-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('2bit', { brightness })}
            />

            <StudioSliderRow
              id="twobit-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('2bit', { contrast })}
            />

            <StudioToggleRow
              id="twobit-invert"
              label="Invert 4-Tone Ramp"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('2bit', { invert })}
            />
          </div>
        );
      })()}

      {/* 2B. PATTERN BITMAP (10 DISTINCT PROCEDURAL & MATRIX BITMAP SCREENS) */}
      {activeId === 'pattern-bitmap' && (() => {
        const cfg = state.engines['pattern-bitmap'];
        const activePatternMeta =
          PATTERN_BITMAP_OPTIONS.find((opt) => opt.id === cfg.pattern) ?? PATTERN_BITMAP_OPTIONS[0];
        return (
          <div className="space-y-3.5" data-testid="controls-pattern-bitmap">
            {/* 10-Pattern Instant Visual Selector Grid */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-300 font-medium">Bitmap Pattern</span>
                <span className="text-[11px] font-mono-code text-slate-400">
                  {activePatternMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PATTERN_BITMAP_OPTIONS.map((opt) => {
                  const active = cfg.pattern === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`pattern-mode-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => onUpdateEngineConfig('pattern-bitmap', { pattern: opt.id })}
                      className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-medium flex items-center gap-2 text-left transition-colors cursor-pointer min-w-0 ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border-[#6EA8FE]/50'
                          : 'bg-white/[0.03] text-slate-300 border-white/[0.08] hover:bg-white/[0.07] hover:text-white'
                      }`}
                    >
                      <span className={active ? 'text-[#87BAFF]' : 'text-slate-400'}>
                        <PatternMiniGlyph mode={opt.id} />
                      </span>
                      <span className="truncate">{opt.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Crisp 1-Bit Edge vs Smooth Anti-Aliased Rendering Mode */}
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Edge Rendering</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="pattern-edge-crisp"
                  aria-pressed={cfg.crispEdges}
                  onClick={() => onUpdateEngineConfig('pattern-bitmap', { crispEdges: true })}
                  className={`h-8 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer ${
                    cfg.crispEdges
                      ? 'bg-[#6EA8FE]/20 text-white border-[#6EA8FE]/50'
                      : 'bg-white/[0.03] text-slate-300 border-white/[0.08] hover:bg-white/[0.07]'
                  }`}
                >
                  Crisp 1-Bit
                </button>
                <button
                  type="button"
                  data-testid="pattern-edge-smooth"
                  aria-pressed={!cfg.crispEdges}
                  onClick={() => onUpdateEngineConfig('pattern-bitmap', { crispEdges: false })}
                  className={`h-8 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer ${
                    !cfg.crispEdges
                      ? 'bg-[#6EA8FE]/20 text-white border-[#6EA8FE]/50'
                      : 'bg-white/[0.03] text-slate-300 border-white/[0.08] hover:bg-white/[0.07]'
                  }`}
                >
                  Smooth AA
                </button>
              </div>
            </div>

            {/* Cluster Matrix Size (Clustered Dot only) */}
            {activePatternMeta.supportsClusterSize && (
              <div className="space-y-1.5">
                <span className="text-[12px] text-slate-300 font-medium block">
                  Cluster Matrix Size
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {([4, 8] as const).map((sz: ClusterMatrixSize) => {
                    const active = cfg.clusterSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        data-testid={`pattern-cluster-${sz}`}
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateEngineConfig('pattern-bitmap', { clusterSize: sz })
                        }
                        className={`h-8 rounded-lg border text-[11.5px] font-mono-code font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#6EA8FE]/20 text-white border-[#6EA8FE]/50'
                            : 'bg-white/[0.03] text-slate-300 border-white/[0.08] hover:bg-white/[0.07]'
                        }`}
                      >
                        {sz}×{sz} {sz === 4 ? '(16 tones)' : '(64 tones)'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <StudioSliderRow
              id="pattern-scale"
              label="Pattern Scale / Spacing"
              valueLabel={`${cfg.scale.toFixed(2)}×`}
              min={50}
              max={250}
              step={5}
              value={Math.round(cfg.scale * 100)}
              onChange={(v) => onUpdateEngineConfig('pattern-bitmap', { scale: v / 100 })}
            />

            {activePatternMeta.supportsAngle && (
              <StudioSliderRow
                id="pattern-angle"
                label="Pattern Angle"
                valueLabel={`${cfg.angle}°`}
                min={0}
                max={180}
                step={5}
                value={cfg.angle}
                onChange={(angle) => onUpdateEngineConfig('pattern-bitmap', { angle })}
              />
            )}

            {activePatternMeta.supportsWave && (
              <>
                <StudioSliderRow
                  id="pattern-wave-freq"
                  label={cfg.pattern === 'chevron' ? 'Zigzag Frequency' : 'Wave Frequency'}
                  valueLabel={`${cfg.waveFrequency.toFixed(2)}×`}
                  min={50}
                  max={400}
                  step={5}
                  value={Math.round(cfg.waveFrequency * 100)}
                  onChange={(v) =>
                    onUpdateEngineConfig('pattern-bitmap', { waveFrequency: v / 100 })
                  }
                />
                <StudioSliderRow
                  id="pattern-wave-amp"
                  label={cfg.pattern === 'chevron' ? 'Zigzag Amplitude' : 'Wave Amplitude'}
                  valueLabel={`${Math.round(cfg.waveAmplitude * 100)}%`}
                  min={5}
                  max={100}
                  step={5}
                  value={Math.round(cfg.waveAmplitude * 100)}
                  onChange={(v) =>
                    onUpdateEngineConfig('pattern-bitmap', { waveAmplitude: v / 100 })
                  }
                />
              </>
            )}

            {activePatternMeta.supportsFocalCenter && (
              <>
                <StudioSliderRow
                  id="pattern-center-x"
                  label="Focal Center X"
                  valueLabel={`${cfg.centerX}%`}
                  min={0}
                  max={100}
                  value={cfg.centerX}
                  onChange={(centerX) => onUpdateEngineConfig('pattern-bitmap', { centerX })}
                />
                <StudioSliderRow
                  id="pattern-center-y"
                  label="Focal Center Y"
                  valueLabel={`${cfg.centerY}%`}
                  min={0}
                  max={100}
                  value={cfg.centerY}
                  onChange={(centerY) => onUpdateEngineConfig('pattern-bitmap', { centerY })}
                />
              </>
            )}

            {activePatternMeta.supportsStrokeRange && (
              <>
                <StudioSliderRow
                  id="pattern-min-stroke"
                  label="Min Stroke Weight"
                  valueLabel={`${Math.round(cfg.minStroke * 100)}%`}
                  min={0}
                  max={45}
                  step={1}
                  value={Math.round(cfg.minStroke * 100)}
                  onChange={(v) => onUpdateEngineConfig('pattern-bitmap', { minStroke: v / 100 })}
                />
                <StudioSliderRow
                  id="pattern-max-stroke"
                  label="Max Stroke Weight"
                  valueLabel={`${Math.round(cfg.maxStroke * 100)}%`}
                  min={35}
                  max={100}
                  step={1}
                  value={Math.round(cfg.maxStroke * 100)}
                  onChange={(v) => onUpdateEngineConfig('pattern-bitmap', { maxStroke: v / 100 })}
                />
              </>
            )}

            <StudioSliderRow
              id="pattern-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('pattern-bitmap', { contrast })}
            />

            <StudioSliderRow
              id="pattern-gamma"
              label="Tone Gamma"
              valueLabel={cfg.gamma.toFixed(2)}
              min={40}
              max={240}
              step={5}
              value={Math.round(cfg.gamma * 100)}
              onChange={(v) => onUpdateEngineConfig('pattern-bitmap', { gamma: v / 100 })}
            />

            <StudioSliderRow
              id="pattern-bias"
              label="Threshold Bias"
              valueLabel={signedLabel(cfg.thresholdBias)}
              min={-50}
              max={50}
              value={cfg.thresholdBias}
              onChange={(thresholdBias) =>
                onUpdateEngineConfig('pattern-bitmap', { thresholdBias })
              }
            />

            <StudioToggleRow
              id="pattern-invert"
              label="Invert Tone"
              hint="Swaps ink and paper polarity instantly"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('pattern-bitmap', { invert })}
            />
          </div>
        );
      })()}

      {/* 3. IBM CGA HARDWARE */}
      {activeId === 'cga' && (() => {
        const cfg = state.engines.cga;
        const activeBg = CGA_IRGB_16[cfg.backgroundIndex] ?? CGA_IRGB_16[0];
        return (
          <div className="space-y-3.5" data-testid="controls-cga">
            {isPaletteLockedOverride && (
              <div className="px-2.5 py-2 rounded-xl bg-[#6EA8FE]/10 border border-[#6EA8FE]/25 text-[11px] text-slate-300 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#87BAFF] shrink-0" />
                <span>Palette Lock is overriding CGA hardware registers.</span>
              </div>
            )}

            <div className={`space-y-1.5 ${isPaletteLockedOverride ? 'opacity-50' : ''}`}>
              <span className="text-[12px] text-slate-300 font-medium block">
                CGA Hardware Palette
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {CGA_PALETTE_OPTIONS.map((opt) => {
                  const active = cfg.palette === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`cga-preset-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('cga', { palette: opt.id })}
                      className={`px-2 py-1.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                        active
                          ? 'bg-[#6EA8FE]/15 border-[#6EA8FE]/45 text-white'
                          : 'bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="text-[11px] font-medium truncate">
                        {CGA_SHORT_LABELS[opt.id]}
                      </span>
                      <span className="flex items-center gap-0.5 shrink-0">
                        {opt.foregroundIndices.map((idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-[3px] border border-black/40"
                            style={{ backgroundColor: CGA_IRGB_16[idx].hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`space-y-1.5 ${isPaletteLockedOverride ? 'opacity-50' : ''}`}>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-300 font-medium">Background Register</span>
                <span className="font-mono-code text-[11px] text-slate-300">
                  {activeBg.name} · {activeBg.hex.toUpperCase()}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {CGA_IRGB_16.map((entry, idx) => {
                  const active = cfg.backgroundIndex === idx;
                  return (
                    <button
                      key={entry.name}
                      type="button"
                      title={`${idx}: ${entry.name} (${entry.hex})`}
                      aria-label={`Background color ${entry.name}`}
                      data-testid={`cga-bg-${idx}`}
                      onClick={() => onUpdateEngineConfig('cga', { backgroundIndex: idx })}
                      className={`h-5 rounded-md cursor-pointer transition-transform ${
                        active
                          ? 'ring-2 ring-[#6EA8FE] ring-offset-1 ring-offset-[#12141a] scale-105'
                          : 'border border-white/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: entry.hex }}
                    />
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="cga-chroma-weight"
              label="Chroma Weight"
              valueLabel={`${cfg.chromaWeight}%`}
              min={0}
              max={100}
              value={cfg.chromaWeight}
              onChange={(chromaWeight) => onUpdateEngineConfig('cga', { chromaWeight })}
            />

            <StudioSliderRow
              id="cga-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('cga', { brightness })}
            />

            <StudioSliderRow
              id="cga-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('cga', { contrast })}
            />

            {renderOutput?.activeHardwarePalette && renderOutput.activeHardwarePalette.length > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <span className="text-[11px] text-slate-400 block">Active 4-Color Table</span>
                <div className="grid grid-cols-4 gap-1">
                  {renderOutput.activeHardwarePalette.map((hex, i) => (
                    <div
                      key={`${hex}-${i}`}
                      title={hex.toUpperCase()}
                      className="h-4 rounded-md border border-white/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 4. IBM EGA HARDWARE */}
      {activeId === 'ega' && (() => {
        const cfg = state.engines.ega;
        return (
          <div className="space-y-3.5" data-testid="controls-ega">
            {isPaletteLockedOverride && (
              <div className="px-2.5 py-2 rounded-xl bg-[#6EA8FE]/10 border border-[#6EA8FE]/25 text-[11px] text-slate-300 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#87BAFF] shrink-0" />
                <span>Palette Lock is overriding EGA hardware registers.</span>
              </div>
            )}

            <div className={`space-y-1.5 ${isPaletteLockedOverride ? 'opacity-50' : ''}`}>
              <span className="text-[12px] text-slate-300 font-medium block">Hardware Mode</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
                {(
                  [
                    { id: 'standard-16', label: 'Standard 16' },
                    { id: 'optimal-16-of-64', label: 'Optimal 16 / 64' },
                  ] as { id: EgaPaletteMode; label: string }[]
                ).map((mode) => {
                  const active = cfg.paletteMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      data-testid={`ega-mode-${mode.id}`}
                      onClick={() => onUpdateEngineConfig('ega', { paletteMode: mode.id })}
                      className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {cfg.paletteMode === 'optimal-16-of-64'
                  ? 'Selects the best 16 registers from the 64-color 2-bit-per-channel EGA space.'
                  : 'Classic fixed 16-color IBM EGA IRGB register table.'}
              </p>
            </div>

            <StudioSliderRow
              id="ega-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('ega', { contrast })}
            />

            <StudioSliderRow
              id="ega-saturation"
              label="Saturation Boost"
              valueLabel={signedLabel(cfg.saturation)}
              min={-100}
              max={100}
              value={cfg.saturation}
              onChange={(saturation) => onUpdateEngineConfig('ega', { saturation })}
            />

            <StudioSliderRow
              id="ega-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('ega', { brightness })}
            />

            {renderOutput?.activeHardwarePalette && renderOutput.activeHardwarePalette.length > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Active Hardware Registers</span>
                  <span className="font-mono-code tabular-nums">
                    {renderOutput.activeHardwarePalette.length} colors
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {renderOutput.activeHardwarePalette.map((hex, i) => (
                    <div
                      key={`${hex}-${i}`}
                      title={hex.toUpperCase()}
                      className="h-4 rounded-[4px] border border-white/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 5. FLOYD-STEINBERG DITHERING */}
      {activeId === 'floyd-steinberg' && (() => {
        const cfg = state.engines['floyd-steinberg'];
        return (
          <div className="space-y-3.5" data-testid="controls-floyd-steinberg">
            <StudioSliderRow
              id="floyd-strength"
              label="Diffusion Strength"
              valueLabel={`${Math.round(cfg.strength * 100)}%`}
              min={0}
              max={100}
              value={Math.round(cfg.strength * 100)}
              onChange={(pct) => onUpdateEngineConfig('floyd-steinberg', { strength: pct / 100 })}
            />

            <StudioToggleRow
              id="floyd-serpentine"
              label="Serpentine Scan"
              hint="Alternates scanline direction to eliminate worm artifacts"
              checked={cfg.serpentine}
              onChange={(serpentine) => onUpdateEngineConfig('floyd-steinberg', { serpentine })}
            />

            {state.color.mode !== 'palette' && (
              <StudioSliderRow
                id="floyd-levels"
                label={state.color.mode === 'monochrome' ? 'Tone Levels' : 'Levels per Channel'}
                valueLabel={`${cfg.levels}`}
                min={2}
                max={8}
                value={cfg.levels}
                onChange={(levels) => onUpdateEngineConfig('floyd-steinberg', { levels })}
              />
            )}

            <StudioSliderRow
              id="floyd-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('floyd-steinberg', { brightness })}
            />

            <StudioSliderRow
              id="floyd-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('floyd-steinberg', { contrast })}
            />
          </div>
        );
      })()}

      {/* 6. ATKINSON DITHERING */}
      {activeId === 'atkinson' && (() => {
        const cfg = state.engines.atkinson;
        return (
          <div className="space-y-3.5" data-testid="controls-atkinson">
            <StudioSliderRow
              id="atkinson-strength"
              label="Diffusion Strength"
              valueLabel={`${Math.round(cfg.strength * 100)}%`}
              min={0}
              max={100}
              value={Math.round(cfg.strength * 100)}
              onChange={(pct) => onUpdateEngineConfig('atkinson', { strength: pct / 100 })}
            />

            <StudioToggleRow
              id="atkinson-serpentine"
              label="Serpentine Scan"
              hint="Balances 6/8 error propagation across alternating rows"
              checked={cfg.serpentine}
              onChange={(serpentine) => onUpdateEngineConfig('atkinson', { serpentine })}
            />

            {state.color.mode !== 'palette' && (
              <StudioSliderRow
                id="atkinson-levels"
                label={state.color.mode === 'monochrome' ? 'Tone Levels' : 'Levels per Channel'}
                valueLabel={`${cfg.levels}`}
                min={2}
                max={8}
                value={cfg.levels}
                onChange={(levels) => onUpdateEngineConfig('atkinson', { levels })}
              />
            )}

            <StudioSliderRow
              id="atkinson-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('atkinson', { contrast })}
            />

            <StudioSliderRow
              id="atkinson-bias"
              label="Tonal Bias"
              valueLabel={signedLabel(cfg.bias)}
              min={-100}
              max={100}
              value={cfg.bias}
              onChange={(bias) => onUpdateEngineConfig('atkinson', { bias })}
            />
          </div>
        );
      })()}

      {/* 7. BAYER ORDERED DITHERING */}
      {activeId === 'bayer' && (() => {
        const cfg = state.engines.bayer;
        const sizes: BayerMatrixSize[] = [2, 4, 8, 16];
        return (
          <div className="space-y-3.5" data-testid="controls-bayer">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Matrix Size</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
                {sizes.map((size) => {
                  const active = cfg.matrixSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      data-testid={`bayer-size-${size}`}
                      onClick={() => onUpdateEngineConfig('bayer', { matrixSize: size })}
                      className={`h-7 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {size}×{size}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="bayer-spread"
              label="Dither Spread"
              valueLabel={`${Math.round(cfg.spread * 100)}%`}
              min={0}
              max={150}
              step={5}
              value={Math.round(cfg.spread * 100)}
              onChange={(pct) => onUpdateEngineConfig('bayer', { spread: pct / 100 })}
            />

            {state.color.mode !== 'palette' && (
              <StudioSliderRow
                id="bayer-levels"
                label={state.color.mode === 'monochrome' ? 'Tone Levels' : 'Levels per Channel'}
                valueLabel={`${cfg.levels}`}
                min={2}
                max={8}
                value={cfg.levels}
                onChange={(levels) => onUpdateEngineConfig('bayer', { levels })}
              />
            )}

            <StudioSliderRow
              id="bayer-brightness"
              label="Brightness"
              valueLabel={signedLabel(cfg.brightness)}
              min={-100}
              max={100}
              value={cfg.brightness}
              onChange={(brightness) => onUpdateEngineConfig('bayer', { brightness })}
            />

            <StudioSliderRow
              id="bayer-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('bayer', { contrast })}
            />
          </div>
        );
      })()}

      {/* 8. BLUE NOISE DITHERING */}
      {activeId === 'blue-noise' && (() => {
        const cfg = state.engines['blue-noise'];
        const scales = [1, 2, 3, 4] as const;
        return (
          <div className="space-y-3.5" data-testid="controls-blue-noise">
            <StudioSliderRow
              id="bluenoise-strength"
              label="Noise Strength"
              valueLabel={`${Math.round(cfg.strength * 100)}%`}
              min={0}
              max={150}
              step={5}
              value={Math.round(cfg.strength * 100)}
              onChange={(pct) => onUpdateEngineConfig('blue-noise', { strength: pct / 100 })}
            />

            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Mask Tile Scale</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
                {scales.map((sc) => {
                  const active = cfg.scale === sc;
                  return (
                    <button
                      key={sc}
                      type="button"
                      data-testid={`bluenoise-scale-${sc}`}
                      onClick={() => onUpdateEngineConfig('blue-noise', { scale: sc })}
                      className={`h-7 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {sc}×
                    </button>
                  );
                })}
              </div>
            </div>

            {state.color.mode !== 'palette' && (
              <StudioSliderRow
                id="bluenoise-levels"
                label={state.color.mode === 'monochrome' ? 'Tone Levels' : 'Levels per Channel'}
                valueLabel={`${cfg.levels}`}
                min={2}
                max={8}
                value={cfg.levels}
                onChange={(levels) => onUpdateEngineConfig('blue-noise', { levels })}
              />
            )}

            <StudioSliderRow
              id="bluenoise-bias"
              label="Tonal Bias"
              valueLabel={signedLabel(cfg.bias)}
              min={-100}
              max={100}
              value={cfg.bias}
              onChange={(bias) => onUpdateEngineConfig('blue-noise', { bias })}
            />

            <StudioSliderRow
              id="bluenoise-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('blue-noise', { contrast })}
            />
          </div>
        );
      })()}

      {/* 9. CIRCULAR HALFTONE */}
      {activeId === 'halftone-circle' && (() => {
        const cfg = state.engines['halftone-circle'];
        return (
          <div className="space-y-3.5" data-testid="controls-halftone-circle">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Dot Color Mode</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
                {(
                  [
                    { id: 'ink-on-paper', label: 'Ink on Paper' },
                    { id: 'color-core', label: 'Color Core' },
                  ] as { id: HalftoneColorMode; label: string }[]
                ).map((mode) => {
                  const active = cfg.colorMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      data-testid={`halftone-circle-colormode-${mode.id}`}
                      onClick={() => onUpdateEngineConfig('halftone-circle', { colorMode: mode.id })}
                      className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="htc-angle"
              label="Screen Angle"
              valueLabel={`${cfg.angle}°`}
              min={0}
              max={90}
              value={cfg.angle}
              onChange={(angle) => onUpdateEngineConfig('halftone-circle', { angle })}
            />

            <StudioSliderRow
              id="htc-scale"
              label="Dot Scale / Gain"
              valueLabel={`${Math.round(cfg.dotScale * 100)}%`}
              min={40}
              max={180}
              step={5}
              value={Math.round(cfg.dotScale * 100)}
              onChange={(pct) => onUpdateEngineConfig('halftone-circle', { dotScale: pct / 100 })}
            />

            <StudioSliderRow
              id="htc-min-radius"
              label="Min Radius Clamp"
              valueLabel={`${Math.round(cfg.minRadiusRatio * 100)}%`}
              min={0}
              max={45}
              value={Math.round(cfg.minRadiusRatio * 100)}
              onChange={(pct) => {
                const nextMin = pct / 100;
                onUpdateEngineConfig('halftone-circle', {
                  minRadiusRatio: nextMin,
                  maxRadiusRatio: Math.max(cfg.maxRadiusRatio, nextMin + 0.05),
                });
              }}
            />

            <StudioSliderRow
              id="htc-max-radius"
              label="Max Radius Clamp"
              valueLabel={`${Math.round(cfg.maxRadiusRatio * 100)}%`}
              min={25}
              max={105}
              value={Math.round(cfg.maxRadiusRatio * 100)}
              onChange={(pct) => onUpdateEngineConfig('halftone-circle', { maxRadiusRatio: pct / 100 })}
            />

            <StudioToggleRow
              id="htc-invert"
              label="Invert Tone Polarity"
              hint="Swaps dark-on-light paper with light-on-dark screen"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('halftone-circle', { invert })}
            />
          </div>
        );
      })()}

      {/* 10. SQUARE HALFTONE */}
      {activeId === 'halftone-square' && (() => {
        const cfg = state.engines['halftone-square'];
        return (
          <div className="space-y-3.5" data-testid="controls-halftone-square">
            <StudioSliderRow
              id="hts-angle"
              label="Rotation Angle"
              valueLabel={`${cfg.rotationAngle}°`}
              min={0}
              max={90}
              value={cfg.rotationAngle}
              onChange={(rotationAngle) => onUpdateEngineConfig('halftone-square', { rotationAngle })}
            />

            <StudioSliderRow
              id="hts-scale"
              label="Fill Scale"
              valueLabel={`${Math.round(cfg.fillScale * 100)}%`}
              min={40}
              max={160}
              step={5}
              value={Math.round(cfg.fillScale * 100)}
              onChange={(pct) => onUpdateEngineConfig('halftone-square', { fillScale: pct / 100 })}
            />

            <StudioSliderRow
              id="hts-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('halftone-square', { contrast })}
            />

            <StudioToggleRow
              id="hts-invert"
              label="Invert Tone Polarity"
              hint="Flips background polarity and size mapping"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('halftone-square', { invert })}
            />
          </div>
        );
      })()}

      {/* 11. CROSSHATCH */}
      {activeId === 'crosshatch' && (() => {
        const cfg = state.engines.crosshatch;
        const levelChoices = [2, 3, 4, 5] as const;
        return (
          <div className="space-y-3.5" data-testid="controls-crosshatch">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Hatch Layers</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
                {levelChoices.map((lvl) => {
                  const active = cfg.levels === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      data-testid={`crosshatch-levels-${lvl}`}
                      onClick={() => onUpdateEngineConfig('crosshatch', { levels: lvl })}
                      className={`h-7 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {lvl}L
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="ch-angle"
              label="Base Angle"
              valueLabel={`${cfg.baseAngle}°`}
              min={0}
              max={180}
              value={cfg.baseAngle}
              onChange={(baseAngle) => onUpdateEngineConfig('crosshatch', { baseAngle })}
            />

            <StudioSliderRow
              id="ch-weight"
              label="Line Weight"
              valueLabel={`${cfg.lineWeight.toFixed(1)} px`}
              min={5}
              max={40}
              step={1}
              value={Math.round(cfg.lineWeight * 10)}
              onChange={(v) => onUpdateEngineConfig('crosshatch', { lineWeight: v / 10 })}
            />

            <StudioSliderRow
              id="ch-spacing"
              label="Line Spacing"
              valueLabel={`${Math.round(cfg.spacing * 100)}%`}
              min={20}
              max={100}
              step={5}
              value={Math.round(cfg.spacing * 100)}
              onChange={(pct) => onUpdateEngineConfig('crosshatch', { spacing: pct / 100 })}
            />

            <StudioSliderRow
              id="ch-jitter"
              label="Organic Jitter"
              valueLabel={`${cfg.jitter}%`}
              min={0}
              max={100}
              step={2}
              value={cfg.jitter}
              onChange={(jitter) => onUpdateEngineConfig('crosshatch', { jitter })}
            />

            <StudioToggleRow
              id="ch-invert"
              label="Invert Polarity"
              hint="Switch between ink-on-paper and dark scratchboard"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('crosshatch', { invert })}
            />
          </div>
        );
      })()}

      {/* 12. STIPPLE */}
      {activeId === 'stipple' && (() => {
        const cfg = state.engines.stipple;
        return (
          <div className="space-y-3.5" data-testid="controls-stipple">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Size Variation</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
                {(
                  [
                    { id: 'tone-weighted', label: 'Tone-Weighted' },
                    { id: 'fixed', label: 'Fixed Size' },
                  ] as { id: StippleSizeVariation; label: string }[]
                ).map((mode) => {
                  const active = cfg.sizeVariation === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      data-testid={`stipple-size-${mode.id}`}
                      onClick={() => onUpdateEngineConfig('stipple', { sizeVariation: mode.id })}
                      className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="stp-density"
              label="Dot Density"
              valueLabel={`${cfg.density}`}
              min={1}
              max={12}
              value={cfg.density}
              onChange={(density) => onUpdateEngineConfig('stipple', { density })}
            />

            <StudioSliderRow
              id="stp-radius"
              label="Dot Radius"
              valueLabel={`${cfg.dotRadius.toFixed(1)} px`}
              min={6}
              max={50}
              step={1}
              value={Math.round(cfg.dotRadius * 10)}
              onChange={(v) => onUpdateEngineConfig('stipple', { dotRadius: v / 10 })}
            />

            <StudioSliderRow
              id="stp-gamma"
              label="Tone Gamma"
              valueLabel={cfg.gamma.toFixed(2)}
              min={40}
              max={240}
              step={5}
              value={Math.round(cfg.gamma * 100)}
              onChange={(v) => onUpdateEngineConfig('stipple', { gamma: v / 100 })}
            />

            <StudioSliderRow
              id="stp-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('stipple', { contrast })}
            />

            <StudioToggleRow
              id="stp-invert"
              label="Invert Polarity"
              hint="Dark ink stipples on paper vs light dots on dark ground"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('stipple', { invert })}
            />
          </div>
        );
      })()}

      {/* 13. LED MATRIX */}
      {activeId === 'led-matrix' && (() => {
        const cfg = state.engines['led-matrix'];
        return (
          <div className="space-y-3.5" data-testid="controls-led-matrix">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Diode Shape</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
                {(
                  [
                    { id: 'circle', label: 'Circle' },
                    { id: 'rounded-square', label: 'Rounded Sq' },
                  ] as { id: LedDiodeShape; label: string }[]
                ).map((opt) => {
                  const active = cfg.shape === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`led-shape-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('led-matrix', { shape: opt.id })}
                      className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="led-gap"
              label="LED Pitch / Gap"
              valueLabel={`${Math.round(cfg.gap * 100)}%`}
              min={8}
              max={55}
              value={Math.round(cfg.gap * 100)}
              onChange={(pct) => onUpdateEngineConfig('led-matrix', { gap: pct / 100 })}
            />

            <StudioSliderRow
              id="led-glow"
              label="Glow Intensity"
              valueLabel={`${cfg.glow}%`}
              min={0}
              max={100}
              value={cfg.glow}
              onChange={(glow) => onUpdateEngineConfig('led-matrix', { glow })}
            />

            <StudioSliderRow
              id="led-panel-bg"
              label="Panel Housing Tone"
              valueLabel={`${cfg.panelBrightness}%`}
              min={0}
              max={25}
              value={cfg.panelBrightness}
              onChange={(panelBrightness) => onUpdateEngineConfig('led-matrix', { panelBrightness })}
            />

            <StudioSliderRow
              id="led-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('led-matrix', { contrast })}
            />
          </div>
        );
      })()}

      {/* 14. SCANLINE BITMAP */}
      {activeId === 'scanline' && (() => {
        const cfg = state.engines.scanline;
        return (
          <div className="space-y-3.5" data-testid="controls-scanline">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">CRT Phosphor Tint</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'color-core', label: 'Color Core', swatch: '#6EA8FE' },
                    { id: 'green-p31', label: 'Green P31', swatch: '#40FF76' },
                    { id: 'amber-p3', label: 'Amber P3', swatch: '#FFB224' },
                    { id: 'ice-blue', label: 'Ice Blue', swatch: '#6CD4FF' },
                  ] as { id: ScanlineTint; label: string; swatch: string }[]
                ).map((opt) => {
                  const active = cfg.tint === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`scanline-tint-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('scanline', { tint: opt.id })}
                      className={`h-7 px-2 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#6EA8FE]/18 border-[#6EA8FE]/45 text-white'
                          : 'bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="scan-density"
              label="Scanline Density"
              valueLabel={`${Math.round(cfg.density * 100)}%`}
              min={30}
              max={95}
              value={Math.round(cfg.density * 100)}
              onChange={(pct) => onUpdateEngineConfig('scanline', { density: pct / 100 })}
            />

            <StudioSliderRow
              id="scan-beam-mod"
              label="Beam Thickness Mod"
              valueLabel={`${cfg.beamModulation}%`}
              min={0}
              max={100}
              value={cfg.beamModulation}
              onChange={(beamModulation) => onUpdateEngineConfig('scanline', { beamModulation })}
            />

            <StudioSliderRow
              id="scan-glow"
              label="Horizontal Bloom"
              valueLabel={`${cfg.glow}%`}
              min={0}
              max={100}
              value={cfg.glow}
              onChange={(glow) => onUpdateEngineConfig('scanline', { glow })}
            />

            <StudioSliderRow
              id="scan-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('scanline', { contrast })}
            />
          </div>
        );
      })()}

      {/* 15. PHOSPHOR GRID */}
      {activeId === 'phosphor-grid' && (() => {
        const cfg = state.engines['phosphor-grid'];
        return (
          <div className="space-y-3.5" data-testid="controls-phosphor-grid">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">CRT Mask Layout</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-3 gap-0.5">
                {(
                  [
                    { id: 'aperture-grille', label: 'Aperture' },
                    { id: 'shadow-mask', label: 'Shadow' },
                    { id: 'slot-mask', label: 'Slot' },
                  ] as { id: PhosphorMaskLayout; label: string }[]
                ).map((opt) => {
                  const active = cfg.layout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`phosphor-layout-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('phosphor-grid', { layout: opt.id })}
                      className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="phos-gap"
              label="Subpixel Gap"
              valueLabel={`${Math.round(cfg.subpixelGap * 100)}%`}
              min={5}
              max={40}
              value={Math.round(cfg.subpixelGap * 100)}
              onChange={(pct) => onUpdateEngineConfig('phosphor-grid', { subpixelGap: pct / 100 })}
            />

            <StudioSliderRow
              id="phos-boost"
              label="Phosphor Boost"
              valueLabel={`${Math.round(cfg.brightnessBoost * 100)}%`}
              min={100}
              max={220}
              step={5}
              value={Math.round(cfg.brightnessBoost * 100)}
              onChange={(pct) => onUpdateEngineConfig('phosphor-grid', { brightnessBoost: pct / 100 })}
            />

            <StudioSliderRow
              id="phos-mask-contrast"
              label="Black Mask Contrast"
              valueLabel={`${cfg.blackMaskContrast}%`}
              min={0}
              max={100}
              value={cfg.blackMaskContrast}
              onChange={(blackMaskContrast) =>
                onUpdateEngineConfig('phosphor-grid', { blackMaskContrast })
              }
            />
          </div>
        );
      })()}

      {/* 16. BLOCK CHARACTER */}
      {activeId === 'block-character' && (() => {
        const cfg = state.engines['block-character'];
        return (
          <div className="space-y-3.5" data-testid="controls-block-character">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Block Set</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-3 gap-0.5">
                {(
                  [
                    { id: 'quadrant-2x2', label: 'Quad 2×2' },
                    { id: 'half-blocks', label: 'Half' },
                    { id: 'shade-blocks', label: 'Shade' },
                  ] as { id: BlockCharacterSet; label: string }[]
                ).map((opt) => {
                  const active = cfg.blockSet === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`block-set-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('block-character', { blockSet: opt.id })}
                      className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="blk-threshold"
              label="Threshold"
              valueLabel={`${cfg.threshold}`}
              min={20}
              max={235}
              value={cfg.threshold}
              onChange={(threshold) => onUpdateEngineConfig('block-character', { threshold })}
            />

            <StudioSliderRow
              id="blk-contrast"
              label="Sub-Cell Contrast"
              valueLabel={signedLabel(cfg.subCellContrast)}
              min={-100}
              max={100}
              value={cfg.subCellContrast}
              onChange={(subCellContrast) =>
                onUpdateEngineConfig('block-character', { subCellContrast })
              }
            />

            <StudioToggleRow
              id="blk-invert"
              label="Invert Polarity"
              hint="Swaps foreground and background terminal blocks"
              checked={cfg.invert}
              onChange={(invert) => onUpdateEngineConfig('block-character', { invert })}
            />
          </div>
        );
      })()}

      {/* 17. THERMAL PRINT */}
      {activeId === 'thermal-print' && (() => {
        const cfg = state.engines['thermal-print'];
        return (
          <div className="space-y-3.5" data-testid="controls-thermal-print">
            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Paper Stock</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-3 gap-0.5">
                {(
                  [
                    { id: 'bright-white', label: 'White' },
                    { id: 'warm-receipt', label: 'Receipt' },
                    { id: 'aged-thermal', label: 'Aged' },
                  ] as { id: ThermalPaperTone; label: string }[]
                ).map((opt) => {
                  const active = cfg.paperTone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`thermal-paper-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('thermal-print', { paperTone: opt.id })}
                      className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="th-threshold"
              label="Heat Threshold"
              valueLabel={`${cfg.heatThreshold}`}
              min={20}
              max={235}
              value={cfg.heatThreshold}
              onChange={(heatThreshold) => onUpdateEngineConfig('thermal-print', { heatThreshold })}
            />

            <StudioSliderRow
              id="th-burn"
              label="Burn & Thermal Bleed"
              valueLabel={`${cfg.burnIntensity}%`}
              min={0}
              max={100}
              value={cfg.burnIntensity}
              onChange={(burnIntensity) => onUpdateEngineConfig('thermal-print', { burnIntensity })}
            />

            <StudioSliderRow
              id="th-darkness"
              label="Ink Darkness"
              valueLabel={`${cfg.inkDarkness}%`}
              min={30}
              max={100}
              value={cfg.inkDarkness}
              onChange={(inkDarkness) => onUpdateEngineConfig('thermal-print', { inkDarkness })}
            />

            <StudioSliderRow
              id="th-grain"
              label="Paper Fiber Grain"
              valueLabel={`${cfg.grain}%`}
              min={0}
              max={100}
              value={cfg.grain}
              onChange={(grain) => onUpdateEngineConfig('thermal-print', { grain })}
            />
          </div>
        );
      })()}

      {/* 18. LOW RESOLUTION */}
      {activeId === 'low-res' && (() => {
        const cfg = state.engines['low-res'];
        const bitChoices = [1, 2, 3, 4, 5] as const;
        return (
          <div className="space-y-3.5" data-testid="controls-low-res">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-300 font-medium">Channel Bit Depth</span>
                <span className="font-mono-code text-[11px] text-slate-400 tabular-nums">
                  {cfg.bitDepth}-bit ({1 << cfg.bitDepth} lvl)
                </span>
              </div>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-5 gap-0.5">
                {bitChoices.map((b) => {
                  const active = cfg.bitDepth === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      data-testid={`lowres-bit-${b}`}
                      onClick={() => onUpdateEngineConfig('low-res', { bitDepth: b })}
                      className={`h-7 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {b}b
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[12px] text-slate-300 font-medium block">Chroma Subsampling</span>
              <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
                {(
                  [
                    { id: 'none', label: '4:4:4' },
                    { id: '4:2:2', label: '4:2:2' },
                    { id: '4:2:0', label: '4:2:0' },
                    { id: '4:1:1', label: '4:1:1' },
                  ] as { id: ChromaSubsamplingMode; label: string }[]
                ).map((opt) => {
                  const active = cfg.chromaSubsampling === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`lowres-chroma-${opt.id}`}
                      onClick={() => onUpdateEngineConfig('low-res', { chromaSubsampling: opt.id })}
                      className={`h-7 rounded-lg text-[11px] font-mono-code transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <StudioSliderRow
              id="lr-seam"
              label="Pixel Grid Seams"
              valueLabel={`${cfg.gridSeam}%`}
              min={0}
              max={60}
              value={cfg.gridSeam}
              onChange={(gridSeam) => onUpdateEngineConfig('low-res', { gridSeam })}
            />

            <StudioSliderRow
              id="lr-contrast"
              label="Contrast"
              valueLabel={signedLabel(cfg.contrast)}
              min={-100}
              max={100}
              value={cfg.contrast}
              onChange={(contrast) => onUpdateEngineConfig('low-res', { contrast })}
            />
          </div>
        );
      })()}
    </section>
  );
};
