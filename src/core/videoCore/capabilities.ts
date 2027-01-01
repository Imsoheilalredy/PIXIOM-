import type { EngineId } from '../renderingCore/types';
import type {
  StudioMediaMode,
  VideoCapabilityReport,
  VideoContainerFormat,
  VideoExportFpsMode,
  VideoExportQuality,
  VideoExportResolution,
  VideoPreviewScale,
  VideoTrimSchedule,
} from './types';

export const SUPPORTED_VIDEO_MIME_PREFIXES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
] as const;

const SUPPORTED_VIDEO_EXTS = /\.(mp4|m4v|webm|mov|mkv|ogv)$/i;

/**
 * Architectural invariant: Subject segmentation (segmentationCore) is strictly IMAGE-ONLY.
 * Always returns false in Video Mode.
 */
export function isSegmentationAllowedForMediaMode(mode: StudioMediaMode): boolean {
  return mode === 'image';
}

export interface VideoFileValidationResult {
  readonly valid: boolean;
  readonly error?: string;
  readonly warning?: string;
}

export function validateVideoFile(file: File): VideoFileValidationResult {
  const type = (file.type || '').toLowerCase();
  const hasMimeMatch =
    type.startsWith('video/') ||
    SUPPORTED_VIDEO_MIME_PREFIXES.some((prefix) => type.startsWith(prefix));
  const hasExtMatch = SUPPORTED_VIDEO_EXTS.test(file.name);

  if (!hasMimeMatch && !hasExtMatch) {
    return {
      valid: false,
      error: `Unsupported video format "${file.name}". Please import MP4, WebM, or MOV video files.`,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected video file is empty.' };
  }

  if (file.size > 500 * 1024 * 1024) {
    return {
      valid: true,
      warning: 'Large video (>500 MB) — preview scaling is automatically enabled for smooth local playback.',
    };
  }

  return { valid: true };
}

/**
 * Strictly maps a real negotiated container/MIME string to its true file extension.
 * NEVER writes WebM bytes into an .mp4 filename or vice versa.
 */
export function resolveContainerFromMime(mimeType: string): VideoContainerFormat {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('avc1') || lower.includes('h264')) {
    return 'mp4';
  }
  return 'webm';
}

export function resolveMimeForContainer(container: VideoContainerFormat): string {
  return container === 'mp4' ? 'video/mp4' : 'video/webm';
}

export function buildVideoExportFilename(
  engineId: EngineId,
  container: VideoContainerFormat,
  now: Date = new Date()
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const ext = container === 'mp4' ? 'mp4' : 'webm';
  return `pixiom-export-${engineId}-${stamp}.${ext}`;
}

/**
 * Ensures even dimensions required by H.264/VP9 video encoders while preserving exact aspect ratio.
 */
export function computeVideoExportDimensions(
  sourceWidth: number,
  sourceHeight: number,
  resolution: VideoExportResolution
): { width: number; height: number } {
  const sw = Math.max(16, Math.round(sourceWidth));
  const sh = Math.max(16, Math.round(sourceHeight));
  const maxDim =
    resolution === '1080p'
      ? 1920
      : resolution === '720p'
        ? 1280
        : resolution === '480p'
          ? 854
          : Math.max(sw, sh);

  const longEdge = Math.max(sw, sh);
  const scale = longEdge > maxDim ? maxDim / longEdge : 1;

  // Video codecs (especially AVC/H.264) require even width & height
  const even = (v: number) => Math.max(16, Math.round(v / 2) * 2);
  return {
    width: even(sw * scale),
    height: even(sh * scale),
  };
}

/**
 * Computes preview working buffer dimensions based on user Preview Scale setting
 * (keeping mobile real-time preview silky smooth without mutating export dimensions).
 */
export function computeVideoPreviewDimensions(
  sourceWidth: number,
  sourceHeight: number,
  previewScale: VideoPreviewScale,
  isCompactViewport = false
): { width: number; height: number; effectiveScale: number } {
  const sw = Math.max(16, Math.round(sourceWidth));
  const sh = Math.max(16, Math.round(sourceHeight));

  let scale = 1;
  if (previewScale === 'auto') {
    const targetMax = isCompactViewport ? 540 : 720;
    const longEdge = Math.max(sw, sh);
    scale = longEdge > targetMax ? targetMax / longEdge : 1;
  } else {
    scale = Number(previewScale) || 1;
  }

  const even = (v: number) => Math.max(16, Math.round(v / 2) * 2);
  return {
    width: even(sw * scale),
    height: even(sh * scale),
    effectiveScale: scale,
  };
}

/**
 * Computes deterministic frame schedule for full video duration or user Trim In -> Trim Out.
 * Strictly has NO 10-second truncation cap — faithfully schedules 15s, 30s, 60s+ clips.
 */
export function computeVideoTrimSchedule(
  totalDurationSec: number,
  trimInSec: number,
  trimOutSec: number,
  useTrimRange: boolean,
  sourceFps: number,
  fpsMode: VideoExportFpsMode
): VideoTrimSchedule {
  const safeTotal = Math.max(0.05, Number.isFinite(totalDurationSec) ? totalDurationSec : 0.05);
  const startSec = useTrimRange
    ? Math.max(0, Math.min(safeTotal - 0.04, Number.isFinite(trimInSec) ? trimInSec : 0))
    : 0;
  const endSec = useTrimRange
    ? Math.max(startSec + 0.04, Math.min(safeTotal, Number.isFinite(trimOutSec) ? trimOutSec : safeTotal))
    : safeTotal;

  const durationSec = Math.max(0.04, endSec - startSec);
  const rawFps =
    fpsMode === 'source'
      ? Math.max(12, Math.min(60, Math.round(sourceFps || 30)))
      : Number(fpsMode);
  const fps = Math.max(12, Math.min(60, rawFps));
  const frameCount = Math.max(1, Math.round(durationSec * fps));

  return {
    startSec,
    endSec,
    durationSec,
    fps,
    frameCount,
    frameDurationSec: 1 / fps,
  };
}

/**
 * Calculates target video bitrate in bits/second scaled by resolution, FPS, and quality tier.
 */
export function computeVideoBitrateBps(
  width: number,
  height: number,
  fps: number,
  quality: VideoExportQuality
): number {
  const pixels = Math.max(1, width * height);
  const fpsScale = Math.max(0.65, fps / 30);
  // Crisp pixel/dithered video benefits from higher bits-per-pixel to avoid block ringing
  const bppFactor = quality === 'studio' ? 0.34 : quality === 'high' ? 0.21 : 0.12;
  const raw = Math.round(pixels * 30 * fpsScale * bppFactor);
  return Math.max(1_200_000, Math.min(35_000_000, raw));
}

export function formatVideoTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const totalSec = Math.max(0, seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec - Math.floor(totalSec)) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatDurationCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

/**
 * Probes MediaRecorder MIME candidates strictly in order of playback compatibility.
 */
export function detectBestMediaRecorderMime(
  preference: 'auto' | VideoContainerFormat = 'auto'
): { mimeType: string; container: VideoContainerFormat } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }

  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  const ordered =
    preference === 'webm'
      ? [...webmCandidates, ...mp4Candidates]
      : [...mp4Candidates, ...webmCandidates];

  for (const mime of ordered) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return {
          mimeType: mime,
          container: resolveContainerFromMime(mime),
        };
      }
    } catch {
      // ignore unsupported query
    }
  }
  return null;
}

/**
 * Dynamically inspects browser encoding & canvas capabilities (WebCodecs vs MediaRecorder fallback).
 */
export async function detectVideoCapabilities(): Promise<VideoCapabilityReport> {
  const supportsOffscreenCanvas = typeof OffscreenCanvas !== 'undefined';
  const hasWebCodecsGlobal =
    typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

  let webCodecsVideoCodec: string | null = null;
  let webCodecsContainer: VideoContainerFormat | null = null;
  let webCodecsMuxerCodec: 'avc' | 'vp9' | 'vp8' | null = null;

  if (hasWebCodecsGlobal && typeof VideoEncoder.isConfigSupported === 'function') {
    const probes: {
      codec: string;
      container: VideoContainerFormat;
      muxerCodec: 'avc' | 'vp9' | 'vp8';
    }[] = [
      { codec: 'avc1.640028', container: 'mp4', muxerCodec: 'avc' },
      { codec: 'avc1.4D0028', container: 'mp4', muxerCodec: 'avc' },
      { codec: 'avc1.42001F', container: 'mp4', muxerCodec: 'avc' },
      { codec: 'vp09.00.10.08', container: 'webm', muxerCodec: 'vp9' },
      { codec: 'vp8', container: 'webm', muxerCodec: 'vp8' },
    ];

    for (const candidate of probes) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: candidate.codec,
          width: 640,
          height: 360,
          bitrate: 2_500_000,
          framerate: 30,
        });
        if (res.supported) {
          webCodecsVideoCodec = candidate.codec;
          webCodecsContainer = candidate.container;
          webCodecsMuxerCodec = candidate.muxerCodec;
          break;
        }
      } catch {
        // continue probing
      }
    }
  }

  const mrProbe = detectBestMediaRecorderMime('auto');
  const supportsWebCodecs = Boolean(webCodecsVideoCodec && webCodecsContainer);
  const supportsMediaRecorder = Boolean(mrProbe);

  const preferredBackend = supportsWebCodecs
    ? 'webcodecs'
    : supportsMediaRecorder
      ? 'mediarecorder'
      : 'unsupported';

  // Audio capture in deterministic offline WebCodecs requires AudioEncoder; in MediaRecorder it works via captureStream
  let supportsAudioEncoder = false;
  if (supportsWebCodecs && typeof AudioEncoder !== 'undefined' && typeof AudioEncoder.isConfigSupported === 'function') {
    try {
      const audioCodec = webCodecsContainer === 'mp4' ? 'mp4a.40.2' : 'opus';
      const aRes = await AudioEncoder.isConfigSupported({
        codec: audioCodec,
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 128_000,
      });
      supportsAudioEncoder = Boolean(aRes.supported);
    } catch {
      supportsAudioEncoder = false;
    }
  }

  const supportsAudioMuxing = supportsWebCodecs ? supportsAudioEncoder : supportsMediaRecorder;
  const audioReason = supportsAudioMuxing
    ? 'Preserves source clip audio track when present'
    : 'Browser audio encoder unavailable for offline muxing';

  const summaryLabel = supportsWebCodecs
    ? `WebCodecs (${webCodecsContainer?.toUpperCase()})`
    : supportsMediaRecorder
      ? `MediaRecorder (${mrProbe?.container.toUpperCase()})`
      : 'Preview Only';

  return {
    supportsWebCodecs,
    supportsOffscreenCanvas,
    supportsMediaRecorder,
    preferredBackend,
    webCodecsVideoCodec,
    webCodecsContainer,
    webCodecsMuxerCodec,
    mediaRecorderMimeType: mrProbe?.mimeType ?? null,
    mediaRecorderContainer: mrProbe?.container ?? null,
    supportsAudioMuxing,
    audioReason,
    summaryLabel,
  };
}
