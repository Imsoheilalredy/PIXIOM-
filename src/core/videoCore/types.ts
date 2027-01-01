import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { PixelStructureConfig } from '../pixelStructureCore/types';

/**
 * Stage 4 — Video Core architectural contracts.
 * CRITICAL RULE: Subject segmentation (segmentationCore) is strictly IMAGE-ONLY
 * and MUST NEVER be invoked in Video Mode.
 */

export type StudioMediaMode = 'image' | 'video';

export type VideoPreviewScale = 'auto' | '0.5' | '0.75' | '1.0';

export type VideoExportResolution = 'source' | '1080p' | '720p' | '480p';

export type VideoExportFpsMode = 'source' | '24' | '30' | '60';

export type VideoExportQuality = 'standard' | 'high' | 'studio';

export type VideoContainerFormat = 'mp4' | 'webm';

export type VideoEncodingBackend = 'webcodecs' | 'mediarecorder' | 'unsupported';

export interface VideoAssetMetadata {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly fps: number;
}

export interface LoadedVideoAsset extends VideoAssetMetadata {
  readonly objectUrl: string;
  readonly file: File | Blob;
  readonly fileSizeBytes: number;
  readonly mimeType: string;
  readonly hasAudio: boolean;
}

export interface VideoFrameBuffer {
  readonly frameIndex: number;
  readonly timestampUs: number;
  readonly buffer: ImageBuffer;
}

export interface TemporalConsistencyConfig {
  stabilizeLuminance: boolean;
  /** Temporal stability strength [0..100] */
  temporalSmoothing: number;
  /** Keyframe Palette Lock for Median Cut & EGA 16-of-64 */
  lockPalette: boolean;
  /** Adaptive Grid split-decision hysteresis [0..100] */
  flickerReduction: number;
  /** Reuse previous-frame quadtree splits unless local variance/edge delta exceeds hysteresis */
  adaptiveGridLock: boolean;
  /** Apply deterministic stabilization to error-diffusion & stochastic engines */
  stabilizeDithering: boolean;
}

export interface VideoPlaybackConfig {
  loop: boolean;
  playbackRate: number;
  previewScale: VideoPreviewScale;
  trimInSec: number;
  trimOutSec: number;
}

export interface VideoExportOptions {
  resolution: VideoExportResolution;
  fpsMode: VideoExportFpsMode;
  quality: VideoExportQuality;
  keepAudio: boolean;
  useTrimRange: boolean;
  containerPreference: 'auto' | VideoContainerFormat;
}

export interface VideoCapabilityReport {
  readonly supportsWebCodecs: boolean;
  readonly supportsOffscreenCanvas: boolean;
  readonly supportsMediaRecorder: boolean;
  readonly preferredBackend: VideoEncodingBackend;
  readonly webCodecsVideoCodec: string | null;
  readonly webCodecsContainer: VideoContainerFormat | null;
  readonly webCodecsMuxerCodec: 'avc' | 'vp9' | 'vp8' | null;
  readonly mediaRecorderMimeType: string | null;
  readonly mediaRecorderContainer: VideoContainerFormat | null;
  readonly supportsAudioMuxing: boolean;
  readonly audioReason: string;
  readonly summaryLabel: string;
}

export interface VideoLockedPalettes {
  readonly medianCutHex: readonly string[] | null;
  readonly egaOptimalHex: readonly string[] | null;
  readonly sampledFrameCount: number;
}

export interface VideoExportProgress {
  readonly phase: 'preparing' | 'rendering' | 'muxing' | 'finalizing';
  readonly percent: number;
  readonly currentFrame: number;
  readonly totalFrames: number;
  readonly elapsedMs: number;
  readonly etaMs: number | null;
  readonly detail: string;
}

export interface VideoExportResult {
  readonly blob: Blob;
  readonly objectUrl: string;
  readonly filename: string;
  readonly container: VideoContainerFormat;
  readonly mimeType: string;
  readonly backend: VideoEncodingBackend;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly durationSec: number;
  readonly frameCount: number;
  readonly fileSizeBytes: number;
  readonly audioIncluded: boolean;
}

export interface VideoTrimSchedule {
  readonly startSec: number;
  readonly endSec: number;
  readonly durationSec: number;
  readonly fps: number;
  readonly frameCount: number;
  readonly frameDurationSec: number;
}

export interface VideoPipelineContract {
  readonly supportsWebCodecs: boolean;
  processFrame(
    frame: VideoFrameBuffer,
    structure: PixelStructureConfig,
    color: ColorCoreConfig,
    temporal: TemporalConsistencyConfig
  ): ImageBuffer;
}
