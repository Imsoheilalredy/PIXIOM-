import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Film,
  Grid2X2,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Upload,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatVideoTimestamp,
  type LoadedVideoAsset,
  type VideoPlaybackConfig,
  type VideoPreviewScale,
} from '../core/videoCore';
import type { StageBackdrop, ViewMode } from '../studio/types';
import { PixiomLogo } from './PixiomLogo';

export interface VideoPreviewWorkspaceProps {
  videoAsset: LoadedVideoAsset | null;
  viewMode: ViewMode;
  splitRatio: number;
  backdrop: StageBackdrop;
  zoom: number;
  isFitZoom: boolean;
  pan: { x: number; y: number };
  isDraggingFile: boolean;
  isFullscreen: boolean;
  isPlaying: boolean;
  isGeneratingSample: boolean;
  currentTimeSec: number;
  playback: VideoPlaybackConfig;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  outputCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onImportVideo: () => void;
  onLoadSampleVideo: () => void;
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
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onUpdatePlayback: (patch: Partial<VideoPlaybackConfig>) => void;
  onResetTrim: () => void;
  onSnapshotPng: () => void;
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

const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2];
const PREVIEW_SCALES: VideoPreviewScale[] = ['auto', '0.5', '0.75', '1.0'];

export const VideoPreviewWorkspace: React.FC<VideoPreviewWorkspaceProps> = ({
  videoAsset,
  viewMode,
  splitRatio,
  backdrop,
  zoom,
  isFitZoom,
  pan,
  isDraggingFile,
  isFullscreen,
  isPlaying,
  isGeneratingSample,
  currentTimeSec,
  playback,
  stageContainerRef,
  outputCanvasRef,
  originalCanvasRef,
  onImportVideo,
  onLoadSampleVideo,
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
  onTogglePlay,
  onSeek,
  onStepFrame,
  onUpdatePlayback,
  onResetTrim,
  onSnapshotPng,
}) => {
  const stageSlotRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const [slotSize, setSlotSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [showTrimControls, setShowTrimControls] = useState(false);

  const dragModeRef = useRef<'none' | 'pan' | 'split' | 'pinch'>('none');
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef({
    dist: 1,
    midX: 0,
    midY: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
  });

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
  }, [Boolean(videoAsset), showTrimControls]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!videoAsset) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-preview-ui="true"]')) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unavailable
    }

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchStartRef.current = {
        dist,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        zoom,
        panX: pan.x,
        panY: pan.y,
      };
      dragModeRef.current = 'pinch';
      return;
    }

    if (activePointersRef.current.size > 2) return;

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
    if (dragModeRef.current === 'pinch') {
      if (activePointersRef.current.size < 2) dragModeRef.current = 'none';
    } else {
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
  const cw = Math.max(1, videoAsset?.width ?? 960);
  const ch = Math.max(1, videoAsset?.height ?? 540);
  const hasSlot = slotSize.w > 20 && slotSize.h > 20;
  const fitScale = hasSlot ? Math.min(slotSize.w / cw, slotSize.h / ch) : 1;
  const boxW = hasSlot ? Math.max(64, Math.floor(cw * fitScale)) : cw;
  const boxH = hasSlot ? Math.max(64, Math.floor(ch * fitScale)) : ch;

  const durationSec = Math.max(0.05, videoAsset?.durationSec ?? 0.05);
  const effectiveTrimIn = Math.max(0, Math.min(durationSec - 0.05, playback.trimInSec));
  const effectiveTrimOut =
    playback.trimOutSec > effectiveTrimIn + 0.04
      ? Math.min(durationSec, playback.trimOutSec)
      : durationSec;
  const hasCustomTrim = effectiveTrimIn > 0.05 || effectiveTrimOut < durationSec - 0.05;

  const trimLeftPct = (effectiveTrimIn / durationSec) * 100;
  const trimWidthPct = Math.max(1, ((effectiveTrimOut - effectiveTrimIn) / durationSec) * 100);
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / durationSec) * 100));

  const cyclePlaybackRate = () => {
    const idx = PLAYBACK_RATES.indexOf(playback.playbackRate);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    onUpdatePlayback({ playbackRate: next });
  };

  const cyclePreviewScale = () => {
    const idx = PREVIEW_SCALES.indexOf(playback.previewScale);
    const next = PREVIEW_SCALES[(idx + 1) % PREVIEW_SCALES.length];
    onUpdatePlayback({ previewScale: next });
  };

  return (
    <section
      ref={stageContainerRef}
      data-testid="video-preview-workspace"
      aria-label="Video Preview Workspace"
      onWheel={(e) => {
        if (!videoAsset) return;
        const target = e.target as HTMLElement;
        if (target.closest('[data-preview-ui="true"]')) return;
        e.preventDefault();
        onWheelZoom(e.deltaY);
      }}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden rounded-2xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] flex flex-col select-none touch-none transition-colors duration-200 ${
        videoAsset ? activeBackdrop.stageClass : 'bg-[#060709]'
      } ${videoAsset ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {/* Subtle architectural dot matrix on dark backdrops */}
      {(!videoAsset || backdrop !== 'paper') && (
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {/* Top Floating Preview HUD */}
      {videoAsset && (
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
                  data-testid={`video-view-mode-${mode}`}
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

          {/* Right: Snapshot PNG + Backdrop + Zoom + Fullscreen */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="video-snapshot-btn"
              onClick={onSnapshotPng}
              title="Snapshot Current Frame (PNG)"
              className="h-7 px-2 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-200 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#7DB8FF]" />
              <span className="hidden sm:inline">Snapshot</span>
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onCycleBackdrop}
              title={`Stage Backdrop: ${activeBackdrop.label} (click to cycle)`}
              aria-label={`Stage Backdrop: ${activeBackdrop.label}`}
              className="h-7 px-2 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <Grid2X2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden md:inline">{activeBackdrop.label}</span>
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

      {/* Permanent Canvas Stage */}
      <div
        className={
          videoAsset
            ? 'flex-1 min-h-0 w-full flex items-center justify-center px-3 sm:px-8 pt-13 pb-2 relative'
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
            } shrink-0 ${activeBackdrop.boxClass}`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
              width: `${boxW}px`,
              height: `${boxH}px`,
            }}
          >
            {/* Rendered Pixel Video Output Canvas */}
            <canvas
              ref={outputCanvasRef}
              data-testid="video-output-canvas"
              className="block w-full h-full pixel-canvas"
            />

            {/* Raw Original Video Frame Canvas */}
            <canvas
              ref={originalCanvasRef}
              data-testid="video-original-canvas"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{
                display: viewMode === 'result' ? 'none' : 'block',
                clipPath:
                  viewMode === 'split'
                    ? `inset(0 ${(1 - splitRatio) * 100}% 0 0)`
                    : 'none',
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
          </div>
        </div>
      </div>

      {/* Bottom Docked Video Transport, Scrubber & Optional Trim Range */}
      {videoAsset && (
        <div
          data-preview-ui="true"
          data-testid="video-transport-bar"
          className="relative z-20 shrink-0 px-2.5 sm:px-3 pb-2.5 sm:pb-3 pt-1"
        >
          <div className="glass-floating rounded-xl px-3 py-2 space-y-2">
            {/* Scrubber Track with Highlighted Trim Span */}
            <div className="relative h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden relative">
                {/* Active trim span highlight */}
                <div
                  className="absolute inset-y-0 bg-[#6EA8FE]/35"
                  style={{
                    left: `${trimLeftPct}%`,
                    width: `${trimWidthPct}%`,
                  }}
                />
                {/* Played progress fill */}
                <div
                  className="absolute inset-y-0 left-0 bg-[#6EA8FE]"
                  style={{ width: `${playheadPct}%` }}
                />
              </div>

              <input
                type="range"
                aria-label="Video Timeline Scrubber"
                data-testid="video-scrubber"
                min={0}
                max={durationSec}
                step={0.01}
                value={Math.min(durationSec, Math.max(0, currentTimeSec))}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />

              {/* Visual playhead thumb */}
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -ml-1.5 w-3 h-3 rounded-full bg-white shadow-[0_0_8px_rgba(110,168,254,0.8)] border border-[#6EA8FE]"
                style={{ left: `${playheadPct}%` }}
              />
            </div>

            {/* Optional Trim In / Trim Out Range Sliders */}
            {showTrimControls && (
              <div
                data-testid="video-trim-panel"
                className="rounded-lg bg-white/[0.035] border border-white/[0.08] px-2.5 py-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code">
                    <span className="text-slate-400">Trim In</span>
                    <span className="text-slate-200 tabular-nums">
                      {formatVideoTimestamp(effectiveTrimIn)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Trim In"
                    data-testid="video-trim-in"
                    min={0}
                    max={Math.max(0, effectiveTrimOut - 0.1)}
                    step={0.05}
                    value={effectiveTrimIn}
                    onChange={(e) => {
                      const nextIn = Number(e.target.value);
                      onUpdatePlayback({ trimInSec: nextIn });
                      if (currentTimeSec < nextIn) onSeek(nextIn);
                    }}
                    className="studio-slider w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code">
                    <span className="text-slate-400">Trim Out</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-200 tabular-nums">
                        {formatVideoTimestamp(effectiveTrimOut)}
                      </span>
                      {hasCustomTrim && (
                        <button
                          type="button"
                          onClick={onResetTrim}
                          title="Reset Trim to Full Clip"
                          className="text-[#87BAFF] hover:text-white flex items-center gap-0.5 cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Full</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Trim Out"
                    data-testid="video-trim-out"
                    min={Math.min(durationSec, effectiveTrimIn + 0.1)}
                    max={durationSec}
                    step={0.05}
                    value={effectiveTrimOut}
                    onChange={(e) => {
                      const nextOut = Number(e.target.value);
                      onUpdatePlayback({ trimOutSec: nextOut });
                      if (currentTimeSec > nextOut) onSeek(nextOut);
                    }}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            )}

            {/* Transport Controls Row */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="video-play-btn"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause Video' : 'Play Video'}
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => onStepFrame(-1)}
                  title="Previous Frame"
                  aria-label="Previous Frame"
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onStepFrame(1)}
                  title="Next Frame"
                  aria-label="Next Frame"
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>

                <span
                  data-testid="video-time-readout"
                  className="pl-1.5 text-[11px] font-mono-code text-slate-200 tabular-nums whitespace-nowrap"
                >
                  {formatVideoTimestamp(currentTimeSec)}
                  <span className="text-slate-500"> / {formatVideoTimestamp(durationSec)}</span>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="video-trim-toggle-btn"
                  onClick={() => setShowTrimControls((v) => !v)}
                  title="Toggle Trim In / Out Range"
                  className={`h-8 sm:h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                    showTrimControls || hasCustomTrim
                      ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <Scissors className="w-3 h-3" />
                  <span className="hidden sm:inline">Trim</span>
                </button>

                <button
                  type="button"
                  data-testid="video-loop-btn"
                  onClick={() => onUpdatePlayback({ loop: !playback.loop })}
                  title={playback.loop ? 'Loop On' : 'Loop Off'}
                  aria-label={playback.loop ? 'Loop On' : 'Loop Off'}
                  className={`h-8 w-8 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    playback.loop
                      ? 'bg-[#6EA8FE]/20 text-[#87BAFF] border border-[#6EA8FE]/45'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  data-testid="video-rate-btn"
                  onClick={cyclePlaybackRate}
                  title="Playback Speed (click to cycle)"
                  className="h-8 sm:h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-[11px] font-mono-code text-slate-200 transition-colors cursor-pointer tabular-nums"
                >
                  {playback.playbackRate}×
                </button>

                <button
                  type="button"
                  onClick={cyclePreviewScale}
                  title="Preview Resolution Scale (click to cycle)"
                  className="hidden sm:flex h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-[11px] font-mono-code text-slate-300 hover:text-white items-center transition-colors cursor-pointer"
                >
                  {playback.previewScale === 'auto' ? 'Auto' : `${playback.previewScale}×`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Video Empty State */}
      {!videoAsset && (
        <div
          data-testid="video-empty-state"
          className="relative z-10 flex-1 flex items-center justify-center p-5 sm:p-8"
        >
          <div className="glass-floating w-full max-w-[468px] rounded-2xl p-6 sm:p-8 text-center space-y-6">
            <div className="space-y-3">
              <div className="flex justify-center">
                <PixiomLogo className="h-9 sm:h-10" />
              </div>
              <p className="text-[13.5px] leading-relaxed text-slate-300 max-w-[366px] mx-auto">
                Local algorithmic video processing across all 18 rendering engines with temporal stability, adaptive quadtree hysteresis, and full-length export.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="empty-import-video-btn"
                onClick={onImportVideo}
                className="w-full sm:w-auto h-10 px-5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_6px_22px_rgba(110,168,254,0.28)]"
              >
                <Video className="w-4 h-4" />
                <span>Import Video</span>
              </button>

              <button
                type="button"
                data-testid="sample-video-btn"
                disabled={isGeneratingSample}
                onClick={onLoadSampleVideo}
                className="w-full sm:w-auto h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-slate-100 text-[12.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isGeneratingSample ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#7DB8FF]" />
                ) : (
                  <Film className="w-4 h-4 text-[#7DB8FF]" />
                )}
                <span>{isGeneratingSample ? 'Building Clip…' : 'Load Studio Motion Clip'}</span>
              </button>
            </div>

            <div className="text-[11.5px] text-slate-400 space-y-1">
              <p>Drop MP4, WebM, or MOV anywhere on the stage</p>
              <p className="text-slate-500">
                Processed 100% locally in your browser · full-frame pipeline
              </p>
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
          <div className="text-[15px] font-semibold text-white">Drop video or image to open in PIXIOM</div>
          <div className="text-[12px] text-slate-400">MP4, WebM, MOV · or PNG, JPG, WebP</div>
        </div>
      )}
    </section>
  );
};
