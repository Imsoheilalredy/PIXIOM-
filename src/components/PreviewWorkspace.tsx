import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  Eye,
  EyeOff,
  Grid2X2,
  Hand,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Redo2,
  SlidersHorizontal,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { STUDIO_SAMPLES, type LoadedImageAsset, type SampleImageId } from '../core/imageCore';
import type {
  CanvasInteractionTool,
  MaskStrokePoint,
  ScribbleStroke,
  SegmentationStudioConfig,
} from '../core/segmentationCore';
import type { StageBackdrop, ViewMode } from '../studio/types';
import { PixiomLogo } from './PixiomLogo';

export interface PreviewWorkspaceProps {
  asset: LoadedImageAsset | null;
  viewMode: ViewMode;
  splitRatio: number;
  backdrop: StageBackdrop;
  zoom: number;
  isFitZoom: boolean;
  pan: { x: number; y: number };
  isDraggingFile: boolean;
  isFullscreen: boolean;
  segmentation: SegmentationStudioConfig;
  hasMask: boolean;
  scribbles: readonly ScribbleStroke[];
  isSegmenting: boolean;
  canUndoMask: boolean;
  canRedoMask: boolean;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  outputCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onImportImage: () => void;
  onLoadSample: (id: SampleImageId) => void;
  onSetViewMode: (mode: ViewMode) => void;
  onSetSplitRatio: (ratio: number) => void;
  onCycleBackdrop: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onWheelZoom: (deltaY: number) => void;
  onSetZoom: (zoom: number) => void;
  onSetPan: (pan: { x: number; y: number }) => void;
  onToggleFullscreen: () => void;
  onSetSegmentationTool: (tool: CanvasInteractionTool) => void;
  onToggleMaskOverlay: () => void;
  onCommitScribbleStroke: (kind: 'fg' | 'bg', points: MaskStrokePoint[], radius: number) => void;
  onCommitBrushStroke: (
    mode: 'add' | 'erase',
    points: MaskStrokePoint[],
    radius: number,
    hardness: number
  ) => void;
  onUndoMask: () => void;
  onRedoMask: () => void;
}

const BACKDROP_META: Record<StageBackdrop, { label: string; stageClass: string; boxClass: string }> = {
  void: {
    label: 'Void',
    stageClass: 'bg-[#060709]',
    boxClass: 'bg-[#050608]',
  },
  graphite: {
    label: 'Graphite',
    stageClass: 'bg-[#14171D]',
    boxClass: 'bg-[#181C24]',
  },
  paper: {
    label: 'Paper',
    stageClass: 'bg-[#DCD9D0]',
    boxClass: 'bg-[#ECEAE3]',
  },
  checker: {
    label: 'Alpha',
    stageClass: 'bg-[#0B0D12]',
    boxClass: 'checker-stage',
  },
};

interface ActiveStrokeState {
  pointerId: number;
  tool: Exclude<CanvasInteractionTool, 'pan'>;
  points: MaskStrokePoint[];
  pointerType: string;
}

function drawPolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly MaskStrokePoint[],
  radius: number,
  color: string,
  outlineColor?: string
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (outlineColor) {
    ctx.strokeStyle = outlineColor;
    ctx.fillStyle = outlineColor;
    ctx.lineWidth = Math.max(2, radius * 2 + 2);
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, radius + 1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
    }
  }

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, radius * 2);
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export const PreviewWorkspace: React.FC<PreviewWorkspaceProps> = ({
  asset,
  viewMode,
  splitRatio,
  backdrop,
  zoom,
  isFitZoom,
  pan,
  isDraggingFile,
  isFullscreen,
  segmentation,
  hasMask,
  scribbles,
  isSegmenting,
  canUndoMask,
  canRedoMask,
  stageContainerRef,
  outputCanvasRef,
  originalCanvasRef,
  maskOverlayCanvasRef,
  onImportImage,
  onLoadSample,
  onSetViewMode,
  onSetSplitRatio,
  onCycleBackdrop,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onWheelZoom,
  onSetZoom,
  onSetPan,
  onToggleFullscreen,
  onSetSegmentationTool,
  onToggleMaskOverlay,
  onCommitScribbleStroke,
  onCommitBrushStroke,
  onUndoMask,
  onRedoMask,
}) => {
  const stageSlotRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const strokeOverlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const [slotSize, setSlotSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [hoverImgPt, setHoverImgPt] = useState<MaskStrokePoint | null>(null);

  const dragModeRef = useRef<'none' | 'pan' | 'split' | 'pinch' | 'draw'>('none');
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const activeStrokeRef = useRef<ActiveStrokeState | null>(null);
  const pinchStartRef = useRef({
    dist: 1,
    midX: 0,
    midY: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
  });

  const isDrawingToolActive =
    Boolean(asset) &&
    segmentation.enabled &&
    segmentation.activeTool !== 'pan' &&
    ((segmentation.workflow === 'assisted' &&
      (segmentation.activeTool === 'scribble-fg' || segmentation.activeTool === 'scribble-bg')) ||
      (segmentation.workflow === 'manual' &&
        (segmentation.activeTool === 'brush-add' || segmentation.activeTool === 'brush-erase')));

  const clientToImagePoint = useCallback(
    (clientX: number, clientY: number): MaskStrokePoint | null => {
      if (!asset || !canvasBoxRef.current) return null;
      const rect = canvasBoxRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      return {
        x: Math.max(0, Math.min(asset.workingWidth, nx * asset.workingWidth)),
        y: Math.max(0, Math.min(asset.workingHeight, ny * asset.workingHeight)),
      };
    },
    [asset]
  );

  // Redraw stroke overlay (committed assisted scribbles + active drag stroke + desktop brush cursor)
  const redrawStrokeOverlay = useCallback(
    (cursorPt: MaskStrokePoint | null) => {
      const canvas = strokeOverlayCanvasRef.current;
      if (!canvas || !asset) return;
      if (canvas.width !== asset.workingWidth) canvas.width = asset.workingWidth;
      if (canvas.height !== asset.workingHeight) canvas.height = asset.workingHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!segmentation.enabled) return;

      // 1. Committed Assisted FG/BG scribbles (visible while drawing/refining in Assisted workflow; hidden when Pan is active for clean inspection)
      if (
        segmentation.workflow === 'assisted' &&
        segmentation.activeTool !== 'pan' &&
        scribbles.length > 0
      ) {
        for (let i = 0; i < scribbles.length; i++) {
          const s = scribbles[i];
          drawPolyline(
            ctx,
            s.points,
            s.radius,
            s.kind === 'fg' ? 'rgba(52, 211, 153, 0.85)' : 'rgba(251, 113, 133, 0.85)',
            'rgba(7, 11, 19, 0.6)'
          );
        }
      }

      // 2. Active live stroke while dragging
      const live = activeStrokeRef.current;
      if (live && live.points.length > 0) {
        const radius = Math.max(2, segmentation.brushSize * 0.5);
        const strokeColor =
          live.tool === 'scribble-fg'
            ? 'rgba(52, 211, 153, 0.9)'
            : live.tool === 'scribble-bg'
              ? 'rgba(251, 113, 133, 0.9)'
              : live.tool === 'brush-add'
                ? 'rgba(110, 168, 254, 0.65)'
                : 'rgba(251, 113, 133, 0.65)';
        drawPolyline(ctx, live.points, radius, strokeColor, 'rgba(7, 11, 19, 0.45)');
      }

      // 3. Desktop hover brush cursor circle
      if (cursorPt && isDrawingToolActive) {
        const radius = Math.max(2, segmentation.brushSize * 0.5);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cursorPt.x, cursorPt.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.lineWidth = Math.max(2, asset.workingWidth / 280);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cursorPt.x, cursorPt.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          segmentation.activeTool === 'scribble-fg'
            ? '#34D399'
            : segmentation.activeTool === 'scribble-bg' ||
                segmentation.activeTool === 'brush-erase'
              ? '#FB7185'
              : '#6EA8FE';
        ctx.lineWidth = Math.max(1.25, asset.workingWidth / 420);
        ctx.stroke();
        ctx.restore();
      }
    },
    [asset, segmentation, scribbles, isDrawingToolActive]
  );

  useEffect(() => {
    redrawStrokeOverlay(hoverImgPt);
  }, [redrawStrokeOverlay, hoverImgPt]);

  useEffect(() => {
    const el = stageSlotRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setSlotSize({ w: Math.max(0, rect.width), h: Math.max(0, rect.height) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [Boolean(asset)]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!asset) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-preview-ui="true"]')) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    // Two-finger pinch-to-zoom & pan ALWAYS wins (and cancels any pending touch stroke cleanly!)
    if (activePointersRef.current.size === 2) {
      if (activeStrokeRef.current) {
        activeStrokeRef.current = null;
        redrawStrokeOverlay(null);
      }
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchStartRef.current = {
        dist,
        midX,
        midY,
        zoom,
        panX: pan.x,
        panY: pan.y,
      };
      dragModeRef.current = 'pinch';
      return;
    }

    if (activePointersRef.current.size > 2) return;

    // Middle-click always pans even when a brush tool is active
    const forcePan = e.button === 1;

    if (
      !forcePan &&
      isDrawingToolActive &&
      (e.pointerType === 'touch' || e.pointerType === 'pen' || e.button === 0)
    ) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (pt) {
        dragModeRef.current = 'draw';
        activeStrokeRef.current = {
          pointerId: e.pointerId,
          tool: segmentation.activeTool as Exclude<CanvasInteractionTool, 'pan'>,
          points: [pt],
          pointerType: e.pointerType,
        };
        redrawStrokeOverlay(e.pointerType === 'mouse' ? pt : null);
        return;
      }
    }

    if (e.pointerType === 'touch' || e.pointerType === 'pen' || e.button === 0 || e.button === 1) {
      dragModeRef.current = 'pan';
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (e.pointerType === 'mouse' && isDrawingToolActive && dragModeRef.current !== 'pan') {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      setHoverImgPt(pt);
    }

    if (dragModeRef.current === 'pinch' && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const scaleRatio = dist / Math.max(1, pinchStartRef.current.dist);
      onSetZoom(pinchStartRef.current.zoom * scaleRatio);
      onSetPan({
        x: pinchStartRef.current.panX + (midX - pinchStartRef.current.midX),
        y: pinchStartRef.current.panY + (midY - pinchStartRef.current.midY),
      });
      return;
    }

    if (
      dragModeRef.current === 'draw' &&
      activeStrokeRef.current &&
      activeStrokeRef.current.pointerId === e.pointerId
    ) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (pt) {
        const pts = activeStrokeRef.current.points;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
          pts.push(pt);
          redrawStrokeOverlay(e.pointerType === 'mouse' ? pt : null);
        }
      }
      return;
    }

    if (dragModeRef.current === 'pan') {
      onSetPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
      });
    } else if (dragModeRef.current === 'split' && canvasBoxRef.current) {
      const rect = canvasBoxRef.current.getBoundingClientRect();
      const ratio = Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
      onSetSplitRatio(ratio);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);

    if (
      dragModeRef.current === 'draw' &&
      activeStrokeRef.current &&
      activeStrokeRef.current.pointerId === e.pointerId
    ) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      dragModeRef.current = 'none';
      const radius = Math.max(2, segmentation.brushSize * 0.5);

      if (finished.tool === 'scribble-fg' || finished.tool === 'scribble-bg') {
        onCommitScribbleStroke(
          finished.tool === 'scribble-fg' ? 'fg' : 'bg',
          finished.points,
          radius
        );
      } else {
        onCommitBrushStroke(
          finished.tool === 'brush-add' ? 'add' : 'erase',
          finished.points,
          radius,
          segmentation.brushHardness
        );
      }
      redrawStrokeOverlay(e.pointerType === 'mouse' ? hoverImgPt : null);
    } else if (dragModeRef.current === 'pinch') {
      if (activePointersRef.current.size < 2) {
        dragModeRef.current = 'none';
      }
    } else {
      dragModeRef.current = 'none';
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleStagePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activeStrokeRef.current?.pointerId === e.pointerId) {
      activeStrokeRef.current = null;
      redrawStrokeOverlay(null);
    }
    if (activePointersRef.current.size === 0) {
      dragModeRef.current = 'none';
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragModeRef.current = 'split';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSplitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragModeRef.current !== 'split' || !canvasBoxRef.current) return;
    e.stopPropagation();
    const rect = canvasBoxRef.current.getBoundingClientRect();
    const ratio = Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSetSplitRatio(ratio);
  };

  const handleSplitPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragModeRef.current = 'none';
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const activeBackdrop = BACKDROP_META[backdrop];
  const forceCheckerBackdrop =
    segmentation.enabled && hasMask && segmentation.background.mode === 'transparent';
  const cw = Math.max(1, asset?.workingWidth ?? 960);
  const ch = Math.max(1, asset?.workingHeight ?? 720);
  const hasSlot = slotSize.w > 20 && slotSize.h > 20;
  const fitScale = hasSlot ? Math.min(slotSize.w / cw, slotSize.h / ch) : 1;
  const boxW = hasSlot ? Math.max(64, Math.floor(cw * fitScale)) : cw;
  const boxH = hasSlot ? Math.max(64, Math.floor(ch * fitScale)) : ch;

  return (
    <section
      ref={stageContainerRef}
      data-testid="central-preview"
      aria-label="Preview Workspace"
      onWheel={(e) => {
        if (!asset) return;
        e.preventDefault();
        onWheelZoom(e.deltaY);
      }}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerCancel}
      onPointerLeave={() => {
        if (hoverImgPt) setHoverImgPt(null);
      }}
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden rounded-2xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] flex flex-col select-none touch-none transition-colors duration-200 ${
        asset ? activeBackdrop.stageClass : 'bg-[#060709]'
      } ${
        asset
          ? isDrawingToolActive
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
          : ''
      }`}
    >
      {/* Subtle architectural dot matrix on dark backdrops */}
      {(!asset || backdrop !== 'paper') && (
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {/* Floating Top Preview HUD */}
      {asset && (
        <div
          data-preview-ui="true"
          className="absolute top-2.5 sm:top-3 inset-x-2.5 sm:inset-x-3 z-20 flex items-center justify-between gap-1.5 sm:gap-2 pointer-events-none"
        >
          {/* Left: Result / Original / Compare segmented toggle */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            {(['result', 'original', 'split'] as ViewMode[]).map((mode) => {
              const active = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`view-mode-${mode}`}
                  onClick={() => onSetViewMode(mode)}
                  className={`h-7 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.15] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {mode === 'result' ? 'Result' : mode === 'original' ? 'Original' : 'Compare'}
                </button>
              );
            })}
          </div>

          {/* Right: Backdrop + Zoom + Fullscreen */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="backdrop-cycle-btn"
              onClick={onCycleBackdrop}
              title={`Stage Backdrop: ${activeBackdrop.label} (click to cycle)`}
              className="h-7 px-2 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <Grid2X2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">{activeBackdrop.label}</span>
            </button>

            <div className="hidden sm:block w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom Out (−)"
              aria-label="Zoom Out"
              className="hidden sm:flex h-7 w-7 rounded-lg items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="zoom-fit-btn"
              onClick={onZoomFit}
              title="Fit to Screen (0)"
              className="h-7 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-[11.5px] font-mono-code text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer min-w-[34px] sm:min-w-[44px]"
            >
              {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </button>

            <button
              type="button"
              onClick={onZoomIn}
              title="Zoom In (+)"
              aria-label="Zoom In"
              className="hidden sm:flex h-7 w-7 rounded-lg items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Permanent Canvas Stage (keeps canvas refs mounted cleanly) */}
      <div
        className={
          asset
            ? `flex-1 min-h-0 w-full flex items-center justify-center px-3 sm:px-8 pt-13 ${
                segmentation.enabled ? 'pb-14 sm:pb-16' : 'pb-4 sm:pb-6'
              } relative`
            : 'absolute inset-0 opacity-0 pointer-events-none flex items-center justify-center'
        }
      >
        <div
          ref={stageSlotRef}
          className="w-full h-full flex items-center justify-center min-w-0 min-h-0"
        >
          <div
            ref={canvasBoxRef}
            data-canvas-box="true"
            className={`relative rounded-lg overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.58)] ring-1 ${
              backdrop === 'paper' ? 'ring-black/15' : 'ring-white/[0.1]'
            } transition-shadow shrink-0 ${
              forceCheckerBackdrop ? 'checker-stage' : activeBackdrop.boxClass
            }`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
              width: `${boxW}px`,
              height: `${boxH}px`,
            }}
          >
            {/* Rendered Pixel Output Canvas */}
            <canvas
              ref={outputCanvasRef}
              data-testid="output-canvas"
              className="block w-full h-full pixel-canvas"
            />

            {/* Untouched Original Buffer Canvas */}
            <canvas
              ref={originalCanvasRef}
              data-testid="original-canvas"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{
                display: viewMode === 'result' ? 'none' : 'block',
                clipPath:
                  viewMode === 'split'
                    ? `inset(0 ${(1 - splitRatio) * 100}% 0 0)`
                    : 'none',
              }}
            />

            {/* Rubylith Red Mask Overlay Canvas */}
            <canvas
              ref={maskOverlayCanvasRef}
              data-testid="mask-overlay-canvas"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{
                display:
                  segmentation.enabled && hasMask && segmentation.refinement.showOverlay
                    ? 'block'
                    : 'none',
              }}
            />

            {/* Live Assisted Scribbles & Manual Brush Overlay Canvas */}
            <canvas
              ref={strokeOverlayCanvasRef}
              data-testid="stroke-overlay-canvas"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{
                display: segmentation.enabled ? 'block' : 'none',
              }}
            />

            {/* Interactive Split Compare Handle */}
            {viewMode === 'split' && (
              <div
                data-preview-ui="true"
                onPointerDown={handleSplitPointerDown}
                onPointerMove={handleSplitPointerMove}
                onPointerUp={handleSplitPointerUp}
                style={{ left: `${splitRatio * 100}%` }}
                className="absolute inset-y-0 -ml-3 w-6 z-20 cursor-col-resize touch-none flex items-center justify-center group"
              >
                <div className="w-px h-full bg-white/80 shadow-[0_0_8px_rgba(0,0,0,0.85)]" />
                <div className="absolute w-7 h-7 rounded-full glass-floating flex items-center justify-center text-white border border-white/30 group-hover:scale-105 transition-transform">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </div>
              </div>
            )}

            {viewMode === 'split' && (
              <>
                <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                  Original
                </span>
                <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                  Rendered
                </span>
              </>
            )}

            {/* Non-blocking Web Worker computation badge */}
            {isSegmenting && (
              <div className="pointer-events-none absolute inset-0 bg-black/35 backdrop-blur-[1px] flex items-center justify-center z-20">
                <div className="glass-floating rounded-xl px-3.5 py-2 flex items-center gap-2 text-[12px] font-medium text-white">
                  <Loader2 className="w-4 h-4 animate-spin text-[#6EA8FE]" />
                  <span>Computing subject mask…</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Bottom Subject Canvas Toolbar (active when Subject Separation is ON) */}
      {asset && segmentation.enabled && (
        <div
          data-preview-ui="true"
          data-testid="canvas-subject-toolbar"
          className="absolute bottom-2.5 sm:bottom-3 inset-x-2.5 z-20 flex items-center justify-center pointer-events-none"
        >
          <div className="glass-floating pointer-events-auto rounded-xl p-1 flex items-center gap-1 max-w-full overflow-x-auto">
            {segmentation.workflow === 'assisted' && (
              <>
                <button
                  type="button"
                  data-testid="stage-tool-scribble-fg"
                  onClick={() => onSetSegmentationTool('scribble-fg')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    segmentation.activeTool === 'scribble-fg'
                      ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/50'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Subject</span>
                </button>
                <button
                  type="button"
                  data-testid="stage-tool-scribble-bg"
                  onClick={() => onSetSegmentationTool('scribble-bg')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    segmentation.activeTool === 'scribble-bg'
                      ? 'bg-rose-500/25 text-rose-100 border border-rose-400/50'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <span>Exclude</span>
                </button>
              </>
            )}

            {segmentation.workflow === 'manual' && (
              <>
                <button
                  type="button"
                  data-testid="stage-tool-brush-add"
                  onClick={() => onSetSegmentationTool('brush-add')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    segmentation.activeTool === 'brush-add'
                      ? 'bg-[#6EA8FE]/25 text-white border border-[#6EA8FE]/50'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" />
                  <span>Paint</span>
                </button>
                <button
                  type="button"
                  data-testid="stage-tool-brush-erase"
                  onClick={() => onSetSegmentationTool('brush-erase')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    segmentation.activeTool === 'brush-erase'
                      ? 'bg-rose-500/25 text-rose-100 border border-rose-400/50'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Erase</span>
                </button>
              </>
            )}

            {(segmentation.workflow === 'assisted' || segmentation.workflow === 'manual') && (
              <button
                type="button"
                data-testid="stage-tool-pan"
                onClick={() => onSetSegmentationTool('pan')}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  segmentation.activeTool === 'pan'
                    ? 'bg-white/[0.15] text-white border border-white/25'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pan</span>
              </button>
            )}

            {hasMask && (
              <>
                {(segmentation.workflow === 'assisted' || segmentation.workflow === 'manual') && (
                  <div className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />
                )}

                <button
                  type="button"
                  data-testid="stage-overlay-toggle"
                  onClick={onToggleMaskOverlay}
                  title="Toggle Mask Overlay"
                  className={`h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    segmentation.refinement.showOverlay
                      ? 'bg-rose-500/20 text-rose-100 border border-rose-400/45'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  {segmentation.refinement.showOverlay ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span>Overlay</span>
                </button>

                <div className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />

                <button
                  type="button"
                  disabled={!canUndoMask}
                  onClick={onUndoMask}
                  title="Undo Mask"
                  aria-label="Undo Mask"
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedoMask}
                  onClick={onRedoMask}
                  title="Redo Mask"
                  aria-label="Redo Mask"
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Editorial Empty State */}
      {!asset && (
        <div
          data-testid="empty-state"
          className="relative z-10 flex-1 flex items-center justify-center p-5 sm:p-8"
        >
          <div className="glass-floating w-full max-w-[468px] rounded-2xl p-6 sm:p-8 text-center space-y-6">
            <div className="space-y-3">
              <div className="flex justify-center">
                <PixiomLogo className="h-9 sm:h-10" />
              </div>
              <p className="text-[13.5px] leading-relaxed text-slate-300 max-w-[356px] mx-auto">
                Algorithmic pixel image and rendering studio. Import an image to build crisp bitmap grids, limited palettes, and dithered reconstructions locally in your browser.
              </p>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                data-testid="empty-import-image-btn"
                onClick={onImportImage}
                className="h-10 px-6 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_6px_22px_rgba(110,168,254,0.28)]"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Import Image</span>
              </button>
            </div>

            <div className="text-[11.5px] text-slate-400 space-y-0.5">
              <p>Drop PNG, JPG, WebP, GIF, BMP, or SVG anywhere on the canvas</p>
              <p className="text-slate-500">or press Ctrl+V to paste directly from clipboard</p>
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="text-[11.5px] text-slate-400">Or load a studio test plate</div>
              <div className="grid grid-cols-3 gap-2">
                {STUDIO_SAMPLES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    data-testid={`sample-${sample.id}-btn`}
                    onClick={() => onLoadSample(sample.id)}
                    className="px-2.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-left transition-colors cursor-pointer"
                  >
                    <div className="text-[12px] font-medium text-slate-100 truncate">
                      {sample.label}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                      {sample.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-3 z-30 rounded-xl bg-[#0C121D]/88 backdrop-blur-md border-2 border-dashed border-[#6EA8FE]/75 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-[#6EA8FE]/15 border border-[#6EA8FE]/40 flex items-center justify-center text-[#87BAFF]">
            <Upload className="w-6 h-6" />
          </div>
          <div className="text-[15px] font-semibold text-white">Drop image to open in PIXIOM</div>
          <div className="text-[12px] text-slate-400">PNG, JPG, WebP, GIF, BMP, SVG</div>
        </div>
      )}
    </section>
  );
};
