import React from 'react';
import { AlertTriangle, Camera, Download, Sliders } from 'lucide-react';
import type { ColorCoreConfig, CustomColorPalette } from '../core/colorCore';
import {
  computePngOutputDimensions,
  formatByteSize,
  type ActiveExportFormat,
  type PngExportOptions,
  type SvgCoordinatePrecision,
  type SvgExportOptions,
  type SvgVectorStats,
} from '../core/exportCore';
import type { LoadedImageAsset } from '../core/imageCore';
import type {
  AdaptiveGridConfig,
  PixelStructureMode,
  RegularGridConfig,
  RegularGridSizingMode,
} from '../core/pixelStructureCore';
import type { RenderGridOutput } from '../core/renderingCore';
import type {
  BackgroundProcessConfig,
  CanvasInteractionTool,
  MaskRefinementConfig,
  ScribbleStroke,
  SegmentationConfidence,
  SegmentationLayerTarget,
  SegmentationStudioConfig,
  SegmentationWorkflow,
} from '../core/segmentationCore';
import {
  computeVideoExportDimensions,
  formatDurationCompact,
  type LoadedVideoAsset,
  type TemporalConsistencyConfig,
  type VideoCapabilityReport,
  type VideoLockedPalettes,
  type VideoPlaybackConfig,
} from '../core/videoCore';
import type { PixomStudioState } from '../studio/types';
import { ColorStudioSection } from './ColorStudioSection';
import {
  EngineControlsSection,
  StudioSliderRow,
  StudioToggleRow,
  type UpdateEngineConfigFn,
} from './EngineControlsSection';
import { SubjectSeparationSection } from './SubjectSeparationSection';
import { VideoControlsSection } from './VideoControlsSection';

export { EngineControlsSection, type UpdateEngineConfigFn };

export interface InspectorPanelProps {
  state: PixomStudioState;
  asset: LoadedImageAsset | null;
  videoAsset: LoadedVideoAsset | null;
  renderOutput: RenderGridOutput | null;
  videoRenderOutput: RenderGridOutput | null;
  bgRenderOutput: RenderGridOutput | null;
  svgStats: SvgVectorStats | null;
  savedPalettes: readonly CustomColorPalette[];
  hasMask: boolean;
  maskCoverage: number;
  scribbles: readonly ScribbleStroke[];
  isSegmenting: boolean;
  autoConfidence: SegmentationConfidence | null;
  canUndoMask: boolean;
  canRedoMask: boolean;
  videoCapabilities: VideoCapabilityReport | null;
  lockedVideoPalettes: VideoLockedPalettes | null;
  isSamplingVideoPalette: boolean;
  onUpdateEngineConfig: UpdateEngineConfigFn;
  onSetStructureMode: (mode: PixelStructureMode) => void;
  onUpdateRegularStructure: (patch: Partial<RegularGridConfig>) => void;
  onUpdateAdaptiveStructure: (patch: Partial<AdaptiveGridConfig>) => void;
  onUpdateColor: (patch: Partial<ColorCoreConfig>) => void;
  onUpdateMonochrome: (patch: Partial<ColorCoreConfig['monochrome']>) => void;
  onExtractPalette: (count?: number) => void;
  onSaveCustomPalette: (name: string) => void;
  onLoadCustomPalette: (palette: CustomColorPalette) => void;
  onDeleteCustomPalette: (id: string) => void;
  onSetExportFormat: (format: ActiveExportFormat) => void;
  onUpdateExport: (patch: Partial<PngExportOptions>) => void;
  onUpdateSvgExport: (patch: Partial<SvgExportOptions>) => void;
  onResetActiveEngine: () => void;
  onQuickExportPng: () => void;
  onQuickExportSvg: () => void;
  onOpenExportModal: () => void;
  onToggleSegmentation: (enabled: boolean) => void;
  onQuickEnableAndAutoSegment: () => void;
  onSetSegmentationWorkflow: (workflow: SegmentationWorkflow) => void;
  onSetSegmentationTool: (tool: CanvasInteractionTool) => void;
  onSetSegmentationLayer: (layer: SegmentationLayerTarget) => void;
  onUpdateSegmentationConfig: (patch: Partial<SegmentationStudioConfig>) => void;
  onUpdateMaskRefinement: (patch: Partial<MaskRefinementConfig>) => void;
  onUpdateBackgroundConfig: (patch: Partial<BackgroundProcessConfig>) => void;
  onRunAutoSelect: () => void;
  onRunAssistedSelect: () => void;
  onClearScribbles: () => void;
  onInvertMask: () => void;
  onResetMask: () => void;
  onUndoMask: () => void;
  onRedoMask: () => void;
  onSyncBgFromFg: () => void;
  onUpdateVideoTemporal: (patch: Partial<TemporalConsistencyConfig>) => void;
  onUpdateVideoPlayback: (patch: Partial<VideoPlaybackConfig>) => void;
  onResampleVideoPalette: () => void;
  onOpenVideoExport: () => void;
  onSnapshotVideoPng: () => void;
}

export const PixelStructureSection: React.FC<
  Pick<
    InspectorPanelProps,
    | 'state'
    | 'renderOutput'
    | 'onSetStructureMode'
    | 'onUpdateRegularStructure'
    | 'onUpdateAdaptiveStructure'
  >
> = ({
  state,
  renderOutput,
  onSetStructureMode,
  onUpdateRegularStructure,
  onUpdateAdaptiveStructure,
}) => {
  const { activeMode, regular, adaptive } = state.structure;
  const setSizingMode = (sizingMode: RegularGridSizingMode) =>
    onUpdateRegularStructure({ sizingMode });

  const readoutText = !renderOutput
    ? null
    : renderOutput.kind === 'adaptive'
      ? `${renderOutput.cellCount.toLocaleString()} cells`
      : renderOutput.kind === 'vector'
        ? renderOutput.structureKind === 'adaptive'
          ? `${(renderOutput.cellCount ?? 0).toLocaleString()} cells`
          : `${renderOutput.cols ?? 0} × ${renderOutput.rows ?? 0}`
        : `${renderOutput.cols} × ${renderOutput.rows}`;

  return (
    <section aria-label="Pixel Structure Controls" className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[12px] font-semibold text-slate-100">Pixel Structure</h3>
          <p className="text-[11px] text-slate-400">
            {activeMode === 'adaptive' ? 'Quadtree Subdivision' : 'Uniform Regular Grid'}
          </p>
        </div>
        {readoutText && (
          <span
            data-testid="grid-resolution-readout"
            className="text-[11px] font-mono-code text-slate-300 tabular-nums"
          >
            {readoutText}
          </span>
        )}
      </div>

      {/* Top-Level Mode Switcher: Regular Grid vs Adaptive Grid */}
      <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
        {(
          [
            { id: 'regular', label: 'Regular Grid' },
            { id: 'adaptive', label: 'Adaptive Grid' },
          ] as { id: PixelStructureMode; label: string }[]
        ).map((tab) => {
          const active = activeMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`structure-mode-${tab.id}`}
              onClick={() => onSetStructureMode(tab.id)}
              className={`h-7 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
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

      {activeMode === 'regular' ? (
        <div className="space-y-3" data-testid="controls-regular-grid">
          <div className="p-0.5 rounded-xl bg-white/[0.035] border border-white/[0.075] grid grid-cols-2 gap-0.5">
            {(
              [
                { id: 'pixelSize', label: 'Pixel Size' },
                { id: 'targetWidth', label: 'Grid Width' },
              ] as { id: RegularGridSizingMode; label: string }[]
            ).map((tab) => {
              const active = regular.sizingMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`grid-mode-${tab.id}`}
                  onClick={() => setSizingMode(tab.id)}
                  className={`h-6 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active ? 'bg-white/[0.14] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {regular.sizingMode === 'pixelSize' ? (
            <StudioSliderRow
              id="structure-pixel-size"
              label="Pixel Size"
              valueLabel={`${regular.pixelSize} px`}
              min={1}
              max={32}
              value={regular.pixelSize}
              onChange={(pixelSize) => onUpdateRegularStructure({ pixelSize })}
            />
          ) : (
            <StudioSliderRow
              id="structure-target-width"
              label="Horizontal Resolution"
              valueLabel={`${regular.targetWidth} cols`}
              min={16}
              max={320}
              step={2}
              value={regular.targetWidth}
              onChange={(targetWidth) => onUpdateRegularStructure({ targetWidth })}
            />
          )}
        </div>
      ) : (
        <div className="space-y-3.5" data-testid="controls-adaptive-grid">
          <StudioSliderRow
            id="adaptive-min-cell"
            label="Min Cell Size"
            valueLabel={`${adaptive.minCellSize} px`}
            min={2}
            max={16}
            value={adaptive.minCellSize}
            onChange={(minCellSize) =>
              onUpdateAdaptiveStructure({
                minCellSize,
                maxCellSize: Math.max(adaptive.maxCellSize, minCellSize * 2),
              })
            }
          />

          <StudioSliderRow
            id="adaptive-max-cell"
            label="Max Cell Size"
            valueLabel={`${adaptive.maxCellSize} px`}
            min={Math.max(16, adaptive.minCellSize * 2)}
            max={128}
            step={2}
            value={adaptive.maxCellSize}
            onChange={(maxCellSize) => onUpdateAdaptiveStructure({ maxCellSize })}
          />

          <StudioSliderRow
            id="adaptive-detail-threshold"
            label="Variance Threshold"
            valueLabel={`${adaptive.detailThreshold}`}
            min={4}
            max={64}
            value={adaptive.detailThreshold}
            onChange={(detailThreshold) => onUpdateAdaptiveStructure({ detailThreshold })}
          />

          <StudioSliderRow
            id="adaptive-edge-sensitivity"
            label="Edge Sensitivity"
            valueLabel={`${adaptive.edgeSensitivity}%`}
            min={0}
            max={100}
            value={adaptive.edgeSensitivity}
            onChange={(edgeSensitivity) => onUpdateAdaptiveStructure({ edgeSensitivity })}
          />

          <StudioToggleRow
            id="adaptive-cell-borders"
            label="Show Cell Borders"
            hint="Inspect quadtree cell subdivision lines"
            checked={adaptive.showCellBorders}
            onChange={(showCellBorders) => onUpdateAdaptiveStructure({ showCellBorders })}
          />
        </div>
      )}
    </section>
  );
};

export const QuickExportSection: React.FC<
  Pick<
    InspectorPanelProps,
    | 'state'
    | 'asset'
    | 'renderOutput'
    | 'svgStats'
    | 'onSetExportFormat'
    | 'onUpdateExport'
    | 'onUpdateSvgExport'
    | 'onQuickExportPng'
    | 'onQuickExportSvg'
    | 'onOpenExportModal'
  >
> = ({
  state,
  asset,
  renderOutput,
  svgStats,
  onSetExportFormat,
  onUpdateExport,
  onUpdateSvgExport,
  onQuickExportPng,
  onQuickExportSvg,
  onOpenExportModal,
}) => {
  const isSvg = state.exportFormat === 'svg';

  const pngDims =
    asset && renderOutput
      ? computePngOutputDimensions(
          renderOutput,
          asset.workingWidth,
          asset.workingHeight,
          state.exportPng
        )
      : null;

  return (
    <section aria-label="Export Controls" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-slate-100">Export</h3>
        {!isSvg && pngDims && (
          <span className="text-[11px] font-mono-code text-slate-400 tabular-nums">
            {pngDims.width} × {pngDims.height}px
          </span>
        )}
        {isSvg && svgStats && (
          <span
            data-testid="sidebar-svg-stats"
            className="text-[11px] font-mono-code text-slate-300 tabular-nums truncate"
          >
            {svgStats.elementCount.toLocaleString()} els · {formatByteSize(svgStats.estimatedBytes)}
          </span>
        )}
      </div>

      {/* Format Selector: PNG (Raster) vs SVG (Vector) */}
      <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-0.5">
        {(
          [
            { id: 'png', label: 'PNG (Raster)' },
            { id: 'svg', label: 'SVG (Vector)' },
          ] as { id: ActiveExportFormat; label: string }[]
        ).map((fmt) => {
          const active = state.exportFormat === fmt.id;
          return (
            <button
              key={fmt.id}
              type="button"
              data-testid={`export-format-${fmt.id}`}
              onClick={() => onSetExportFormat(fmt.id)}
              className={`h-6.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {fmt.label}
            </button>
          );
        })}
      </div>

      {!isSvg ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] text-slate-400">Scale</span>
          <div className="flex items-center gap-1">
            {[1, 2, 4, 8].map((sc) => {
              const active = state.exportPng.scale === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  onClick={() => onUpdateExport({ scale: sc })}
                  className={`h-6 px-2 rounded-lg text-[11px] font-mono-code transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                      : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                  }`}
                >
                  {sc}×
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2" data-testid="sidebar-svg-controls">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="sidebar-svg-optimize"
              className="text-[11.5px] text-slate-300 cursor-pointer"
            >
              Merge Adjacent Cells
            </label>
            <button
              id="sidebar-svg-optimize"
              type="button"
              role="switch"
              aria-checked={state.exportSvg.optimizeMerge}
              data-testid="svg-optimize-toggle"
              onClick={() =>
                onUpdateSvgExport({ optimizeMerge: !state.exportSvg.optimizeMerge })
              }
              className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                state.exportSvg.optimizeMerge
                  ? 'bg-[#6EA8FE] border-[#87BAFF]'
                  : 'bg-white/[0.08] border-white/[0.14]'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                  state.exportSvg.optimizeMerge ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="sidebar-svg-bg"
              className="text-[11.5px] text-slate-300 cursor-pointer"
            >
              Background Layer
            </label>
            <button
              id="sidebar-svg-bg"
              type="button"
              role="switch"
              aria-checked={state.exportSvg.includeBackground}
              data-testid="svg-background-toggle"
              onClick={() =>
                onUpdateSvgExport({ includeBackground: !state.exportSvg.includeBackground })
              }
              className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                state.exportSvg.includeBackground
                  ? 'bg-[#6EA8FE] border-[#87BAFF]'
                  : 'bg-white/[0.08] border-white/[0.14]'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                  state.exportSvg.includeBackground ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-slate-400">Precision</span>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'compact', label: 'Compact' },
                  { id: 'high', label: 'High' },
                ] as { id: SvgCoordinatePrecision; label: string }[]
              ).map((p) => {
                const active = state.exportSvg.precision === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`svg-precision-${p.id}`}
                    onClick={() => onUpdateSvgExport({ precision: p.id })}
                    className={`h-6 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                        : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {svgStats && svgStats.mergedSavingsPct > 0 && state.exportSvg.optimizeMerge && (
            <div className="text-[10.5px] font-mono-code text-slate-400 flex items-center justify-between tabular-nums">
              <span>RLE Optimization</span>
              <span className="text-[#87BAFF]">−{svgStats.mergedSavingsPct}% elements</span>
            </div>
          )}

          {svgStats?.isHeavyForMobile && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[10.5px] text-amber-200/90 flex items-start gap-1.5 leading-snug">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
              <span>Dense vector ({svgStats.elementCount.toLocaleString()} shapes) may load slowly on mobile editors.</span>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid={isSvg ? 'quick-export-svg-btn' : 'quick-export-png-btn'}
          disabled={!asset}
          onClick={isSvg ? onQuickExportSvg : onQuickExportPng}
          className="flex-1 h-8 px-3 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isSvg ? 'Download SVG' : 'Download PNG'}</span>
        </button>

        <button
          type="button"
          disabled={!asset}
          onClick={onOpenExportModal}
          title="Export Options"
          aria-label="Export Options"
          className="h-8 w-8 shrink-0 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
};

const QuickVideoExportSection: React.FC<
  Pick<
    InspectorPanelProps,
    'state' | 'videoAsset' | 'videoCapabilities' | 'onOpenVideoExport' | 'onSnapshotVideoPng'
  >
> = ({ state, videoAsset, videoCapabilities, onOpenVideoExport, onSnapshotVideoPng }) => {
  const dims = videoAsset
    ? computeVideoExportDimensions(videoAsset.width, videoAsset.height, state.videoExport.resolution)
    : null;

  return (
    <section aria-label="Video Export Controls" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-slate-100">Video Export</h3>
        {videoAsset && dims ? (
          <span className="text-[11px] font-mono-code text-slate-400 tabular-nums">
            {dims.width}×{dims.height} · {formatDurationCompact(videoAsset.durationSec)}
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            {videoCapabilities?.preferredBackend === 'webcodecs' ? 'WebCodecs' : 'Local'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="quick-export-video-btn"
          disabled={!videoAsset}
          onClick={onOpenVideoExport}
          className="flex-1 h-8 px-3 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Video</span>
        </button>

        <button
          type="button"
          data-testid="quick-snapshot-video-btn"
          disabled={!videoAsset}
          onClick={onSnapshotVideoPng}
          title="Snapshot Current Frame (PNG)"
          aria-label="Snapshot Current Frame PNG"
          className="h-8 px-2.5 shrink-0 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center gap-1 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>PNG</span>
        </button>
      </div>
    </section>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = (props) => {
  const isVideo = props.state.mediaMode === 'video';

  // CRITICAL ARCHITECTURAL RULE: Subject separation is strictly IMAGE-ONLY.
  const isEditingBackground =
    !isVideo &&
    props.state.segmentation.enabled &&
    props.hasMask &&
    props.state.segmentation.activeLayer === 'background' &&
    (props.state.segmentation.background.mode === 'original' ||
      props.state.segmentation.background.mode === 'fade') &&
    props.state.segmentation.background.renderThroughEngine;

  const effectiveLayerState: PixomStudioState = isEditingBackground
    ? {
        ...props.state,
        engines: props.state.backgroundOverrides.engines,
        structure: props.state.backgroundOverrides.structure,
        color: props.state.backgroundOverrides.color,
      }
    : props.state;

  const effectiveRenderOutput = isVideo
    ? props.videoRenderOutput
    : isEditingBackground
      ? props.bgRenderOutput ?? props.renderOutput
      : props.renderOutput;

  return (
    <aside
      aria-label="Studio Controls"
      className="glass-panel rounded-2xl w-[316px] xl:w-[330px] shrink-0 hidden lg:flex flex-col min-h-0 overflow-hidden select-none"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] shrink-0 flex items-center justify-between gap-2">
        <h2 className="text-[12.5px] font-semibold tracking-tight text-slate-200">
          Studio Inspector
        </h2>
        {isVideo ? (
          <span className="text-[10.5px] font-medium text-[#87BAFF] bg-[#6EA8FE]/15 border border-[#6EA8FE]/35 rounded-md px-1.5 py-0.5">
            Video Mode
          </span>
        ) : isEditingBackground ? (
          <span
            data-testid="inspector-bg-layer-indicator"
            className="text-[10.5px] font-medium text-amber-200 bg-amber-400/15 border border-amber-400/35 rounded-md px-1.5 py-0.5"
          >
            Background Layer
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">Local</span>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-4">
        {isVideo ? (
          <VideoControlsSection
            videoAsset={props.videoAsset}
            structureMode={props.state.structure.activeMode}
            temporal={props.state.videoTemporal}
            playback={props.state.videoPlayback}
            capabilities={props.videoCapabilities}
            lockedPalettes={props.lockedVideoPalettes}
            isSamplingPalette={props.isSamplingVideoPalette}
            onUpdateTemporal={props.onUpdateVideoTemporal}
            onUpdatePlayback={props.onUpdateVideoPlayback}
            onResamplePalette={props.onResampleVideoPalette}
            onOpenVideoExport={props.onOpenVideoExport}
            onSnapshotPng={props.onSnapshotVideoPng}
          />
        ) : (
          <SubjectSeparationSection
            config={props.state.segmentation}
            hasAsset={Boolean(props.asset)}
            hasMask={props.hasMask}
            maskCoverage={props.maskCoverage}
            scribbles={props.scribbles}
            isSegmenting={props.isSegmenting}
            autoConfidence={props.autoConfidence}
            canUndoMask={props.canUndoMask}
            canRedoMask={props.canRedoMask}
            onToggleEnabled={props.onToggleSegmentation}
            onQuickEnableAndAuto={props.onQuickEnableAndAutoSegment}
            onSetWorkflow={props.onSetSegmentationWorkflow}
            onSetActiveTool={props.onSetSegmentationTool}
            onSetActiveLayer={props.onSetSegmentationLayer}
            onUpdateConfig={props.onUpdateSegmentationConfig}
            onUpdateRefinement={props.onUpdateMaskRefinement}
            onUpdateBackground={props.onUpdateBackgroundConfig}
            onRunAutoSelect={props.onRunAutoSelect}
            onRunAssistedSelect={props.onRunAssistedSelect}
            onClearScribbles={props.onClearScribbles}
            onInvertMask={props.onInvertMask}
            onResetMask={props.onResetMask}
            onUndoMask={props.onUndoMask}
            onRedoMask={props.onRedoMask}
            onSyncBgFromFg={props.onSyncBgFromFg}
          />
        )}

        <div className="h-px bg-white/[0.07]" />

        <EngineControlsSection
          state={effectiveLayerState}
          renderOutput={effectiveRenderOutput}
          onUpdateEngineConfig={props.onUpdateEngineConfig}
          onResetActiveEngine={props.onResetActiveEngine}
        />

        <div className="h-px bg-white/[0.07]" />

        <PixelStructureSection
          state={effectiveLayerState}
          renderOutput={effectiveRenderOutput}
          onSetStructureMode={props.onSetStructureMode}
          onUpdateRegularStructure={props.onUpdateRegularStructure}
          onUpdateAdaptiveStructure={props.onUpdateAdaptiveStructure}
        />

        <div className="h-px bg-white/[0.07]" />

        <ColorStudioSection
          color={effectiveLayerState.color}
          hasAsset={isVideo ? Boolean(props.videoAsset) : Boolean(props.asset)}
          savedPalettes={props.savedPalettes}
          onUpdateColor={props.onUpdateColor}
          onUpdateMonochrome={props.onUpdateMonochrome}
          onExtractPalette={props.onExtractPalette}
          onSaveCustomPalette={props.onSaveCustomPalette}
          onLoadCustomPalette={props.onLoadCustomPalette}
          onDeleteCustomPalette={props.onDeleteCustomPalette}
        />
      </div>

      <div className="px-4 py-3 border-t border-white/[0.07] bg-white/[0.015] shrink-0">
        {isVideo ? (
          <QuickVideoExportSection
            state={props.state}
            videoAsset={props.videoAsset}
            videoCapabilities={props.videoCapabilities}
            onOpenVideoExport={props.onOpenVideoExport}
            onSnapshotVideoPng={props.onSnapshotVideoPng}
          />
        ) : (
          <QuickExportSection
            state={props.state}
            asset={props.asset}
            renderOutput={props.renderOutput}
            svgStats={props.svgStats}
            onSetExportFormat={props.onSetExportFormat}
            onUpdateExport={props.onUpdateExport}
            onUpdateSvgExport={props.onUpdateSvgExport}
            onQuickExportPng={props.onQuickExportPng}
            onQuickExportSvg={props.onQuickExportSvg}
            onOpenExportModal={props.onOpenExportModal}
          />
        )}
      </div>
    </aside>
  );
};
