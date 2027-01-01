/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BottomStatusBar } from './components/BottomStatusBar';
import { EngineSidebar } from './components/EngineSidebar';
import { ExportPngModal } from './components/ExportPngModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MobileStudioDock } from './components/MobileStudioDock';
import { PreviewWorkspace } from './components/PreviewWorkspace';
import { StudioPresetsDrawer } from './components/StudioPresetsDrawer';
import { VideoExportModal } from './components/VideoExportModal';
import { VideoPreviewWorkspace } from './components/VideoPreviewWorkspace';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import {
  deleteSavedCustomPalette,
  extractPaletteMedianCut,
  loadSavedCustomPalettes,
  upsertCustomPalette,
  type ColorCoreConfig,
  type CustomColorPalette,
} from './core/colorCore';
import {
  exportRenderedGridToPng,
  exportRenderedGridToSvg,
  formatByteSize,
  generateVectorSvg,
  sanitizeExportFilename,
  triggerBlobDownload,
  type ActiveExportFormat,
  type PngExportOptions,
  type SegmentationExportContext,
  type SvgExportOptions,
} from './core/exportCore';
import {
  createStudioSampleAsset,
  decodeImageFromFile,
  getRecommendedMaxWorkingDim,
  validateImageFile,
  writeBufferToCanvas,
  type LoadedImageAsset,
  type SampleImageId,
} from './core/imageCore';
import type {
  AdaptiveGridConfig,
  PixelStructureConfig,
  PixelStructureMode,
  RegularGridConfig,
} from './core/pixelStructureCore';
import {
  engineRegistry,
  executeRenderingPipeline,
  paintRenderedGridToCanvas,
  type EngineConfigMap,
  type EngineId,
  type PipelineExecutionResult,
  type RenderGridOutput,
} from './core/renderingCore';
import {
  applyMaskRefinement,
  compositeSegmentedCanvases,
  computeMaskCoverage,
  createEmptyMask,
  disposeSegmentationWorker,
  invertMask,
  paintBrushStrokeIntoMask,
  paintMaskRubylithOverlay,
  runAssistedSegmentationAsync,
  runAutomaticSegmentationAsync,
  type BackgroundProcessConfig,
  type CanvasInteractionTool,
  type MaskRefinementConfig,
  type MaskStrokePoint,
  type ScribbleStroke,
  type SegmentationConfidence,
  type SegmentationLayerTarget,
  type SegmentationStudioConfig,
  type SegmentationWorkflow,
  type SubjectMask,
} from './core/segmentationCore';
import {
  computeVideoPreviewDimensions,
  detectVideoCapabilities,
  exportProcessedVideo,
  extractLockedPalettesFromVideo,
  generateStudioSampleVideoFile,
  isSegmentationAllowedForMediaMode,
  loadVideoFileAsset,
  revokeVideoAssetUrl,
  validateVideoFile,
  VideoFrameWorkerClient,
  type LoadedVideoAsset,
  type StudioMediaMode,
  type TemporalConsistencyConfig,
  type VideoCapabilityReport,
  type VideoExportOptions,
  type VideoExportProgress,
  type VideoExportResult,
  type VideoLockedPalettes,
  type VideoPlaybackConfig,
} from './core/videoCore';
import { createDefaultPixomState } from './studio/defaults';
import {
  createHistoryStack,
  pushHistorySnapshot,
  redoHistorySnapshot,
  undoHistorySnapshot,
  type HistoryStack,
} from './studio/history';
import {
  applyPresetToStudioState,
  BUILTIN_STUDIO_PRESETS,
  createPresetFromStudioState,
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
  type StudioPreset,
} from './studio/presets';
import type { PixomStudioState, StageBackdrop, ViewMode } from './studio/types';

const BACKDROP_CYCLE: StageBackdrop[] = ['void', 'graphite', 'paper', 'checker'];

function clampZoom(z: number): number {
  return Math.min(12, Math.max(0.25, z));
}

function isLikelyVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|m4v|webm|mov|ogv)$/i.test(file.name);
}

function isEditingBackgroundState(state: PixomStudioState, hasMask: boolean): boolean {
  if (!isSegmentationAllowedForMediaMode(state.mediaMode)) return false;
  return (
    state.segmentation.enabled &&
    hasMask &&
    state.segmentation.activeLayer === 'background' &&
    (state.segmentation.background.mode === 'original' ||
      state.segmentation.background.mode === 'fade') &&
    state.segmentation.background.renderThroughEngine
  );
}

function runTypedRenderingPipeline(
  buffer: LoadedImageAsset['originalBuffer'],
  structureConfig: PixelStructureConfig,
  colorConfig: ColorCoreConfig,
  engineId: EngineId,
  engines: EngineConfigMap
): PipelineExecutionResult {
  switch (engineId) {
    case 'one-bit':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, 'one-bit', engines['one-bit']);
    case '2bit':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, '2bit', engines['2bit']);
    case 'pattern-bitmap':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'pattern-bitmap',
        engines['pattern-bitmap']
      );
    case 'cga':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, 'cga', engines.cga);
    case 'ega':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, 'ega', engines.ega);
    case 'floyd-steinberg':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'floyd-steinberg',
        engines['floyd-steinberg']
      );
    case 'atkinson':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, 'atkinson', engines.atkinson);
    case 'bayer':
      return executeRenderingPipeline(buffer, structureConfig, colorConfig, 'bayer', engines.bayer);
    case 'blue-noise':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'blue-noise',
        engines['blue-noise']
      );
    case 'halftone-circle':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'halftone-circle',
        engines['halftone-circle']
      );
    case 'halftone-square':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'halftone-square',
        engines['halftone-square']
      );
    case 'crosshatch':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'crosshatch',
        engines.crosshatch
      );
    case 'stipple':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'stipple',
        engines.stipple
      );
    case 'led-matrix':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'led-matrix',
        engines['led-matrix']
      );
    case 'scanline':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'scanline',
        engines.scanline
      );
    case 'phosphor-grid':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'phosphor-grid',
        engines['phosphor-grid']
      );
    case 'block-character':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'block-character',
        engines['block-character']
      );
    case 'thermal-print':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'thermal-print',
        engines['thermal-print']
      );
    case 'low-res':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'low-res',
        engines['low-res']
      );
  }
}

export default function App() {
  const [state, setState] = useState<PixomStudioState>(() => createDefaultPixomState());
  const [history, setHistory] = useState<HistoryStack<PixomStudioState>>(() =>
    createHistoryStack(createDefaultPixomState())
  );
  const [asset, setAsset] = useState<LoadedImageAsset | null>(null);
  const [savedPalettes, setSavedPalettes] = useState<CustomColorPalette[]>(() =>
    loadSavedCustomPalettes()
  );
  const [presetsDrawerOpen, setPresetsDrawerOpen] = useState(false);
  const [customPresets, setCustomPresets] = useState<StudioPreset[]>(() => loadCustomPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [renderOutput, setRenderOutput] = useState<RenderGridOutput | null>(null);
  const [statusText, setStatusText] = useState('Ready — import an image to begin');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Stage 3B — Image-Only Classical Segmentation State (strictly optional & user-triggered)
  const [baseMask, setBaseMask] = useState<SubjectMask | null>(null);
  const [maskHistory, setMaskHistory] = useState<HistoryStack<SubjectMask | null>>(() =>
    createHistoryStack<SubjectMask | null>(null, 24)
  );
  const [scribbles, setScribbles] = useState<ScribbleStroke[]>([]);
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [autoConfidence, setAutoConfidence] = useState<SegmentationConfidence | null>(null);
  const segJobIdRef = useRef(0);

  // Preview pan / zoom / fullscreen state
  const [zoom, setZoom] = useState(1);
  const [isFitZoom, setIsFitZoom] = useState(true);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Export Modal state (Image PNG / SVG)
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');

  // Stage 4 — Video Mode state (strictly decoupled from segmentationCore)
  const [videoAsset, setVideoAsset] = useState<LoadedVideoAsset | null>(null);
  const [videoRenderOutput, setVideoRenderOutput] = useState<RenderGridOutput | null>(null);
  const [videoCapabilities, setVideoCapabilities] = useState<VideoCapabilityReport | null>(null);
  const [lockedVideoPalettes, setLockedVideoPalettes] = useState<VideoLockedPalettes | null>(null);
  const [isSamplingVideoPalette, setIsSamplingVideoPalette] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [videoCurrentTimeSec, setVideoCurrentTimeSec] = useState(0);
  const [isGeneratingSampleVideo, setIsGeneratingSampleVideo] = useState(false);
  const [videoExportModalOpen, setVideoExportModalOpen] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [videoExportProgress, setVideoExportProgress] = useState<VideoExportProgress | null>(null);
  const [videoExportResult, setVideoExportResult] = useState<VideoExportResult | null>(null);
  const [videoExportError, setVideoExportError] = useState<string | null>(null);

  // DOM & Canvas refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const outputCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskOverlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgCompositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCompositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyTimerRef = useRef<number | null>(null);

  // Stage 4 — Video DOM, Worker & Playback refs
  const videoElementRef = useRef<HTMLVideoElement>(null);
  const videoOutputCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoOriginalCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoWorkerClientRef = useRef<VideoFrameWorkerClient | null>(null);
  const videoFrameInFlightRef = useRef(false);
  const videoPendingRerenderRef = useRef(false);
  const videoPaletteJobRef = useRef(0);
  const videoExportAbortRef = useRef<AbortController | null>(null);
  const videoAssetRef = useRef<LoadedVideoAsset | null>(null);
  const videoExportResultRef = useRef<VideoExportResult | null>(null);

  useEffect(() => {
    videoAssetRef.current = videoAsset;
  }, [videoAsset]);

  useEffect(() => {
    videoExportResultRef.current = videoExportResult;
  }, [videoExportResult]);

  // Detect browser video encoding capabilities once on mount
  useEffect(() => {
    let active = true;
    detectVideoCapabilities()
      .then((report) => {
        if (active) setVideoCapabilities(report);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Clean up Workers, offscreen canvases, and Object URLs on unmount
  useEffect(() => {
    return () => {
      videoExportAbortRef.current?.abort();
      videoWorkerClientRef.current?.dispose();
      videoWorkerClientRef.current = null;
      disposeSegmentationWorker();
      for (const ref of [
        scratchCanvasRef,
        fgCompositeCanvasRef,
        bgCompositeCanvasRef,
        videoCaptureCanvasRef,
        videoScratchCanvasRef,
      ]) {
        if (ref.current) {
          ref.current.width = 0;
          ref.current.height = 0;
          ref.current = null;
        }
      }
      if (videoAssetRef.current) {
        revokeVideoAssetUrl(videoAssetRef.current);
      }
      if (videoExportResultRef.current) {
        URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
      }
    };
  }, []);

  // Commit state change with debounced history snapshot (keeps slider drags responsive)
  const updateState = useCallback(
    (updater: (prev: PixomStudioState) => PixomStudioState, immediateHistory = false) => {
      setActivePresetId(null);
      setState((prev) => {
        const next = updater(prev);
        if (historyTimerRef.current !== null) {
          window.clearTimeout(historyTimerRef.current);
        }
        if (immediateHistory) {
          setHistory((h) => pushHistorySnapshot(h, next));
        } else {
          historyTimerRef.current = window.setTimeout(() => {
            setHistory((h) => pushHistorySnapshot(h, next));
          }, 260);
        }
        return next;
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
      }
    };
  }, []);

  const commitMaskSnapshot = useCallback((nextMask: SubjectMask | null) => {
    setBaseMask(nextMask);
    setMaskHistory((h) => pushHistorySnapshot(h, nextMask));
  }, []);

  // Apply loaded image asset cleanly, honoring Palette Lock and NEVER auto-running segmentation
  const commitLoadedAsset = useCallback((loaded: LoadedImageAsset, statusMsg: string) => {
    segJobIdRef.current++;
    setIsSegmenting(false);
    setBaseMask(null);
    setMaskHistory(createHistoryStack<SubjectMask | null>(null, 24));
    setScribbles([]);
    setAutoConfidence(null);

    setAsset(loaded);
    setZoom(1);
    setIsFitZoom(true);
    setPan({ x: 0, y: 0 });
    const baseName = sanitizeExportFilename(loaded.name.replace(/\.[^.]+$/, ''));

    setState((prev) => {
      let nextColor = prev.color;
      if (!prev.color.paletteLocked && prev.color.paletteSource === 'extracted') {
        const extracted = extractPaletteMedianCut(loaded.originalBuffer, prev.color.extractCount);
        nextColor = { ...prev.color, extractedColors: extracted };
      }

      return {
        ...prev,
        color: nextColor,
        segmentation: {
          ...prev.segmentation,
          enabled: false,
          activeLayer: 'foreground',
          activeTool: 'pan',
          refinement: {
            ...prev.segmentation.refinement,
            expandContract: 0,
            feather: 0,
            showOverlay: false,
          },
        },
        exportPng: {
          ...prev.exportPng,
          filename: `pixiom-export-${baseName}`,
        },
      };
    });

    setStatusText(statusMsg);
  }, []);

  // Load file via Image Core (never triggers segmentation)
  const handleImportFile = useCallback(
    async (file: File) => {
      setErrorBanner(null);
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setErrorBanner(validation.error || 'Unsupported image file.');
        return;
      }

      try {
        setStatusText(`Decoding ${file.name}…`);
        const loaded = await decodeImageFromFile(file, getRecommendedMaxWorkingDim());
        commitLoadedAsset(
          loaded,
          validation.warning
            ? validation.warning
            : `Loaded ${loaded.name} (${loaded.naturalWidth}×${loaded.naturalHeight})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to decode image.';
        setErrorBanner(msg);
        setStatusText('Image import failed');
      }
    },
    [commitLoadedAsset]
  );

  const handleLoadSample = useCallback(
    (sampleId: SampleImageId) => {
      setErrorBanner(null);
      const loaded = createStudioSampleAsset(sampleId);
      commitLoadedAsset(
        loaded,
        `Loaded studio sample · ${loaded.naturalWidth}×${loaded.naturalHeight}`
      );
    },
    [commitLoadedAsset]
  );

  // Paint untouched original image buffer whenever a new asset loads
  useEffect(() => {
    if (!asset || !originalCanvasRef.current) return;
    writeBufferToCanvas(asset.originalBuffer, originalCanvasRef.current);
  }, [asset]);

  // Deferred values keep sliders 60fps smooth under dense quadtree or dual-layer compositing
  const deferredStructure = useDeferredValue(state.structure);
  const deferredColor = useDeferredValue(state.color);
  const deferredEngineId = useDeferredValue(state.activeEngine);
  const deferredEngines = useDeferredValue(state.engines);
  const deferredBgOverrides = useDeferredValue(state.backgroundOverrides);
  const deferredRefinement = useDeferredValue(state.segmentation.refinement);

  // Non-destructive refined mask (morphological expand/contract + edge-aware feathering)
  const refinedMask = useMemo(() => {
    if (!asset || !baseMask) return null;
    if (
      baseMask.width !== asset.originalBuffer.width ||
      baseMask.height !== asset.originalBuffer.height
    ) {
      return null;
    }
    return applyMaskRefinement(baseMask, asset.originalBuffer, deferredRefinement);
  }, [asset, baseMask, deferredRefinement]);

  const hasMask = Boolean(refinedMask);
  const maskCoverage = useMemo(
    () => (refinedMask ? computeMaskCoverage(refinedMask).ratio : 0),
    [refinedMask]
  );

  const activeStructureConfig =
    deferredStructure.activeMode === 'adaptive'
      ? deferredStructure.adaptive
      : deferredStructure.regular;

  // Foreground (or full-image) rendering pipeline
  const pipelineResult = useMemo(() => {
    if (!asset) return null;
    return runTypedRenderingPipeline(
      asset.originalBuffer,
      activeStructureConfig,
      deferredColor,
      deferredEngineId,
      deferredEngines
    );
  }, [asset, activeStructureConfig, deferredColor, deferredEngineId, deferredEngines]);

  // Optional Background rendering pipeline (only when segmentation is active + renderThroughEngine ON)
  const shouldRenderBgThroughEngine =
    state.segmentation.enabled &&
    hasMask &&
    (state.segmentation.background.mode === 'original' ||
      state.segmentation.background.mode === 'fade') &&
    state.segmentation.background.renderThroughEngine;

  const bgStructureConfig =
    deferredBgOverrides.structure.activeMode === 'adaptive'
      ? deferredBgOverrides.structure.adaptive
      : deferredBgOverrides.structure.regular;

  const bgPipelineResult = useMemo(() => {
    if (!asset || !shouldRenderBgThroughEngine) return null;
    return runTypedRenderingPipeline(
      asset.originalBuffer,
      bgStructureConfig,
      deferredBgOverrides.color,
      deferredEngineId,
      deferredBgOverrides.engines
    );
  }, [
    asset,
    shouldRenderBgThroughEngine,
    bgStructureConfig,
    deferredBgOverrides.color,
    deferredEngineId,
    deferredBgOverrides.engines,
  ]);

  // Paint final output canvas (either full-image direct or FG/BG masked composite)
  useEffect(() => {
    if (!asset || !pipelineResult || !outputCanvasRef.current) {
      setRenderOutput(null);
      return;
    }

    if (!scratchCanvasRef.current) {
      scratchCanvasRef.current = document.createElement('canvas');
    }

    if (state.segmentation.enabled && refinedMask) {
      if (!fgCompositeCanvasRef.current) {
        fgCompositeCanvasRef.current = document.createElement('canvas');
      }
      paintRenderedGridToCanvas(
        pipelineResult.output,
        fgCompositeCanvasRef.current,
        asset.workingWidth,
        asset.workingHeight,
        scratchCanvasRef.current
      );

      let bgCanvas: HTMLCanvasElement | null = null;
      if (shouldRenderBgThroughEngine && bgPipelineResult) {
        if (!bgCompositeCanvasRef.current) {
          bgCompositeCanvasRef.current = document.createElement('canvas');
        }
        paintRenderedGridToCanvas(
          bgPipelineResult.output,
          bgCompositeCanvasRef.current,
          asset.workingWidth,
          asset.workingHeight,
          scratchCanvasRef.current
        );
        bgCanvas = bgCompositeCanvasRef.current;
      }

      compositeSegmentedCanvases(
        fgCompositeCanvasRef.current,
        bgCanvas,
        asset.originalBuffer,
        refinedMask,
        state.segmentation.background,
        outputCanvasRef.current,
        asset.workingWidth,
        asset.workingHeight
      );
    } else {
      paintRenderedGridToCanvas(
        pipelineResult.output,
        outputCanvasRef.current,
        asset.workingWidth,
        asset.workingHeight,
        scratchCanvasRef.current
      );
    }

    setRenderOutput(pipelineResult.output);
  }, [
    asset,
    pipelineResult,
    bgPipelineResult,
    shouldRenderBgThroughEngine,
    state.segmentation.enabled,
    state.segmentation.background,
    refinedMask,
  ]);

  // Paint rubylith red mask overlay when inspection overlay is toggled ON
  useEffect(() => {
    if (
      !state.segmentation.enabled ||
      !refinedMask ||
      !state.segmentation.refinement.showOverlay ||
      !maskOverlayCanvasRef.current
    ) {
      return;
    }
    paintMaskRubylithOverlay(refinedMask, maskOverlayCanvasRef.current);
  }, [state.segmentation.enabled, state.segmentation.refinement.showOverlay, refinedMask]);

  // Studio Undo / Redo handlers
  const canUndo = history.index > 0;
  const canRedo = history.index < history.entries.length - 1;

  const handleUndo = useCallback(() => {
    const res = undoHistorySnapshot(history);
    if (res.state) {
      setActivePresetId(null);
      setHistory(res.history);
      setState(res.state);
      setStatusText('Undid last adjustment');
    }
  }, [history]);

  const handleRedo = useCallback(() => {
    const res = redoHistorySnapshot(history);
    if (res.state) {
      setActivePresetId(null);
      setHistory(res.history);
      setState(res.state);
      setStatusText('Redid adjustment');
    }
  }, [history]);

  // Dedicated Mask Undo / Redo handlers
  const canUndoMask = maskHistory.index > 0;
  const canRedoMask = maskHistory.index < maskHistory.entries.length - 1;

  const handleUndoMask = useCallback(() => {
    const res = undoHistorySnapshot(maskHistory);
    if (res.state !== undefined) {
      setMaskHistory(res.history);
      setBaseMask(res.state);
      setStatusText('Undid mask edit');
    }
  }, [maskHistory]);

  const handleRedoMask = useCallback(() => {
    const res = redoHistorySnapshot(maskHistory);
    if (res.state !== undefined) {
      setMaskHistory(res.history);
      setBaseMask(res.state);
      setStatusText('Redid mask edit');
    }
  }, [maskHistory]);

  // Segmentation Export Context (passed cleanly to PNG & Vector SVG exporters)
  const segmentationExportContext: SegmentationExportContext | null = useMemo(() => {
    if (!asset || !state.segmentation.enabled || !refinedMask) return null;
    return {
      mask: refinedMask,
      background: state.segmentation.background,
      originalBuffer: asset.originalBuffer,
      backgroundOutput: shouldRenderBgThroughEngine ? bgPipelineResult?.output ?? null : null,
    };
  }, [
    asset,
    state.segmentation.enabled,
    state.segmentation.background,
    refinedMask,
    shouldRenderBgThroughEngine,
    bgPipelineResult,
  ]);

  // Memoized live Vector SVG stats (only computed when SVG tab or Export Modal is visible)
  const svgStats = useMemo(() => {
    if (!asset || !renderOutput) return null;
    if (state.exportFormat !== 'svg' && !exportModalOpen) return null;
    return generateVectorSvg(
      renderOutput,
      asset.workingWidth,
      asset.workingHeight,
      state.exportSvg,
      segmentationExportContext
    ).stats;
  }, [
    asset,
    renderOutput,
    state.exportFormat,
    state.exportSvg,
    exportModalOpen,
    segmentationExportContext,
  ]);

  // PNG Export handler (composites FG/BG & preserves alpha transparency when enabled)
  const handleRunPngExport = useCallback(async () => {
    if (!asset || !renderOutput || isExporting) return;
    setIsExporting(true);
    setExportMessage('Encoding lossless PNG…');
    try {
      const result = await exportRenderedGridToPng(
        renderOutput,
        asset.workingWidth,
        asset.workingHeight,
        state.exportPng,
        segmentationExportContext
      );
      triggerBlobDownload(result.blob, result.filename);
      const doneMsg = `Exported ${result.filename} (${result.width}×${result.height}px)`;
      setExportMessage(doneMsg);
      setStatusText(doneMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PNG export failed.';
      setExportMessage(msg);
      setErrorBanner(msg);
    } finally {
      setIsExporting(false);
    }
  }, [asset, renderOutput, isExporting, state.exportPng, segmentationExportContext]);

  // Vector SVG Export handler (filters/clips primitives to subject mask, zero raster <image>)
  const handleRunSvgExport = useCallback(() => {
    if (!asset || !renderOutput || isExporting) return;
    setIsExporting(true);
    setExportMessage('Generating optimized vector SVG…');
    try {
      const result = exportRenderedGridToSvg(
        renderOutput,
        asset.workingWidth,
        asset.workingHeight,
        state.activeEngine,
        state.exportSvg,
        new Date(),
        segmentationExportContext
      );
      triggerBlobDownload(result.blob, result.filename);
      const doneMsg = `Exported ${result.filename} (${result.stats.elementCount.toLocaleString()} els · ${formatByteSize(result.stats.estimatedBytes)})`;
      setExportMessage(doneMsg);
      setStatusText(doneMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SVG export failed.';
      setExportMessage(msg);
      setErrorBanner(msg);
    } finally {
      setIsExporting(false);
    }
  }, [
    asset,
    renderOutput,
    isExporting,
    state.activeEngine,
    state.exportSvg,
    segmentationExportContext,
  ]);

  // --- Stage 3B Segmentation Actions ---
  const handleRunAutoSelect = useCallback(
    async (overrideSensitivity?: number) => {
      if (!asset) return;
      const jobId = ++segJobIdRef.current;
      const sensitivity = overrideSensitivity ?? state.segmentation.autoSensitivity;
      setIsSegmenting(true);
      setStatusText('Running local subject separation…');
      try {
        const res = await runAutomaticSegmentationAsync(asset.originalBuffer, { sensitivity });
        if (jobId !== segJobIdRef.current) return;
        commitMaskSnapshot(res.mask);
        setAutoConfidence(res.confidence);
        setStatusText(
          `Subject selected (${Math.round(res.foregroundRatio * 100)}% area · ${Math.round(res.computeMs)}ms)`
        );
      } catch (err) {
        if (jobId !== segJobIdRef.current) return;
        const msg = err instanceof Error ? err.message : 'Subject selection failed.';
        setErrorBanner(msg);
        setStatusText('Subject selection failed');
      } finally {
        if (jobId === segJobIdRef.current) setIsSegmenting(false);
      }
    },
    [asset, state.segmentation.autoSensitivity, commitMaskSnapshot]
  );

  const handleToggleSegmentation = useCallback((enabled: boolean) => {
    setState((prev) => ({
      ...prev,
      segmentation: {
        ...prev.segmentation,
        enabled,
        activeTool: enabled ? prev.segmentation.activeTool : 'pan',
        activeLayer: enabled ? prev.segmentation.activeLayer : 'foreground',
      },
    }));
    setStatusText(enabled ? 'Subject Separation enabled' : 'Subject Separation bypassed');
  }, []);

  const handleQuickEnableAndAutoSegment = useCallback(() => {
    if (!asset) return;
    setState((prev) => ({
      ...prev,
      segmentation: {
        ...prev.segmentation,
        enabled: true,
        workflow: 'automatic',
        activeTool: 'pan',
      },
    }));
    void handleRunAutoSelect();
  }, [asset, handleRunAutoSelect]);

  const handleSetSegmentationWorkflow = useCallback((workflow: SegmentationWorkflow) => {
    setState((prev) => ({
      ...prev,
      segmentation: {
        ...prev.segmentation,
        workflow,
        activeTool:
          workflow === 'assisted'
            ? 'scribble-fg'
            : workflow === 'manual'
              ? 'brush-add'
              : 'pan',
      },
    }));
  }, []);

  const handleSetSegmentationTool = useCallback((activeTool: CanvasInteractionTool) => {
    setState((prev) => ({
      ...prev,
      segmentation: { ...prev.segmentation, activeTool },
    }));
  }, []);

  const handleSetSegmentationLayer = useCallback((activeLayer: SegmentationLayerTarget) => {
    setState((prev) => ({
      ...prev,
      segmentation: { ...prev.segmentation, activeLayer },
    }));
    setStatusText(
      activeLayer === 'background'
        ? 'Editing independent Background layer settings'
        : 'Editing Foreground subject settings'
    );
  }, []);

  const handleUpdateSegmentationConfig = useCallback((patch: Partial<SegmentationStudioConfig>) => {
    setState((prev) => ({
      ...prev,
      segmentation: { ...prev.segmentation, ...patch },
    }));
  }, []);

  const handleUpdateMaskRefinement = useCallback((patch: Partial<MaskRefinementConfig>) => {
    setState((prev) => ({
      ...prev,
      segmentation: {
        ...prev.segmentation,
        refinement: { ...prev.segmentation.refinement, ...patch },
      },
    }));
  }, []);

  const handleUpdateBackgroundConfig = useCallback((patch: Partial<BackgroundProcessConfig>) => {
    setState((prev) => {
      const nextBg = { ...prev.segmentation.background, ...patch };
      const stillCanEditBg =
        (nextBg.mode === 'original' || nextBg.mode === 'fade') && nextBg.renderThroughEngine;
      return {
        ...prev,
        segmentation: {
          ...prev.segmentation,
          background: nextBg,
          activeLayer: stillCanEditBg ? prev.segmentation.activeLayer : 'foreground',
        },
      };
    });
  }, []);

  const handleCommitScribbleStroke = useCallback(
    (kind: 'fg' | 'bg', points: MaskStrokePoint[], radius: number) => {
      if (points.length === 0) return;
      const stroke: ScribbleStroke = {
        id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        radius,
        points,
      };
      setScribbles((prev) => [...prev, stroke]);
      setStatusText(`Added ${kind === 'fg' ? 'foreground' : 'background'} guide stroke`);
    },
    []
  );

  const handleRunAssistedSelect = useCallback(async () => {
    if (!asset || scribbles.length === 0) return;
    const jobId = ++segJobIdRef.current;
    setIsSegmenting(true);
    setStatusText('Refining subject mask from strokes…');
    try {
      const res = await runAssistedSegmentationAsync(asset.originalBuffer, scribbles);
      if (jobId !== segJobIdRef.current) return;
      commitMaskSnapshot(res.mask);
      setAutoConfidence('high');
      setStatusText(
        `Refined subject mask (${Math.round(res.foregroundRatio * 100)}% area · ${Math.round(res.computeMs)}ms)`
      );
    } catch (err) {
      if (jobId !== segJobIdRef.current) return;
      const msg = err instanceof Error ? err.message : 'Assisted segmentation failed.';
      setErrorBanner(msg);
      setStatusText('Assisted segmentation failed');
    } finally {
      if (jobId === segJobIdRef.current) setIsSegmenting(false);
    }
  }, [asset, scribbles, baseMask, commitMaskSnapshot]);

  const handleClearScribbles = useCallback(() => {
    setScribbles([]);
    setStatusText('Cleared foreground/background guide strokes');
  }, []);

  const handleCommitBrushStroke = useCallback(
    (mode: 'add' | 'erase', points: MaskStrokePoint[], radius: number, hardness: number) => {
      if (!asset || points.length === 0) return;
      const current =
        baseMask ??
        createEmptyMask(
          asset.originalBuffer.width,
          asset.originalBuffer.height,
          mode === 'erase' ? 255 : 0
        );
      const nextMask = paintBrushStrokeIntoMask(current, points, radius, hardness, mode);
      commitMaskSnapshot(nextMask);
      setStatusText(mode === 'add' ? 'Painted subject mask' : 'Erased from subject mask');
    },
    [asset, baseMask, commitMaskSnapshot]
  );

  const handleInvertMask = useCallback(() => {
    if (!baseMask) return;
    commitMaskSnapshot(invertMask(baseMask));
    setStatusText('Inverted subject mask');
  }, [baseMask, commitMaskSnapshot]);

  const handleResetMask = useCallback(() => {
    commitMaskSnapshot(null);
    setScribbles([]);
    setAutoConfidence(null);
    setState((prev) => ({
      ...prev,
      segmentation: {
        ...prev.segmentation,
        activeLayer: 'foreground',
        refinement: { expandContract: 0, feather: 0, showOverlay: false },
      },
    }));
    setStatusText('Cleared subject mask');
  }, [commitMaskSnapshot]);

  const handleSyncBgFromFg = useCallback(() => {
    updateState(
      (prev) => ({
        ...prev,
        backgroundOverrides: {
          structure: {
            activeMode: prev.structure.activeMode,
            regular: { ...prev.structure.regular },
            adaptive: { ...prev.structure.adaptive },
          },
          color: {
            ...prev.color,
            monochrome: { ...prev.color.monochrome },
            extractedColors: [...prev.color.extractedColors],
            customColors: [...prev.color.customColors],
          },
          engines: structuredClone(prev.engines),
        },
      }),
      true
    );
    setStatusText('Copied Foreground settings to Background layer');
  }, [updateState]);

  // Zoom & Fullscreen helpers
  const handleZoomIn = useCallback(() => {
    setIsFitZoom(false);
    setZoom((z) => clampZoom(z * 1.25));
  }, []);

  const handleZoomOut = useCallback(() => {
    setIsFitZoom(false);
    setZoom((z) => clampZoom(z / 1.25));
  }, []);

  const handleZoomFit = useCallback(() => {
    setZoom(1);
    setIsFitZoom(true);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleWheelZoom = useCallback((deltaY: number) => {
    setIsFitZoom(false);
    const factor = deltaY < 0 ? 1.12 : 1 / 1.12;
    setZoom((z) => clampZoom(z * factor));
  }, []);

  const handleSetZoom = useCallback((nextZoom: number) => {
    setIsFitZoom(false);
    setZoom(clampZoom(nextZoom));
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // --- Stage 4: Video Core Playback, Keyframe Palette Lock, Snapshot & Export ---
  const videoLatestConfigRef = useRef({
    structureConfig: activeStructureConfig,
    colorConfig: deferredColor,
    engineId: deferredEngineId,
    engines: deferredEngines,
    temporal: state.videoTemporal,
    playback: state.videoPlayback,
    lockedPalettes: lockedVideoPalettes,
  });

  useEffect(() => {
    videoLatestConfigRef.current = {
      structureConfig: activeStructureConfig,
      colorConfig: deferredColor,
      engineId: deferredEngineId,
      engines: deferredEngines,
      temporal: state.videoTemporal,
      playback: state.videoPlayback,
      lockedPalettes: lockedVideoPalettes,
    };
  }, [
    activeStructureConfig,
    deferredColor,
    deferredEngineId,
    deferredEngines,
    state.videoTemporal,
    state.videoPlayback,
    lockedVideoPalettes,
  ]);

  const ensureVideoWorker = useCallback(() => {
    if (!videoWorkerClientRef.current) {
      videoWorkerClientRef.current = new VideoFrameWorkerClient();
    }
    return videoWorkerClientRef.current;
  }, []);

  const renderCurrentVideoFrame = useCallback(
    async (resetTemporal = false) => {
      const video = videoElementRef.current;
      const assetItem = videoAssetRef.current;
      const outCanvas = videoOutputCanvasRef.current;
      if (!video || !assetItem || !outCanvas || video.readyState < 2) return;

      if (videoFrameInFlightRef.current) {
        videoPendingRerenderRef.current = true;
        return;
      }

      videoFrameInFlightRef.current = true;
      videoPendingRerenderRef.current = false;

      try {
        const cfg = videoLatestConfigRef.current;
        const isCompactViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
        const previewDims = computeVideoPreviewDimensions(
          assetItem.width,
          assetItem.height,
          cfg.playback.previewScale,
          isCompactViewport
        );

        if (!videoCaptureCanvasRef.current) {
          videoCaptureCanvasRef.current = document.createElement('canvas');
        }
        const capCanvas = videoCaptureCanvasRef.current;
        if (capCanvas.width !== previewDims.width) capCanvas.width = previewDims.width;
        if (capCanvas.height !== previewDims.height) capCanvas.height = previewDims.height;

        const capCtx = capCanvas.getContext('2d', { willReadFrequently: true });
        if (!capCtx) return;
        capCtx.drawImage(video, 0, 0, previewDims.width, previewDims.height);
        const imgData = capCtx.getImageData(0, 0, previewDims.width, previewDims.height);

        // Keep Original/Compare canvas synced to the active video frame
        const origCanvas = videoOriginalCanvasRef.current;
        if (origCanvas) {
          if (origCanvas.width !== previewDims.width) origCanvas.width = previewDims.width;
          if (origCanvas.height !== previewDims.height) origCanvas.height = previewDims.height;
          const origCtx = origCanvas.getContext('2d');
          origCtx?.drawImage(capCanvas, 0, 0);
        }

        const worker = ensureVideoWorker();
        const output = await worker.processFrame(
          {
            width: previewDims.width,
            height: previewDims.height,
            data: imgData.data,
          },
          cfg.structureConfig,
          cfg.colorConfig,
          cfg.engineId,
          cfg.engines,
          cfg.temporal,
          cfg.lockedPalettes,
          resetTemporal
        );

        if (!videoScratchCanvasRef.current) {
          videoScratchCanvasRef.current = document.createElement('canvas');
        }
        paintRenderedGridToCanvas(
          output,
          outCanvas,
          previewDims.width,
          previewDims.height,
          videoScratchCanvasRef.current
        );
        setVideoRenderOutput(output);
      } catch {
        // Ignore transient worker cancellation on unmount/reset
      } finally {
        videoFrameInFlightRef.current = false;
        if (videoPendingRerenderRef.current) {
          videoPendingRerenderRef.current = false;
          void renderCurrentVideoFrame(false);
        }
      }
    },
    [ensureVideoWorker]
  );

  // Sample Keyframe Palettes across clip once for Median Cut & EGA 16-of-64 stability
  const runKeyframePaletteSampling = useCallback(
    async (targetAsset: LoadedVideoAsset, extractCount: number) => {
      const jobId = ++videoPaletteJobRef.current;
      setIsSamplingVideoPalette(true);
      try {
        const locked = await extractLockedPalettesFromVideo(
          targetAsset.objectUrl,
          targetAsset.durationSec,
          extractCount,
          7
        );
        if (jobId !== videoPaletteJobRef.current) return;
        setLockedVideoPalettes(locked);
        if (locked.medianCutHex && locked.medianCutHex.length >= 2) {
          setState((prev) => ({
            ...prev,
            color: prev.color.paletteLocked
              ? prev.color
              : { ...prev.color, extractedColors: [...locked.medianCutHex!] },
          }));
        }
      } catch {
        // Graceful fallback: live per-frame extraction remains functional
      } finally {
        if (jobId === videoPaletteJobRef.current) {
          setIsSamplingVideoPalette(false);
        }
      }
    },
    []
  );

  const commitLoadedVideoAsset = useCallback(
    (loaded: LoadedVideoAsset, statusMsg: string) => {
      if (videoAssetRef.current) {
        revokeVideoAssetUrl(videoAssetRef.current);
      }
      if (videoExportResultRef.current) {
        URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
        setVideoExportResult(null);
      }
      setVideoExportError(null);
      setIsVideoPlaying(false);
      setVideoCurrentTimeSec(0);
      setVideoRenderOutput(null);
      setLockedVideoPalettes(null);
      setVideoAsset(loaded);
      setZoom(1);
      setIsFitZoom(true);
      setPan({ x: 0, y: 0 });
      videoWorkerClientRef.current?.resetTemporal();

      setState((prev) => ({
        ...prev,
        mediaMode: 'video',
        segmentation: {
          ...prev.segmentation,
          enabled: false,
          activeTool: 'pan',
          activeLayer: 'foreground',
        },
        videoPlayback: {
          ...prev.videoPlayback,
          trimInSec: 0,
          trimOutSec: loaded.durationSec,
        },
        videoExport: {
          ...prev.videoExport,
          useTrimRange: false,
        },
      }));

      setStatusText(statusMsg);
      void runKeyframePaletteSampling(loaded, state.color.extractCount);
    },
    [runKeyframePaletteSampling, state.color.extractCount]
  );

  const handleImportVideoFile = useCallback(
    async (file: File) => {
      setErrorBanner(null);
      const validation = validateVideoFile(file);
      if (!validation.valid) {
        setErrorBanner(validation.error || 'Unsupported video file.');
        return;
      }

      try {
        setStatusText(`Loading video ${file.name}…`);
        const loaded = await loadVideoFileAsset(file);
        commitLoadedVideoAsset(
          loaded,
          `Loaded ${loaded.name} (${loaded.width}×${loaded.height} · ${loaded.durationSec.toFixed(1)}s)`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load video file.';
        setErrorBanner(msg);
        setStatusText('Video import failed');
      }
    },
    [commitLoadedVideoAsset]
  );

  const handleLoadSampleVideo = useCallback(async () => {
    if (isGeneratingSampleVideo) return;
    setErrorBanner(null);
    setIsGeneratingSampleVideo(true);
    setStatusText('Building local studio motion clip…');
    try {
      const sampleFile = await generateStudioSampleVideoFile(3.5, 24, 480, 270);
      const loaded = await loadVideoFileAsset(sampleFile);
      commitLoadedVideoAsset(
        loaded,
        `Loaded studio motion clip (${loaded.width}×${loaded.height} · ${loaded.durationSec.toFixed(1)}s)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not build studio motion clip.';
      setErrorBanner(msg);
      setStatusText('Sample clip generation failed');
    } finally {
      setIsGeneratingSampleVideo(false);
    }
  }, [isGeneratingSampleVideo, commitLoadedVideoAsset]);

  // Clean Mode Switcher: stops playback, disables segmentation in Video Mode, restores Image Mode cleanly
  const handleSetMediaMode = useCallback(
    (nextMode: StudioMediaMode) => {
      if (state.mediaMode === nextMode) return;
      const video = videoElementRef.current;
      if (video && !video.paused) {
        video.pause();
      }
      setIsVideoPlaying(false);
      if (nextMode === 'video') {
        // Strictly release image segmentation worker RAM when entering Video Mode
        disposeSegmentationWorker();
        videoWorkerClientRef.current?.resetTemporal();
      } else {
        // Release idle video worker and any unexported preview URL when returning to Image Mode
        videoWorkerClientRef.current?.dispose();
        videoWorkerClientRef.current = null;
        if (videoExportResultRef.current) {
          URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
          setVideoExportResult(null);
        }
      }
      setZoom(1);
      setIsFitZoom(true);
      setPan({ x: 0, y: 0 });

      setState((prev) => ({
        ...prev,
        mediaMode: nextMode,
        segmentation:
          nextMode === 'video'
            ? {
                ...prev.segmentation,
                enabled: false,
                activeTool: 'pan',
                activeLayer: 'foreground',
              }
            : prev.segmentation,
      }));

      setStatusText(
        nextMode === 'video'
          ? videoAssetRef.current
            ? `Video Mode · ${videoAssetRef.current.name}`
            : 'Video Mode — import a video clip to begin'
          : asset
            ? `Image Mode · ${asset.name}`
            : 'Image Mode — import an image to begin'
      );
    },
    [state.mediaMode, asset]
  );

  // Keep <video> playbackRate synced
  useEffect(() => {
    const video = videoElementRef.current;
    if (!video) return;
    video.playbackRate = state.videoPlayback.playbackRate;
  }, [state.videoPlayback.playbackRate, videoAsset]);

  // Real-time non-blocking Video Playback loop (requestVideoFrameCallback with rAF fallback)
  useEffect(() => {
    const video = videoElementRef.current;
    if (!video || !videoAsset || state.mediaMode !== 'video' || !isVideoPlaying) {
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let rvfcId: number | null = null;
    const videoWithRvfc = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };

    const enforceTrimAndRender = () => {
      if (cancelled) return;
      const pb = videoLatestConfigRef.current.playback;
      const duration = Math.max(0.05, videoAsset.durationSec);
      const trimIn = Math.max(0, Math.min(duration - 0.05, pb.trimInSec));
      const trimOut = pb.trimOutSec > trimIn + 0.04 ? Math.min(duration, pb.trimOutSec) : duration;

      if (video.currentTime >= trimOut - 0.02 || video.ended) {
        if (pb.loop) {
          video.currentTime = trimIn;
          videoWorkerClientRef.current?.resetTemporal();
          void video.play().catch(() => {});
        } else {
          video.pause();
          setIsVideoPlaying(false);
          setVideoCurrentTimeSec(trimOut);
          return;
        }
      }

      setVideoCurrentTimeSec(video.currentTime);
      void renderCurrentVideoFrame(false);
      scheduleNext();
    };

    const scheduleNext = () => {
      if (cancelled) return;
      if (typeof videoWithRvfc.requestVideoFrameCallback === 'function') {
        rvfcId = videoWithRvfc.requestVideoFrameCallback(enforceTrimAndRender);
      } else {
        rafId = window.requestAnimationFrame(enforceTrimAndRender);
      }
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (rvfcId !== null && typeof videoWithRvfc.cancelVideoFrameCallback === 'function') {
        videoWithRvfc.cancelVideoFrameCallback(rvfcId);
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isVideoPlaying, videoAsset, state.mediaMode, renderCurrentVideoFrame]);

  // Re-render current paused video frame whenever studio controls change
  useEffect(() => {
    if (state.mediaMode !== 'video' || !videoAsset || isVideoPlaying) return;
    void renderCurrentVideoFrame(true);
  }, [
    state.mediaMode,
    videoAsset,
    isVideoPlaying,
    activeStructureConfig,
    deferredColor,
    deferredEngineId,
    deferredEngines,
    state.videoTemporal,
    state.videoPlayback.previewScale,
    lockedVideoPalettes,
    renderCurrentVideoFrame,
  ]);

  const handleToggleVideoPlay = useCallback(() => {
    const video = videoElementRef.current;
    if (!video || !videoAsset) return;
    if (video.paused || video.ended) {
      const duration = Math.max(0.05, videoAsset.durationSec);
      const trimIn = Math.max(0, Math.min(duration - 0.05, state.videoPlayback.trimInSec));
      const trimOut =
        state.videoPlayback.trimOutSec > trimIn + 0.04
          ? Math.min(duration, state.videoPlayback.trimOutSec)
          : duration;
      if (video.currentTime < trimIn || video.currentTime >= trimOut - 0.04) {
        video.currentTime = trimIn;
        videoWorkerClientRef.current?.resetTemporal();
      }
      video.playbackRate = state.videoPlayback.playbackRate;
      video
        .play()
        .then(() => setIsVideoPlaying(true))
        .catch(() => setIsVideoPlaying(false));
    } else {
      video.pause();
      setIsVideoPlaying(false);
    }
  }, [videoAsset, state.videoPlayback]);

  const handleSeekVideo = useCallback(
    (timeSec: number) => {
      const video = videoElementRef.current;
      if (!video || !videoAsset) return;
      const clamped = Math.max(0, Math.min(videoAsset.durationSec, timeSec));
      video.currentTime = clamped;
      setVideoCurrentTimeSec(clamped);
      videoWorkerClientRef.current?.resetTemporal();
    },
    [videoAsset]
  );

  const handleStepVideoFrame = useCallback(
    (deltaFrames: number) => {
      const video = videoElementRef.current;
      if (!video || !videoAsset) return;
      if (!video.paused) {
        video.pause();
        setIsVideoPlaying(false);
      }
      const stepSec = 1 / Math.max(12, videoAsset.fps || 30);
      const next = Math.max(0, Math.min(videoAsset.durationSec, video.currentTime + deltaFrames * stepSec));
      video.currentTime = next;
      setVideoCurrentTimeSec(next);
      videoWorkerClientRef.current?.resetTemporal();
    },
    [videoAsset]
  );

  const handleUpdateVideoTemporal = useCallback(
    (patch: Partial<TemporalConsistencyConfig>) => {
      updateState((prev) => ({
        ...prev,
        videoTemporal: { ...prev.videoTemporal, ...patch },
      }));
    },
    [updateState]
  );

  const handleUpdateVideoPlayback = useCallback((patch: Partial<VideoPlaybackConfig>) => {
    setState((prev) => ({
      ...prev,
      videoPlayback: { ...prev.videoPlayback, ...patch },
    }));
  }, []);

  const handleResetVideoTrim = useCallback(() => {
    if (!videoAsset) return;
    setState((prev) => ({
      ...prev,
      videoPlayback: {
        ...prev.videoPlayback,
        trimInSec: 0,
        trimOutSec: videoAsset.durationSec,
      },
      videoExport: {
        ...prev.videoExport,
        useTrimRange: false,
      },
    }));
  }, [videoAsset]);

  const handleUpdateVideoExportOptions = useCallback((patch: Partial<VideoExportOptions>) => {
    setState((prev) => ({
      ...prev,
      videoExport: { ...prev.videoExport, ...patch },
    }));
  }, []);

  const handleResampleVideoPalette = useCallback(() => {
    if (!videoAsset) return;
    void runKeyframePaletteSampling(videoAsset, state.color.extractCount);
    setStatusText('Re-sampled keyframe palette across video clip');
  }, [videoAsset, runKeyframePaletteSampling, state.color.extractCount]);

  // Snapshot current rendered video frame directly to lossless PNG
  const handleSnapshotVideoFramePng = useCallback(() => {
    const canvas = videoOutputCanvasRef.current;
    if (!canvas || !videoAsset) return;
    canvas.toBlob((blob) => {
      if (!blob || blob.size <= 0) {
        setErrorBanner('Failed to capture PNG snapshot from the active video frame.');
        return;
      }
      const base = sanitizeExportFilename(videoAsset.name.replace(/\.[^.]+$/, ''));
      const ts = Math.round(videoCurrentTimeSec * 100);
      const filename = `pixiom-frame-${base}-${state.activeEngine}-${ts}.png`;
      triggerBlobDownload(blob, filename);
      setStatusText(`Saved video frame snapshot ${filename}`);
    }, 'image/png');
  }, [videoAsset, videoCurrentTimeSec, state.activeEngine]);

  const handleStartVideoExport = useCallback(async () => {
    if (!videoAsset || isExportingVideo) return;

    // Pause live preview playback to free CPU/decoder during offline export
    const video = videoElementRef.current;
    if (video && !video.paused) {
      video.pause();
      setIsVideoPlaying(false);
    }

    if (videoExportResultRef.current) {
      URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
      setVideoExportResult(null);
    }
    setVideoExportError(null);
    setIsExportingVideo(true);
    setVideoExportProgress({
      phase: 'preparing',
      percent: 0,
      currentFrame: 0,
      totalFrames: 1,
      elapsedMs: 0,
      etaMs: null,
      detail: 'Preparing local video encoder…',
    });

    const controller = new AbortController();
    videoExportAbortRef.current = controller;

    try {
      const structureCfg =
        state.structure.activeMode === 'adaptive'
          ? state.structure.adaptive
          : state.structure.regular;

      const exported = await exportProcessedVideo({
        asset: videoAsset,
        playback: state.videoPlayback,
        options: state.videoExport,
        structureConfig: structureCfg,
        colorConfig: state.color,
        engineId: state.activeEngine,
        engines: state.engines,
        temporal: state.videoTemporal,
        lockedPalettes: lockedVideoPalettes,
        capabilities: videoCapabilities ?? undefined,
        signal: controller.signal,
        onProgress: (p) => setVideoExportProgress(p),
      });

      setVideoExportResult(exported);
      setStatusText(
        `Exported ${exported.filename} (${exported.width}×${exported.height} · ${formatByteSize(exported.fileSizeBytes)})`
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setVideoExportError('Export cancelled.');
        setStatusText('Video export cancelled');
      } else {
        const msg = err instanceof Error ? err.message : 'Video export failed.';
        setVideoExportError(msg);
        setStatusText('Video export failed');
      }
    } finally {
      videoExportAbortRef.current = null;
      setIsExportingVideo(false);
    }
  }, [
    videoAsset,
    isExportingVideo,
    state.structure,
    state.color,
    state.activeEngine,
    state.engines,
    state.videoTemporal,
    state.videoPlayback,
    state.videoExport,
    lockedVideoPalettes,
    videoCapabilities,
  ]);

  const handleCancelVideoExport = useCallback(() => {
    videoExportAbortRef.current?.abort();
  }, []);

  const handleDownloadExportedVideo = useCallback(() => {
    if (!videoExportResult) return;
    triggerBlobDownload(videoExportResult.blob, videoExportResult.filename);
    setStatusText(`Downloaded ${videoExportResult.filename}`);
  }, [videoExportResult]);

  const handleResetVideoExportResult = useCallback(() => {
    if (videoExportResultRef.current) {
      URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
    }
    setVideoExportResult(null);
    setVideoExportProgress(null);
    setVideoExportError(null);
  }, []);

  const handleCloseVideoExportModal = useCallback(() => {
    if (isExportingVideo) return;
    if (videoExportResultRef.current) {
      URL.revokeObjectURL(videoExportResultRef.current.objectUrl);
      setVideoExportResult(null);
    }
    setVideoExportProgress(null);
    setVideoExportError(null);
    setVideoExportModalOpen(false);
  }, [isExportingVideo]);

  // Global keyboard shortcuts & clipboard image paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      const isButtonFocused = target instanceof HTMLButtonElement;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!isTextInput) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (!isTextInput) {
          e.preventDefault();
          handleRedo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (state.mediaMode === 'video') {
          videoFileInputRef.current?.click();
        } else {
          fileInputRef.current?.click();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        if (state.mediaMode === 'video' && videoAsset) {
          e.preventDefault();
          setVideoExportModalOpen(true);
        } else if (state.mediaMode === 'image' && asset) {
          e.preventDefault();
          setExportMessage('');
          setExportModalOpen(true);
        }
      } else if (
        e.code === 'Space' &&
        !isTextInput &&
        !isButtonFocused &&
        state.mediaMode === 'video' &&
        videoAsset
      ) {
        e.preventDefault();
        handleToggleVideoPlay();
      } else if (!isTextInput && (state.mediaMode === 'video' ? videoAsset : asset)) {
        if (e.key === '+' || e.key === '=') handleZoomIn();
        else if (e.key === '-') handleZoomOut();
        else if (e.key === '0') handleZoomFit();
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setState((prev) => ({ ...prev, mediaMode: 'image' }));
            handleImportFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    state.mediaMode,
    asset,
    videoAsset,
    handleUndo,
    handleRedo,
    handleZoomIn,
    handleZoomOut,
    handleZoomFit,
    handleImportFile,
    handleToggleVideoPlay,
  ]);

  // Global drag-and-drop import (auto-routes Video vs Image cleanly)
  const dragDepthRef = useRef(0);
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current++;
    setIsDraggingFile(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFile(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (isLikelyVideoFile(file)) {
      void handleImportVideoFile(file);
    } else {
      setState((prev) => ({ ...prev, mediaMode: 'image' }));
      void handleImportFile(file);
    }
  };

  // Layer-aware parameter update callbacks
  const handleSelectEngine = useCallback(
    (engineId: EngineId) => {
      updateState((prev) => ({ ...prev, activeEngine: engineId }), true);
      setStatusText(`Switched to ${engineRegistry.get(engineId).name}`);
    },
    [updateState]
  );

  const handleUpdateEngineConfig = useCallback(
    <TId extends EngineId>(engineId: TId, patch: Partial<EngineConfigMap[TId]>) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              engines: {
                ...prev.backgroundOverrides.engines,
                [engineId]: { ...prev.backgroundOverrides.engines[engineId], ...patch },
              },
            },
          };
        }
        return {
          ...prev,
          engines: {
            ...prev.engines,
            [engineId]: { ...prev.engines[engineId], ...patch },
          },
        };
      });
    },
    [updateState, hasMask]
  );

  const handleSetStructureMode = useCallback(
    (activeMode: PixelStructureMode) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              structure: { ...prev.backgroundOverrides.structure, activeMode },
            },
          };
        }
        return {
          ...prev,
          structure: { ...prev.structure, activeMode },
        };
      }, true);
      setStatusText(
        activeMode === 'adaptive'
          ? 'Switched to Adaptive Grid (Quadtree Subdivision)'
          : 'Switched to Regular Grid'
      );
    },
    [updateState, hasMask]
  );

  const handleUpdateRegularStructure = useCallback(
    (patch: Partial<RegularGridConfig>) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              structure: {
                ...prev.backgroundOverrides.structure,
                regular: { ...prev.backgroundOverrides.structure.regular, ...patch },
              },
            },
          };
        }
        return {
          ...prev,
          structure: {
            ...prev.structure,
            regular: { ...prev.structure.regular, ...patch },
          },
        };
      });
    },
    [updateState, hasMask]
  );

  const handleUpdateAdaptiveStructure = useCallback(
    (patch: Partial<AdaptiveGridConfig>) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              structure: {
                ...prev.backgroundOverrides.structure,
                adaptive: { ...prev.backgroundOverrides.structure.adaptive, ...patch },
              },
            },
          };
        }
        return {
          ...prev,
          structure: {
            ...prev.structure,
            adaptive: { ...prev.structure.adaptive, ...patch },
          },
        };
      });
    },
    [updateState, hasMask]
  );

  const handleUpdateColor = useCallback(
    (patch: Partial<ColorCoreConfig>) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              color: { ...prev.backgroundOverrides.color, ...patch },
            },
          };
        }
        return {
          ...prev,
          color: { ...prev.color, ...patch },
        };
      }, true);
    },
    [updateState, hasMask]
  );

  const handleUpdateMonochrome = useCallback(
    (patch: Partial<ColorCoreConfig['monochrome']>) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              color: {
                ...prev.backgroundOverrides.color,
                monochrome: { ...prev.backgroundOverrides.color.monochrome, ...patch },
              },
            },
          };
        }
        return {
          ...prev,
          color: {
            ...prev.color,
            monochrome: { ...prev.color.monochrome, ...patch },
          },
        };
      });
    },
    [updateState, hasMask]
  );

  const handleExtractPalette = useCallback(
    (requestedCount?: number) => {
      // Video Mode: extract representative keyframe Median Cut palette across the clip
      if (state.mediaMode === 'video') {
        if (!videoAsset) return;
        const count = requestedCount ?? state.color.extractCount;
        updateState(
          (prev) => ({
            ...prev,
            color: {
              ...prev.color,
              mode: 'palette',
              paletteSource: 'extracted',
              extractCount: count,
            },
          }),
          true
        );
        void runKeyframePaletteSampling(videoAsset, count);
        setStatusText(`Extracting ${count} keyframe colors across video clip…`);
        return;
      }

      if (!asset) return;
      const editingBg = isEditingBackgroundState(state, hasMask);
      const count =
        requestedCount ??
        (editingBg ? state.backgroundOverrides.color.extractCount : state.color.extractCount);
      const extracted = extractPaletteMedianCut(asset.originalBuffer, count);
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              color: {
                ...prev.backgroundOverrides.color,
                mode: 'palette',
                paletteSource: 'extracted',
                extractCount: count,
                extractedColors: extracted,
              },
            },
          };
        }
        return {
          ...prev,
          color: {
            ...prev.color,
            mode: 'palette',
            paletteSource: 'extracted',
            extractCount: count,
            extractedColors: extracted,
          },
        };
      }, true);
      setStatusText(`Extracted ${extracted.length} dominant colors via Median Cut`);
    },
    [asset, videoAsset, state, hasMask, updateState, runKeyframePaletteSampling]
  );

  const handleSaveCustomPalette = useCallback(
    (name: string) => {
      const editingBg = isEditingBackgroundState(state, hasMask);
      const activeCustom = editingBg
        ? state.backgroundOverrides.color.customColors
        : state.color.customColors;
      const nextList = upsertCustomPalette(name, activeCustom);
      setSavedPalettes(nextList);
      const saved = nextList[0];
      if (saved) {
        updateState((prev) => {
          if (isEditingBackgroundState(prev, hasMask)) {
            return {
              ...prev,
              backgroundOverrides: {
                ...prev.backgroundOverrides,
                color: {
                  ...prev.backgroundOverrides.color,
                  activeCustomPaletteId: saved.id,
                },
              },
            };
          }
          return {
            ...prev,
            color: {
              ...prev.color,
              activeCustomPaletteId: saved.id,
            },
          };
        }, true);
        setStatusText(`Saved custom palette "${saved.name}" locally`);
      }
    },
    [state, hasMask, updateState]
  );

  const handleLoadCustomPalette = useCallback(
    (palette: CustomColorPalette) => {
      updateState((prev) => {
        if (isEditingBackgroundState(prev, hasMask)) {
          return {
            ...prev,
            backgroundOverrides: {
              ...prev.backgroundOverrides,
              color: {
                ...prev.backgroundOverrides.color,
                mode: 'palette',
                paletteSource: 'custom',
                customColors: [...palette.colors],
                activeCustomPaletteId: palette.id,
              },
            },
          };
        }
        return {
          ...prev,
          color: {
            ...prev.color,
            mode: 'palette',
            paletteSource: 'custom',
            customColors: [...palette.colors],
            activeCustomPaletteId: palette.id,
          },
        };
      }, true);
      setStatusText(`Loaded custom palette "${palette.name}"`);
    },
    [updateState, hasMask]
  );

  const handleDeleteCustomPalette = useCallback((id: string) => {
    const nextList = deleteSavedCustomPalette(id);
    setSavedPalettes(nextList);
    setState((prev) => ({
      ...prev,
      color:
        prev.color.activeCustomPaletteId === id
          ? { ...prev.color, activeCustomPaletteId: null }
          : prev.color,
      backgroundOverrides: {
        ...prev.backgroundOverrides,
        color:
          prev.backgroundOverrides.color.activeCustomPaletteId === id
            ? { ...prev.backgroundOverrides.color, activeCustomPaletteId: null }
            : prev.backgroundOverrides.color,
      },
    }));
    setStatusText('Removed saved palette');
  }, []);

  const handleSetExportFormat = useCallback((exportFormat: ActiveExportFormat) => {
    setExportMessage('');
    setState((prev) => ({ ...prev, exportFormat }));
  }, []);

  const handleUpdateExport = useCallback((patch: Partial<PngExportOptions>) => {
    setState((prev) => ({
      ...prev,
      exportPng: { ...prev.exportPng, ...patch },
    }));
  }, []);

  const handleUpdateSvgExport = useCallback((patch: Partial<SvgExportOptions>) => {
    setState((prev) => ({
      ...prev,
      exportSvg: { ...prev.exportSvg, ...patch },
    }));
  }, []);

  const handleResetActiveEngine = useCallback(() => {
    updateState((prev) => {
      const id = prev.activeEngine;
      const defaultCfg = engineRegistry.get(id).createDefaultConfig();
      if (isEditingBackgroundState(prev, hasMask)) {
        return {
          ...prev,
          backgroundOverrides: {
            ...prev.backgroundOverrides,
            engines: {
              ...prev.backgroundOverrides.engines,
              [id]: defaultCfg,
            },
          },
        };
      }
      return {
        ...prev,
        engines: {
          ...prev.engines,
          [id]: defaultCfg,
        },
      };
    }, true);
    setStatusText(`Reset ${engineRegistry.get(state.activeEngine).name} settings`);
  }, [updateState, state.activeEngine, hasMask]);

  const handleApplyPreset = useCallback(
    (preset: StudioPreset) => {
      let freshExtractedColors: string[] | undefined;
      if (
        state.mediaMode === 'image' &&
        asset &&
        preset.color.mode === 'palette' &&
        preset.color.paletteSource === 'extracted'
      ) {
        freshExtractedColors = extractPaletteMedianCut(
          asset.originalBuffer,
          preset.color.extractCount ?? 8
        );
      }

      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
        historyTimerRef.current = null;
      }

      setState((prev) => {
        const next = applyPresetToStudioState(prev, preset, freshExtractedColors);
        setHistory((h) => pushHistorySnapshot(h, next));
        return next;
      });
      setActivePresetId(preset.id);

      if (state.mediaMode === 'video') {
        videoWorkerClientRef.current?.resetTemporal();
        if (
          videoAsset &&
          preset.color.mode === 'palette' &&
          preset.color.paletteSource === 'extracted'
        ) {
          void runKeyframePaletteSampling(videoAsset, preset.color.extractCount ?? 8);
        }
      }

      const engineName = engineRegistry.get(preset.engineId).name;
      setStatusText(`Preset applied — ${preset.name} (${engineName})`);
    },
    [state.mediaMode, asset, videoAsset, runKeyframePaletteSampling]
  );

  const handleApplyRandomPreset = useCallback(() => {
    const pool = [...BUILTIN_STUDIO_PRESETS, ...customPresets];
    if (pool.length === 0) return;
    const candidates =
      pool.length > 1 && activePresetId
        ? pool.filter((p) => p.id !== activePresetId)
        : pool;
    const choice = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    handleApplyPreset(choice);
  }, [customPresets, activePresetId, handleApplyPreset]);

  const handleSaveCurrentPreset = useCallback(
    (name: string) => {
      const created = createPresetFromStudioState(name, state);
      const next = saveCustomPreset(created);
      setCustomPresets(next);
      setActivePresetId(created.id);
      setStatusText(`Saved custom preset "${created.name}"`);
    },
    [state]
  );

  const handleDeleteCustomPreset = useCallback((presetId: string) => {
    const next = deleteCustomPreset(presetId);
    setCustomPresets(next);
    setActivePresetId((curr) => (curr === presetId ? null : curr));
    setStatusText('Deleted saved custom preset');
  }, []);

  const handleResetAll = useCallback(() => {
    const defaults = createDefaultPixomState();
    setActivePresetId(null);
    setBaseMask(null);
    setMaskHistory(createHistoryStack<SubjectMask | null>(null, 24));
    setScribbles([]);
    setAutoConfidence(null);
    setState((prev) => ({
      ...defaults,
      mediaMode: prev.mediaMode,
      videoPlayback: prev.videoPlayback,
      color: prev.color.paletteLocked ? prev.color : defaults.color,
      exportPng: { ...defaults.exportPng, filename: prev.exportPng.filename },
    }));
    setHistory((h) => pushHistorySnapshot(h, defaults));
    handleZoomFit();
    setStatusText('Workspace settings reset to defaults');
  }, [handleZoomFit]);

  const handleSetViewMode = useCallback((viewMode: ViewMode) => {
    setState((prev) => ({ ...prev, viewMode }));
  }, []);

  const handleSetSplitRatio = useCallback((splitRatio: number) => {
    setState((prev) => ({ ...prev, splitRatio }));
  }, []);

  const handleCycleBackdrop = useCallback(() => {
    setState((prev) => {
      const idx = BACKDROP_CYCLE.indexOf(prev.backdrop);
      const next = BACKDROP_CYCLE[(idx + 1) % BACKDROP_CYCLE.length];
      return { ...prev, backdrop: next };
    });
  }, []);

  const openFilePicker = () => fileInputRef.current?.click();
  const openVideoFilePicker = () => videoFileInputRef.current?.click();

  const sharedInspectorProps = {
    state,
    asset,
    videoAsset,
    renderOutput,
    videoRenderOutput,
    bgRenderOutput: bgPipelineResult?.output ?? null,
    svgStats,
    savedPalettes,
    hasMask,
    maskCoverage,
    scribbles,
    isSegmenting,
    autoConfidence,
    canUndoMask,
    canRedoMask,
    videoCapabilities,
    lockedVideoPalettes,
    isSamplingVideoPalette,
    onUpdateEngineConfig: handleUpdateEngineConfig,
    onSetStructureMode: handleSetStructureMode,
    onUpdateRegularStructure: handleUpdateRegularStructure,
    onUpdateAdaptiveStructure: handleUpdateAdaptiveStructure,
    onUpdateColor: handleUpdateColor,
    onUpdateMonochrome: handleUpdateMonochrome,
    onExtractPalette: handleExtractPalette,
    onSaveCustomPalette: handleSaveCustomPalette,
    onLoadCustomPalette: handleLoadCustomPalette,
    onDeleteCustomPalette: handleDeleteCustomPalette,
    onSetExportFormat: handleSetExportFormat,
    onUpdateExport: handleUpdateExport,
    onUpdateSvgExport: handleUpdateSvgExport,
    onResetActiveEngine: handleResetActiveEngine,
    onQuickExportPng: handleRunPngExport,
    onQuickExportSvg: handleRunSvgExport,
    onOpenExportModal: () => {
      setExportMessage('');
      setExportModalOpen(true);
    },
    onToggleSegmentation: handleToggleSegmentation,
    onQuickEnableAndAutoSegment: handleQuickEnableAndAutoSegment,
    onSetSegmentationWorkflow: handleSetSegmentationWorkflow,
    onSetSegmentationTool: handleSetSegmentationTool,
    onSetSegmentationLayer: handleSetSegmentationLayer,
    onUpdateSegmentationConfig: handleUpdateSegmentationConfig,
    onUpdateMaskRefinement: handleUpdateMaskRefinement,
    onUpdateBackgroundConfig: handleUpdateBackgroundConfig,
    onRunAutoSelect: () => {
      void handleRunAutoSelect();
    },
    onRunAssistedSelect: () => {
      void handleRunAssistedSelect();
    },
    onClearScribbles: handleClearScribbles,
    onInvertMask: handleInvertMask,
    onResetMask: handleResetMask,
    onUndoMask: handleUndoMask,
    onRedoMask: handleRedoMask,
    onSyncBgFromFg: handleSyncBgFromFg,
    onUpdateVideoTemporal: handleUpdateVideoTemporal,
    onUpdateVideoPlayback: handleUpdateVideoPlayback,
    onResampleVideoPalette: handleResampleVideoPalette,
    onOpenVideoExport: () => {
      setVideoExportError(null);
      setVideoExportModalOpen(true);
    },
    onSnapshotVideoPng: handleSnapshotVideoFramePng,
  };

  return (
    <div
      className="studio-backdrop w-full h-full flex flex-col overflow-hidden"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden native image input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setState((prev) => ({ ...prev, mediaMode: 'image' }));
            void handleImportFile(file);
          }
          e.target.value = '';
        }}
      />

      {/* Hidden native video input */}
      <input
        ref={videoFileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportVideoFile(file);
          e.target.value = '';
        }}
      />

      {/* Hidden offscreen <video> decoder element feeding Video Core */}
      <video
        ref={videoElementRef}
        src={videoAsset?.objectUrl}
        muted
        playsInline
        preload="auto"
        className="hidden"
        onLoadedData={() => {
          if (videoElementRef.current) {
            videoElementRef.current.playbackRate = state.videoPlayback.playbackRate;
          }
          void renderCurrentVideoFrame(true);
        }}
        onSeeked={() => {
          if (videoElementRef.current) {
            setVideoCurrentTimeSec(videoElementRef.current.currentTime);
          }
          void renderCurrentVideoFrame(true);
        }}
        onEnded={() => {
          if (!state.videoPlayback.loop) {
            setIsVideoPlaying(false);
          }
        }}
      />

      {/* Top Studio Bar */}
      <WorkspaceToolbar
        mediaMode={state.mediaMode}
        asset={asset}
        videoAsset={videoAsset}
        canUndo={canUndo}
        canRedo={canRedo}
        hasActivePreset={Boolean(activePresetId)}
        onSetMediaMode={handleSetMediaMode}
        onImportImage={openFilePicker}
        onImportVideo={openVideoFilePicker}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenPresets={() => setPresetsDrawerOpen(true)}
        onOpenExport={() => {
          if (state.mediaMode === 'video') {
            setVideoExportError(null);
            setVideoExportModalOpen(true);
          } else {
            setExportMessage('');
            setExportModalOpen(true);
          }
        }}
      />

      {/* Non-blocking Error Notification Strip */}
      {errorBanner && (
        <div
          role="alert"
          className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-[12px] text-rose-200 flex items-center justify-between gap-3 shrink-0"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-200/80 hover:text-white text-[11.5px] font-medium cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Column Studio Workspace */}
      <main className="flex-1 min-h-0 flex gap-2.5 sm:gap-3 p-2.5 sm:p-3 overflow-hidden">
        {/* Left: Modular Rendering Engine Selector */}
        <EngineSidebar
          activeEngine={state.activeEngine}
          onSelectEngine={handleSelectEngine}
          className="w-[238px] xl:w-[252px] shrink-0 hidden lg:flex"
        />

        {/* Center: Image Preview Workspace OR Video Preview Workspace */}
        {state.mediaMode === 'video' ? (
          <VideoPreviewWorkspace
            videoAsset={videoAsset}
            viewMode={state.viewMode}
            splitRatio={state.splitRatio}
            backdrop={state.backdrop}
            zoom={zoom}
            isFitZoom={isFitZoom}
            pan={pan}
            isDraggingFile={isDraggingFile}
            isFullscreen={isFullscreen}
            isPlaying={isVideoPlaying}
            isGeneratingSample={isGeneratingSampleVideo}
            currentTimeSec={videoCurrentTimeSec}
            playback={state.videoPlayback}
            stageContainerRef={stageContainerRef}
            outputCanvasRef={videoOutputCanvasRef}
            originalCanvasRef={videoOriginalCanvasRef}
            onImportVideo={openVideoFilePicker}
            onLoadSampleVideo={() => {
              void handleLoadSampleVideo();
            }}
            onSetViewMode={handleSetViewMode}
            onSetSplitRatio={handleSetSplitRatio}
            onCycleBackdrop={handleCycleBackdrop}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onZoomFit={handleZoomFit}
            onWheelZoom={handleWheelZoom}
            onSetZoom={handleSetZoom}
            onSetPan={setPan}
            onToggleFullscreen={handleToggleFullscreen}
            onTogglePlay={handleToggleVideoPlay}
            onSeek={handleSeekVideo}
            onStepFrame={handleStepVideoFrame}
            onUpdatePlayback={handleUpdateVideoPlayback}
            onResetTrim={handleResetVideoTrim}
            onSnapshotPng={handleSnapshotVideoFramePng}
          />
        ) : (
          <PreviewWorkspace
            asset={asset}
            viewMode={state.viewMode}
            splitRatio={state.splitRatio}
            backdrop={state.backdrop}
            zoom={zoom}
            isFitZoom={isFitZoom}
            pan={pan}
            isDraggingFile={isDraggingFile}
            isFullscreen={isFullscreen}
            segmentation={state.segmentation}
            hasMask={hasMask}
            scribbles={scribbles}
            isSegmenting={isSegmenting}
            canUndoMask={canUndoMask}
            canRedoMask={canRedoMask}
            stageContainerRef={stageContainerRef}
            outputCanvasRef={outputCanvasRef}
            originalCanvasRef={originalCanvasRef}
            maskOverlayCanvasRef={maskOverlayCanvasRef}
            onImportImage={openFilePicker}
            onLoadSample={handleLoadSample}
            onSetViewMode={handleSetViewMode}
            onSetSplitRatio={handleSetSplitRatio}
            onCycleBackdrop={handleCycleBackdrop}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onZoomFit={handleZoomFit}
            onWheelZoom={handleWheelZoom}
            onSetZoom={handleSetZoom}
            onSetPan={setPan}
            onToggleFullscreen={handleToggleFullscreen}
            onSetSegmentationTool={handleSetSegmentationTool}
            onToggleMaskOverlay={() =>
              handleUpdateMaskRefinement({ showOverlay: !state.segmentation.refinement.showOverlay })
            }
            onCommitScribbleStroke={handleCommitScribbleStroke}
            onCommitBrushStroke={handleCommitBrushStroke}
            onUndoMask={handleUndoMask}
            onRedoMask={handleRedoMask}
          />
        )}

        {/* Right: Studio Inspector */}
        <InspectorPanel {...sharedInspectorProps} />
      </main>

      {/* Desktop Bottom Status Bar */}
      <BottomStatusBar
        mediaMode={state.mediaMode}
        activeEngine={state.activeEngine}
        structureMode={state.structure.activeMode}
        asset={asset}
        videoAsset={videoAsset}
        renderOutput={renderOutput}
        videoRenderOutput={videoRenderOutput}
        videoCapabilities={videoCapabilities}
        statusText={statusText}
        zoom={zoom}
        isFitZoom={isFitZoom}
        onZoomFit={handleZoomFit}
        onResetAll={handleResetAll}
      />

      {/* Mobile & Tablet Touchscreen Bottom Dock + Slide-Up Controls Sheet */}
      <MobileStudioDock {...sharedInspectorProps} onSelectEngine={handleSelectEngine} />

      {/* Unified PNG / SVG Export Dialog (Image Mode) */}
      <ExportPngModal
        open={exportModalOpen && state.mediaMode === 'image'}
        format={state.exportFormat}
        activeEngine={state.activeEngine}
        pngOptions={state.exportPng}
        svgOptions={state.exportSvg}
        svgStats={svgStats}
        asset={asset}
        renderOutput={renderOutput}
        isExporting={isExporting}
        exportMessage={exportMessage}
        onChangeFormat={handleSetExportFormat}
        onChangePngOptions={handleUpdateExport}
        onChangeSvgOptions={handleUpdateSvgExport}
        onClose={() => setExportModalOpen(false)}
        onDownloadPng={handleRunPngExport}
        onDownloadSvg={handleRunSvgExport}
      />

      {/* Stage 4 — Local Video Export Dialog (Video Mode) */}
      <VideoExportModal
        open={videoExportModalOpen && state.mediaMode === 'video'}
        videoAsset={videoAsset}
        playback={state.videoPlayback}
        options={state.videoExport}
        capabilities={videoCapabilities}
        isExporting={isExportingVideo}
        progress={videoExportProgress}
        result={videoExportResult}
        exportError={videoExportError}
        onChangeOptions={handleUpdateVideoExportOptions}
        onStartExport={() => {
          void handleStartVideoExport();
        }}
        onCancelExport={handleCancelVideoExport}
        onDownloadResult={handleDownloadExportedVideo}
        onResetResult={handleResetVideoExportResult}
        onClose={handleCloseVideoExportModal}
      />

      {/* Curated Studio Presets Drawer (35 Built-in + Custom Saved Presets) */}
      <StudioPresetsDrawer
        open={presetsDrawerOpen}
        activePresetId={activePresetId}
        customPresets={customPresets}
        onApplyPreset={handleApplyPreset}
        onApplyRandomPreset={handleApplyRandomPreset}
        onSaveCurrentPreset={handleSaveCurrentPreset}
        onDeleteCustomPreset={handleDeleteCustomPreset}
        onClose={() => setPresetsDrawerOpen(false)}
      />
    </div>
  );
}
