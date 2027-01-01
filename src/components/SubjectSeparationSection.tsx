import React from 'react';
import {
  AlertCircle,
  Brush,
  Copy,
  Eraser,
  FlipHorizontal2,
  Hand,
  Loader2,
  PenTool,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  BackgroundMode,
  BackgroundProcessConfig,
  CanvasInteractionTool,
  MaskRefinementConfig,
  ScribbleStroke,
  SegmentationConfidence,
  SegmentationLayerTarget,
  SegmentationStudioConfig,
  SegmentationWorkflow,
} from '../core/segmentationCore';
import { StudioSliderRow, StudioToggleRow } from './EngineControlsSection';

export interface SubjectSeparationSectionProps {
  config: SegmentationStudioConfig;
  hasAsset: boolean;
  hasMask: boolean;
  maskCoverage: number;
  scribbles: readonly ScribbleStroke[];
  isSegmenting: boolean;
  autoConfidence: SegmentationConfidence | null;
  canUndoMask: boolean;
  canRedoMask: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onQuickEnableAndAuto: () => void;
  onSetWorkflow: (workflow: SegmentationWorkflow) => void;
  onSetActiveTool: (tool: CanvasInteractionTool) => void;
  onSetActiveLayer: (layer: SegmentationLayerTarget) => void;
  onUpdateConfig: (patch: Partial<SegmentationStudioConfig>) => void;
  onUpdateRefinement: (patch: Partial<MaskRefinementConfig>) => void;
  onUpdateBackground: (patch: Partial<BackgroundProcessConfig>) => void;
  onRunAutoSelect: () => void;
  onRunAssistedSelect: () => void;
  onClearScribbles: () => void;
  onInvertMask: () => void;
  onResetMask: () => void;
  onUndoMask: () => void;
  onRedoMask: () => void;
  onSyncBgFromFg: () => void;
}

const WORKFLOW_TABS: { id: SegmentationWorkflow; label: string }[] = [
  { id: 'automatic', label: 'Automatic' },
  { id: 'assisted', label: 'Assisted' },
  { id: 'manual', label: 'Manual' },
];

const BG_MODES: { id: BackgroundMode; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'transparent', label: 'Alpha' },
  { id: 'solid', label: 'Solid' },
  { id: 'fade', label: 'Fade' },
];

export const SubjectSeparationSection: React.FC<SubjectSeparationSectionProps> = ({
  config,
  hasAsset,
  hasMask,
  maskCoverage,
  scribbles,
  isSegmenting,
  autoConfidence,
  canUndoMask,
  canRedoMask,
  onToggleEnabled,
  onQuickEnableAndAuto,
  onSetWorkflow,
  onSetActiveTool,
  onSetActiveLayer,
  onUpdateConfig,
  onUpdateRefinement,
  onUpdateBackground,
  onRunAutoSelect,
  onRunAssistedSelect,
  onClearScribbles,
  onInvertMask,
  onResetMask,
  onUndoMask,
  onRedoMask,
  onSyncBgFromFg,
}) => {
  const fgStrokes = scribbles.filter((s) => s.kind === 'fg').length;
  const bgStrokes = scribbles.filter((s) => s.kind === 'bg').length;
  const canProcessBg =
    hasMask &&
    (config.background.mode === 'original' || config.background.mode === 'fade') &&
    config.background.renderThroughEngine;

  return (
    <section
      aria-label="Subject Separation Controls"
      data-testid="subject-separation-section"
      className="space-y-3"
    >
      {/* Header + Master Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold text-slate-100 flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-[#87BAFF] shrink-0" />
            <span>Subject Separation</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            {config.enabled
              ? hasMask
                ? `Mask active · ${Math.round(maskCoverage * 100)}% subject`
                : 'Select or paint subject'
              : 'Optional local image cutout'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          aria-label="Enable Subject Separation"
          data-testid="segmentation-enable-toggle"
          disabled={!hasAsset}
          onClick={() => onToggleEnabled(!config.enabled)}
          className={`relative inline-flex h-[20px] w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            config.enabled
              ? 'bg-[#6EA8FE] border-[#87BAFF]'
              : 'bg-white/[0.08] border-white/[0.14]'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
              config.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {!config.enabled ? (
        <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] p-3 space-y-2.5">
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Separate foreground subjects using classical local vision without altering the original image.
          </p>
          <button
            type="button"
            data-testid="segmentation-quick-enable-btn"
            disabled={!hasAsset || isSegmenting}
            onClick={onQuickEnableAndAuto}
            className="w-full h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 disabled:pointer-events-none text-[11.5px] font-medium text-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#87BAFF]" />
            <span>Auto Select Subject</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Workflow Mode Tabs: Automatic | Assisted | Manual */}
          <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-3 gap-0.5">
            {WORKFLOW_TABS.map((tab) => {
              const active = config.workflow === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`seg-workflow-${tab.id}`}
                  onClick={() => onSetWorkflow(tab.id)}
                  className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* A. AUTOMATIC SELECTION WORKFLOW */}
          {config.workflow === 'automatic' && (
            <div className="space-y-3" data-testid="seg-panel-automatic">
              <StudioSliderRow
                id="seg-auto-sensitivity"
                label="Sensitivity"
                valueLabel={`${config.autoSensitivity}%`}
                min={0}
                max={100}
                value={config.autoSensitivity}
                onChange={(autoSensitivity) => onUpdateConfig({ autoSensitivity })}
              />

              <button
                type="button"
                data-testid="seg-run-auto-btn"
                disabled={!hasAsset || isSegmenting}
                onClick={onRunAutoSelect}
                className="w-full h-8 px-3 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isSegmenting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Computing Mask…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{hasMask ? 'Re-run Auto Select' : 'Auto Select Subject'}</span>
                  </>
                )}
              </button>

              {autoConfidence && hasMask && autoConfidence !== 'high' && (
                <div
                  data-testid="seg-confidence-notice"
                  className="px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[10.5px] text-amber-200/90 flex items-start gap-1.5 leading-snug"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    {autoConfidence === 'low'
                      ? 'Complex background detected. Switch to Assisted FG/BG strokes or Manual brush for cleaner edges.'
                      : 'Moderate edge contrast. Refine edges with Assisted strokes or Manual brush if needed.'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* B. ASSISTED SELECTION (FG / BG SCRIBBLES) */}
          {config.workflow === 'assisted' && (
            <div className="space-y-3" data-testid="seg-panel-assisted">
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid="seg-tool-scribble-fg"
                  onClick={() => onSetActiveTool('scribble-fg')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    config.activeTool === 'scribble-fg'
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span>Subject</span>
                </button>
                <button
                  type="button"
                  data-testid="seg-tool-scribble-bg"
                  onClick={() => onSetActiveTool('scribble-bg')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    config.activeTool === 'scribble-bg'
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
                  <span>Exclude</span>
                </button>
                <button
                  type="button"
                  data-testid="seg-tool-pan-assisted"
                  onClick={() => onSetActiveTool('pan')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                    config.activeTool === 'pan'
                      ? 'bg-white/[0.14] border-white/25 text-white'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>Pan</span>
                </button>
              </div>

              <StudioSliderRow
                id="seg-scribble-size"
                label="Stroke Width"
                valueLabel={`${config.brushSize} px`}
                min={4}
                max={64}
                value={config.brushSize}
                onChange={(brushSize) => onUpdateConfig({ brushSize })}
              />

              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-code tabular-nums">
                <span>Draw on canvas</span>
                <span>
                  {fgStrokes} FG · {bgStrokes} BG
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="seg-run-assisted-btn"
                  disabled={!hasAsset || isSegmenting || (fgStrokes === 0 && bgStrokes === 0)}
                  onClick={onRunAssistedSelect}
                  className="flex-1 h-8 px-3 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSegmenting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Solving…</span>
                    </>
                  ) : (
                    <>
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Run / Refine</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="seg-clear-scribbles-btn"
                  disabled={scribbles.length === 0 || isSegmenting}
                  onClick={onClearScribbles}
                  title="Clear Strokes"
                  aria-label="Clear Strokes"
                  className="h-8 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.09] disabled:opacity-35 disabled:pointer-events-none text-slate-200 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* C. MANUAL MASK BRUSH WORKFLOW */}
          {config.workflow === 'manual' && (
            <div className="space-y-3" data-testid="seg-panel-manual">
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid="seg-tool-brush-add"
                  onClick={() => onSetActiveTool('brush-add')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                    config.activeTool === 'brush-add'
                      ? 'bg-[#6EA8FE]/20 border-[#6EA8FE]/50 text-white'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" />
                  <span>Paint</span>
                </button>
                <button
                  type="button"
                  data-testid="seg-tool-brush-erase"
                  onClick={() => onSetActiveTool('brush-erase')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                    config.activeTool === 'brush-erase'
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Erase</span>
                </button>
                <button
                  type="button"
                  data-testid="seg-tool-pan-manual"
                  onClick={() => onSetActiveTool('pan')}
                  className={`h-8 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                    config.activeTool === 'pan'
                      ? 'bg-white/[0.14] border-white/25 text-white'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>Pan</span>
                </button>
              </div>

              <StudioSliderRow
                id="seg-brush-size"
                label="Brush Size"
                valueLabel={`${config.brushSize} px`}
                min={4}
                max={96}
                value={config.brushSize}
                onChange={(brushSize) => onUpdateConfig({ brushSize })}
              />

              <StudioSliderRow
                id="seg-brush-hardness"
                label="Brush Hardness"
                valueLabel={`${config.brushHardness}%`}
                min={0}
                max={100}
                value={config.brushHardness}
                onChange={(brushHardness) => onUpdateConfig({ brushHardness })}
              />

              <p className="text-[10.5px] text-slate-400 leading-snug">
                Drag with 1 finger to paint or erase; pinch with 2 fingers anytime to zoom and pan.
              </p>
            </div>
          )}

          {/* MASK REFINEMENT, HISTORY & BACKGROUND CONTROLS (shown once a mask exists) */}
          {hasMask && (
            <div className="space-y-3.5 pt-2.5 border-t border-white/[0.07]">
              {/* Mask Action Bar: Undo, Redo, Invert, Reset */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Mask Edges
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="mask-undo-btn"
                    disabled={!canUndoMask}
                    onClick={onUndoMask}
                    title="Undo Mask Change"
                    aria-label="Undo Mask Change"
                    className="h-6.5 w-6.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="mask-redo-btn"
                    disabled={!canRedoMask}
                    onClick={onRedoMask}
                    title="Redo Mask Change"
                    aria-label="Redo Mask Change"
                    className="h-6.5 w-6.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="mask-invert-btn"
                    onClick={onInvertMask}
                    title="Invert Mask"
                    aria-label="Invert Mask"
                    className="h-6.5 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] flex items-center gap-1 text-[10.5px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    <span>Invert</span>
                  </button>
                  <button
                    type="button"
                    data-testid="mask-reset-btn"
                    onClick={onResetMask}
                    title="Reset Mask"
                    aria-label="Reset Mask"
                    className="h-6.5 w-6.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-400/40 flex items-center justify-center text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <StudioSliderRow
                id="seg-expand-contract"
                label="Expand / Contract"
                valueLabel={
                  config.refinement.expandContract > 0
                    ? `+${config.refinement.expandContract} px`
                    : `${config.refinement.expandContract} px`
                }
                min={-12}
                max={12}
                value={config.refinement.expandContract}
                onChange={(expandContract) => onUpdateRefinement({ expandContract })}
              />

              <StudioSliderRow
                id="seg-feather"
                label="Edge Feather"
                valueLabel={`${config.refinement.feather} px`}
                min={0}
                max={16}
                value={config.refinement.feather}
                onChange={(feather) => onUpdateRefinement({ feather })}
              />

              <StudioToggleRow
                id="seg-show-overlay"
                label="Show Mask Overlay"
                hint="Inspect subject boundary with red rubylith tint"
                checked={config.refinement.showOverlay}
                onChange={(showOverlay) => onUpdateRefinement({ showOverlay })}
              />

              {/* Background Handling Modes */}
              <div className="space-y-2.5 pt-2.5 border-t border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Background Mode
                  </span>
                  <span className="text-[10.5px] font-mono-code text-slate-400 capitalize">
                    {config.background.mode}
                  </span>
                </div>

                <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
                  {BG_MODES.map((m) => {
                    const active = config.background.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`seg-bg-mode-${m.id}`}
                        onClick={() => onUpdateBackground({ mode: m.id })}
                        className={`h-7 rounded-lg text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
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

                {config.background.mode === 'solid' && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label
                      htmlFor="seg-solid-color-input"
                      className="text-[11.5px] text-slate-300"
                    >
                      Backdrop Color
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="seg-solid-color-input"
                        data-testid="seg-bg-solid-color"
                        type="color"
                        value={config.background.solidColor}
                        onChange={(e) => onUpdateBackground({ solidColor: e.target.value })}
                        className="w-7 h-7 rounded-lg bg-transparent border border-white/[0.15] cursor-pointer p-0.5"
                      />
                      <span className="text-[11px] font-mono-code text-slate-300 uppercase tabular-nums">
                        {config.background.solidColor}
                      </span>
                    </div>
                  </div>
                )}

                {config.background.mode === 'fade' && (
                  <StudioSliderRow
                    id="seg-bg-fade-opacity"
                    label="Background Opacity"
                    valueLabel={`${config.background.fadeOpacity}%`}
                    min={0}
                    max={100}
                    value={config.background.fadeOpacity}
                    onChange={(fadeOpacity) => onUpdateBackground({ fadeOpacity })}
                  />
                )}

                {(config.background.mode === 'original' || config.background.mode === 'fade') && (
                  <StudioToggleRow
                    id="seg-bg-render-engine"
                    label="Process Background"
                    hint="Render background through active engine with separate settings"
                    checked={config.background.renderThroughEngine}
                    onChange={(renderThroughEngine) =>
                      onUpdateBackground({ renderThroughEngine })
                    }
                  />
                )}

                {/* Independent Foreground / Background Layer Target */}
                {canProcessBg && (
                  <div className="space-y-2 pt-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-300">
                        Active Layer Settings
                      </span>
                      {config.activeLayer === 'background' && (
                        <button
                          type="button"
                          data-testid="seg-sync-bg-btn"
                          onClick={onSyncBgFromFg}
                          className="text-[10.5px] text-[#87BAFF] hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy FG</span>
                        </button>
                      )}
                    </div>

                    <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
                      {(
                        [
                          { id: 'foreground', label: 'Foreground' },
                          { id: 'background', label: 'Background' },
                        ] as { id: SegmentationLayerTarget; label: string }[]
                      ).map((layer) => {
                        const active = config.activeLayer === layer.id;
                        return (
                          <button
                            key={layer.id}
                            type="button"
                            data-testid={`seg-layer-${layer.id}`}
                            onClick={() => onSetActiveLayer(layer.id)}
                            className={`h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? layer.id === 'background'
                                  ? 'bg-amber-400/20 text-amber-100 border border-amber-400/45'
                                  : 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {layer.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
