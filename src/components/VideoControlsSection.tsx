import React from 'react';
import { Camera, Download, Film, Loader2, RefreshCw } from 'lucide-react';
import { formatByteSize } from '../core/exportCore';
import type { PixelStructureMode } from '../core/pixelStructureCore';
import {
  formatDurationCompact,
  type LoadedVideoAsset,
  type TemporalConsistencyConfig,
  type VideoCapabilityReport,
  type VideoLockedPalettes,
  type VideoPlaybackConfig,
  type VideoPreviewScale,
} from '../core/videoCore';
import { StudioSliderRow, StudioToggleRow } from './EngineControlsSection';

export interface VideoControlsSectionProps {
  videoAsset: LoadedVideoAsset | null;
  structureMode: PixelStructureMode;
  temporal: TemporalConsistencyConfig;
  playback: VideoPlaybackConfig;
  capabilities: VideoCapabilityReport | null;
  lockedPalettes: VideoLockedPalettes | null;
  isSamplingPalette: boolean;
  onUpdateTemporal: (patch: Partial<TemporalConsistencyConfig>) => void;
  onUpdatePlayback: (patch: Partial<VideoPlaybackConfig>) => void;
  onResamplePalette: () => void;
  onOpenVideoExport: () => void;
  onSnapshotPng: () => void;
}

const PREVIEW_SCALES: { id: VideoPreviewScale; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: '0.5', label: '0.5×' },
  { id: '0.75', label: '0.75×' },
  { id: '1.0', label: '1.0×' },
];

export const VideoControlsSection: React.FC<VideoControlsSectionProps> = ({
  videoAsset,
  structureMode,
  temporal,
  playback,
  capabilities,
  lockedPalettes,
  isSamplingPalette,
  onUpdateTemporal,
  onUpdatePlayback,
  onResamplePalette,
  onOpenVideoExport,
  onSnapshotPng,
}) => {
  const lockedSwatches = lockedPalettes?.medianCutHex?.slice(0, 8) ?? [];

  return (
    <section
      aria-label="Video Pipeline & Temporal Controls"
      data-testid="video-controls-section"
      className="space-y-4"
    >
      {/* Header + Clip Metadata */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Film className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
            <h3 className="text-[12px] font-semibold text-slate-100 truncate">Video Pipeline</h3>
          </div>
          {capabilities && (
            <span
              data-testid="video-capability-badge"
              className="text-[10px] font-mono-code text-slate-300 bg-white/[0.05] border border-white/[0.09] rounded-md px-1.5 py-0.5 shrink-0"
              title={`Detected local encoder: ${capabilities.summaryLabel}`}
            >
              {capabilities.preferredBackend === 'webcodecs'
                ? 'WebCodecs'
                : capabilities.preferredBackend === 'mediarecorder'
                  ? 'MediaRecorder'
                  : 'Preview Only'}
            </span>
          )}
        </div>

        {videoAsset ? (
          <div
            data-testid="video-metadata-card"
            className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-1.5"
          >
            <div className="text-[11.5px] font-medium text-slate-200 truncate" title={videoAsset.name}>
              {videoAsset.name}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10.5px] font-mono-code text-slate-400 tabular-nums">
              <div className="flex items-center justify-between">
                <span>Resolution</span>
                <span className="text-slate-200">
                  {videoAsset.width}×{videoAsset.height}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Duration</span>
                <span className="text-slate-200">{formatDurationCompact(videoAsset.durationSec)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Frame Rate</span>
                <span className="text-slate-200">~{videoAsset.fps} fps</span>
              </div>
              <div className="flex items-center justify-between">
                <span>File Size</span>
                <span className="text-slate-200">{formatByteSize(videoAsset.fileSizeBytes)}</span>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-[11.5px] text-slate-400 leading-relaxed">
            Full-frame video rendering via Web Worker. Import an MP4, WebM, or MOV clip to configure temporal stability and export.
          </p>
        )}
      </div>

      {/* Temporal Consistency & Flicker Reduction */}
      <div className="space-y-3 pt-1 border-t border-white/[0.07]">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-slate-200">Temporal Consistency</span>
          <span className="text-[10.5px] font-mono-code text-slate-400 tabular-nums">
            {temporal.temporalSmoothing}%
          </span>
        </div>

        <StudioSliderRow
          id="video-temporal-stability"
          label="Temporal Stability"
          valueLabel={`${temporal.temporalSmoothing}%`}
          min={0}
          max={100}
          value={temporal.temporalSmoothing}
          onChange={(temporalSmoothing) => onUpdateTemporal({ temporalSmoothing })}
        />

        <StudioToggleRow
          id="video-stabilize-luminance"
          label="Motion-Aware Smoothing"
          hint="Damps pixel flicker on static regions, snaps on scene cuts"
          checked={temporal.stabilizeLuminance}
          onChange={(stabilizeLuminance) => onUpdateTemporal({ stabilizeLuminance })}
        />

        <StudioToggleRow
          id="video-stabilize-dithering"
          label="Dither Stabilization"
          hint="Reduces boiling on error-diffusion & stochastic engines"
          checked={temporal.stabilizeDithering}
          onChange={(stabilizeDithering) => onUpdateTemporal({ stabilizeDithering })}
        />

        <StudioToggleRow
          id="video-adaptive-grid-lock"
          label="Adaptive Grid Lock"
          hint={
            structureMode === 'adaptive'
              ? 'Reuses prior quadtree splits unless local change exceeds hysteresis'
              : 'Applies when Adaptive Grid mode is active'
          }
          checked={temporal.adaptiveGridLock}
          onChange={(adaptiveGridLock) => onUpdateTemporal({ adaptiveGridLock })}
        />

        {temporal.adaptiveGridLock && (
          <StudioSliderRow
            id="video-grid-hysteresis"
            label="Grid Hysteresis"
            valueLabel={`${temporal.flickerReduction}%`}
            min={0}
            max={100}
            value={temporal.flickerReduction}
            onChange={(flickerReduction) => onUpdateTemporal({ flickerReduction })}
          />
        )}
      </div>

      {/* Keyframe Palette Lock */}
      <div className="space-y-2.5 pt-1 border-t border-white/[0.07]">
        <StudioToggleRow
          id="video-keyframe-palette-lock"
          label="Keyframe Palette Lock"
          hint="Locks extracted Median Cut & EGA 16-of-64 across all frames"
          checked={temporal.lockPalette}
          onChange={(lockPalette) => onUpdateTemporal({ lockPalette })}
        />

        {temporal.lockPalette && videoAsset && (
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">
                {isSamplingPalette
                  ? 'Sampling keyframes…'
                  : lockedPalettes
                    ? `Locked from ${lockedPalettes.sampledFrameCount} keyframes`
                    : 'Not sampled yet'}
              </span>
              <button
                type="button"
                data-testid="video-resample-palette-btn"
                disabled={isSamplingPalette}
                onClick={onResamplePalette}
                className="h-6 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-[10.5px] font-medium text-slate-200 flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-45"
              >
                {isSamplingPalette ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>Re-sample</span>
              </button>
            </div>

            {lockedSwatches.length > 0 && (
              <div className="flex items-center gap-1">
                {lockedSwatches.map((hex, idx) => (
                  <span
                    key={`${hex}-${idx}`}
                    title={hex}
                    className="h-3.5 flex-1 rounded-sm border border-white/15"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview Resolution Scale */}
      <div className="space-y-2 pt-1 border-t border-white/[0.07]">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] text-slate-300">Preview Scale</span>
          <span className="text-[10.5px] text-slate-500">Full res on export</span>
        </div>
        <div className="p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-4 gap-0.5">
          {PREVIEW_SCALES.map((s) => {
            const active = playback.previewScale === s.id;
            return (
              <button
                key={s.id}
                type="button"
                data-testid={`video-preview-scale-${s.id}`}
                onClick={() => onUpdatePlayback({ previewScale: s.id })}
                className={`h-6.5 rounded-lg text-[11px] font-mono-code transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile/Quick Actions inside Video Panel */}
      <div className="flex items-center gap-2 pt-1 border-t border-white/[0.07]">
        <button
          type="button"
          data-testid="video-panel-export-btn"
          disabled={!videoAsset}
          onClick={onOpenVideoExport}
          className="flex-1 h-8 px-3 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Video</span>
        </button>

        <button
          type="button"
          data-testid="video-panel-snapshot-btn"
          disabled={!videoAsset}
          onClick={onSnapshotPng}
          title="Snapshot Current Frame (PNG)"
          aria-label="Snapshot Current Frame PNG"
          className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-35 disabled:pointer-events-none text-slate-200 text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>PNG</span>
        </button>
      </div>
    </section>
  );
};
