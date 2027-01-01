import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { formatByteSize } from '../core/exportCore';
import {
  computeVideoBitrateBps,
  computeVideoExportDimensions,
  computeVideoTrimSchedule,
  formatDurationCompact,
  formatVideoTimestamp,
  type LoadedVideoAsset,
  type VideoCapabilityReport,
  type VideoContainerFormat,
  type VideoExportFpsMode,
  type VideoExportOptions,
  type VideoExportProgress,
  type VideoExportQuality,
  type VideoExportResolution,
  type VideoPlaybackConfig,
  type VideoExportResult,
} from '../core/videoCore';

export interface VideoExportModalProps {
  open: boolean;
  videoAsset: LoadedVideoAsset | null;
  playback: VideoPlaybackConfig;
  options: VideoExportOptions;
  capabilities: VideoCapabilityReport | null;
  isExporting: boolean;
  progress: VideoExportProgress | null;
  result: VideoExportResult | null;
  exportError: string | null;
  onChangeOptions: (patch: Partial<VideoExportOptions>) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onDownloadResult: () => void;
  onResetResult: () => void;
  onClose: () => void;
}

const RESOLUTIONS: { id: VideoExportResolution; label: string }[] = [
  { id: 'source', label: 'Source' },
  { id: '1080p', label: '1080p' },
  { id: '720p', label: '720p' },
  { id: '480p', label: '480p' },
];

const FPS_MODES: { id: VideoExportFpsMode; label: string }[] = [
  { id: 'source', label: 'Source' },
  { id: '24', label: '24' },
  { id: '30', label: '30' },
  { id: '60', label: '60' },
];

const QUALITIES: { id: VideoExportQuality; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'high', label: 'High' },
  { id: 'studio', label: 'Studio' },
];

function formatEta(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = Math.ceil(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

export const VideoExportModal: React.FC<VideoExportModalProps> = ({
  open,
  videoAsset,
  playback,
  options,
  capabilities,
  isExporting,
  progress,
  result,
  exportError,
  onChangeOptions,
  onStartExport,
  onCancelExport,
  onDownloadResult,
  onResetResult,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isExporting, onClose]);

  if (!open || !videoAsset) return null;

  const dims = computeVideoExportDimensions(videoAsset.width, videoAsset.height, options.resolution);
  const schedule = computeVideoTrimSchedule(
    videoAsset.durationSec,
    playback.trimInSec,
    playback.trimOutSec,
    options.useTrimRange,
    videoAsset.fps,
    options.fpsMode
  );
  const bitrateBps = computeVideoBitrateBps(dims.width, dims.height, schedule.fps, options.quality);
  const audioAvailable = Boolean(videoAsset.hasAudio && capabilities?.supportsAudioMuxing);
  const audioDisabledTooltip = !videoAsset.hasAudio
    ? 'Source video has no audio track'
    : capabilities?.audioReason || 'Original audio muxing is unavailable in this browser';

  const hasCustomTrim =
    playback.trimInSec > 0.05 ||
    (playback.trimOutSec > 0.05 && playback.trimOutSec < videoAsset.durationSec - 0.05);

  const unsupported = capabilities?.preferredBackend === 'unsupported';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/68 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-export-title"
        data-testid="video-export-modal"
        className="glass-floating w-full max-w-[490px] rounded-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#6EA8FE]/15 border border-[#6EA8FE]/30 flex items-center justify-center text-[#87BAFF] shrink-0">
              <Film className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="video-export-title" className="text-[14.5px] font-semibold text-white leading-tight">
                Export Video
              </h3>
              <p className="text-[11.5px] text-slate-400 truncate">
                {capabilities ? capabilities.summaryLabel : 'Detecting local encoder…'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Close video export modal"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Completed Export State: Inline Replay Preview + Download */}
          {result ? (
            <div data-testid="video-export-complete" className="space-y-4">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 px-3.5 py-2.5 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div
                    data-testid="video-export-filename"
                    className="text-[12.5px] font-semibold text-white truncate"
                  >
                    {result.filename}
                  </div>
                  <div className="text-[11px] font-mono-code text-emerald-200/80 tabular-nums">
                    {result.width}×{result.height} · {result.fps} fps ·{' '}
                    {formatDurationCompact(result.durationSec)} ·{' '}
                    {formatByteSize(result.fileSizeBytes)} · {result.container.toUpperCase()}
                  </div>
                </div>
              </div>

              {/* Quick Replay Preview before dismissing */}
              <div className="rounded-xl overflow-hidden bg-black border border-white/[0.1]">
                <video
                  data-testid="video-export-replay"
                  src={result.objectUrl}
                  controls
                  loop
                  playsInline
                  className="w-full max-h-[240px] object-contain bg-black"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Backend: <strong className="text-slate-200">{result.backend}</strong>
                </span>
                <span>
                  {result.frameCount.toLocaleString()} frames ·{' '}
                  {result.audioIncluded ? 'Audio included' : 'Video track'}
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Output Summary Card */}
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3 grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[10.5px] text-slate-400">Output</div>
                  <div
                    data-testid="video-export-dims-readout"
                    className="text-[12.5px] font-mono-code font-semibold text-white tabular-nums mt-0.5"
                  >
                    {dims.width}×{dims.height}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-400">Duration</div>
                  <div
                    data-testid="video-export-duration-readout"
                    className="text-[12.5px] font-mono-code font-semibold text-white tabular-nums mt-0.5"
                  >
                    {formatDurationCompact(schedule.durationSec)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-400">Frames / Rate</div>
                  <div className="text-[12.5px] font-mono-code font-semibold text-white tabular-nums mt-0.5">
                    {schedule.frameCount} · {schedule.fps}fps
                  </div>
                </div>
              </div>

              {/* Resolution */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-300">Resolution</span>
                  <span className="text-[11px] font-mono-code text-slate-400 tabular-nums">
                    {(bitrateBps / 1_000_000).toFixed(1)} Mbps target
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {RESOLUTIONS.map((r) => {
                    const active = options.resolution === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        data-testid={`video-export-res-${r.id}`}
                        disabled={isExporting}
                        onClick={() => onChangeOptions({ resolution: r.id })}
                        className={`h-8 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                            : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Frame Rate */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-medium text-slate-300">Frame Rate (FPS)</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {FPS_MODES.map((f) => {
                    const active = options.fpsMode === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        data-testid={`video-export-fps-${f.id}`}
                        disabled={isExporting}
                        onClick={() => onChangeOptions({ fpsMode: f.id })}
                        className={`h-8 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                            : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                        }`}
                      >
                        {f.label === 'Source' ? `Match (${videoAsset.fps})` : `${f.label} fps`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality & Container Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-[12px] font-medium text-slate-300">Quality</span>
                  <div className="grid grid-cols-3 gap-1">
                    {QUALITIES.map((q) => {
                      const active = options.quality === q.id;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          data-testid={`video-export-quality-${q.id}`}
                          disabled={isExporting}
                          onClick={() => onChangeOptions({ quality: q.id })}
                          className={`h-8 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                              : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                          }`}
                        >
                          {q.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[12px] font-medium text-slate-300">Container</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'mp4', label: 'MP4' },
                        { id: 'webm', label: 'WebM' },
                      ] as { id: 'auto' | VideoContainerFormat; label: string }[]
                    ).map((c) => {
                      const active = options.containerPreference === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          data-testid={`video-export-container-${c.id}`}
                          disabled={isExporting}
                          onClick={() => onChangeOptions({ containerPreference: c.id })}
                          className={`h-8 rounded-lg text-[11.5px] font-mono-code transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                              : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                          }`}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Clip Range Selector (Full Duration by default — zero 10s cap!) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-300">Export Range</span>
                  <span className="text-[11px] font-mono-code text-slate-400 tabular-nums">
                    {formatVideoTimestamp(schedule.startSec)} → {formatVideoTimestamp(schedule.endSec)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="video-export-range-full"
                    disabled={isExporting}
                    onClick={() => onChangeOptions({ useTrimRange: false })}
                    className={`h-8 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                      !options.useTrimRange
                        ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                        : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                    }`}
                  >
                    Full Clip ({formatDurationCompact(videoAsset.durationSec)})
                  </button>
                  <button
                    type="button"
                    data-testid="video-export-range-trim"
                    disabled={isExporting || !hasCustomTrim}
                    title={hasCustomTrim ? 'Export selected Trim In → Trim Out span' : 'Set Trim In / Out on the player timeline first'}
                    onClick={() => onChangeOptions({ useTrimRange: true })}
                    className={`h-8 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      options.useTrimRange && hasCustomTrim
                        ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                        : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                    }`}
                  >
                    Trim Range
                  </button>
                </div>
              </div>

              {/* Keep Original Audio Toggle (gracefully disabled with tooltip when unavailable) */}
              <div
                className="flex items-center justify-between gap-3 pt-1"
                title={audioAvailable ? 'Preserve source audio track in exported video' : audioDisabledTooltip}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {audioAvailable && options.keepAudio ? (
                    <Volume2 className="w-4 h-4 text-[#7DB8FF] shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <label
                      htmlFor="video-export-keep-audio"
                      className={`text-[12px] font-medium block ${
                        audioAvailable ? 'text-slate-200 cursor-pointer' : 'text-slate-500'
                      }`}
                    >
                      Keep Original Audio
                    </label>
                    <p className="text-[10.5px] text-slate-400 truncate">
                      {audioAvailable ? 'Muxes decoded source audio track' : audioDisabledTooltip}
                    </p>
                  </div>
                </div>
                <button
                  id="video-export-keep-audio"
                  type="button"
                  role="switch"
                  aria-checked={audioAvailable && options.keepAudio}
                  disabled={isExporting || !audioAvailable}
                  onClick={() => onChangeOptions({ keepAudio: !options.keepAudio })}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                    audioAvailable ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'
                  } ${
                    audioAvailable && options.keepAudio
                      ? 'bg-[#6EA8FE] border-[#87BAFF]'
                      : 'bg-white/[0.08] border-white/[0.14]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      audioAvailable && options.keepAudio ? 'translate-x-[18px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Unsupported Encoder Notice */}
              {unsupported && (
                <div className="rounded-xl px-3 py-2.5 bg-amber-500/10 border border-amber-400/25 flex items-start gap-2 text-[11.5px] text-amber-200/95">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    This browser does not expose WebCodecs or MediaRecorder video encoding. Use Snapshot PNG to save rendered frames.
                  </span>
                </div>
              )}

              {/* Live Export Progress Panel */}
              {isExporting && progress && (
                <div
                  data-testid="video-export-progress"
                  className="rounded-xl bg-white/[0.04] border border-[#6EA8FE]/30 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-white flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7DB8FF]" />
                      <span>{progress.detail}</span>
                    </span>
                    <span className="font-mono-code font-semibold text-[#87BAFF] tabular-nums">
                      {Math.round(progress.percent)}%
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#6EA8FE] transition-all duration-150"
                      style={{ width: `${Math.min(100, Math.max(2, progress.percent))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10.5px] font-mono-code text-slate-400 tabular-nums">
                    <span>
                      Frame {progress.currentFrame} / {progress.totalFrames}
                    </span>
                    <span>
                      Elapsed {(progress.elapsedMs / 1000).toFixed(1)}s · ETA {formatEta(progress.etaMs)}
                    </span>
                  </div>
                </div>
              )}

              {/* Error Banner */}
              {exportError && !isExporting && (
                <div
                  role="alert"
                  className="rounded-xl px-3 py-2.5 bg-rose-500/12 border border-rose-400/30 flex items-start gap-2 text-[11.5px] text-rose-200"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{exportError}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] flex items-center justify-between gap-2 bg-white/[0.02] shrink-0">
          {isExporting ? (
            <>
              <span className="text-[11px] text-slate-400">Encoding locally…</span>
              <button
                type="button"
                data-testid="cancel-video-export-btn"
                onClick={onCancelExport}
                className="h-8 px-3.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[12px] font-semibold transition-colors cursor-pointer"
              >
                Cancel Export
              </button>
            </>
          ) : result ? (
            <>
              <button
                type="button"
                onClick={onResetResult}
                className="h-8 px-3 rounded-lg text-[12px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Export Another
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3 rounded-lg text-[12px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  data-testid="download-exported-video-btn"
                  onClick={onDownloadResult}
                  className="h-8 px-4 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-[0_2px_12px_rgba(110,168,254,0.28)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .{result.container}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="start-video-export-btn"
                disabled={unsupported}
                onClick={onStartExport}
                className="h-8 px-4 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:opacity-45 disabled:cursor-not-allowed text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-[0_2px_12px_rgba(110,168,254,0.28)]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Start Video Export</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
