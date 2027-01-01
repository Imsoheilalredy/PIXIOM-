import { extractPaletteMedianCut, rgbToHex } from '../colorCore';
import type { ImageBuffer } from '../imageCore/types';
import { selectOptimal16From64Ega } from '../renderingCore/engines/egaEngine';
import type { VideoLockedPalettes } from './types';

function quantizeToEga64Index(r: number, g: number, b: number): number {
  const ri = Math.min(3, Math.floor((Math.max(0, Math.min(255, r)) + 42.5) / 85));
  const gi = Math.min(3, Math.floor((Math.max(0, Math.min(255, g)) + 42.5) / 85));
  const bi = Math.min(3, Math.floor((Math.max(0, Math.min(255, b)) + 42.5) / 85));
  return (ri << 4) | (gi << 2) | bi;
}

/**
 * Pure, deterministic Keyframe Palette Lock extractor:
 * Aggregates representative pixels across multiple video keyframes ONCE so both
 * Median Cut extracted palettes and EGA Optimal 16-of-64 hardware palettes remain
 * 100% consistent across the entire video with zero per-frame palette flicker.
 */
export function buildLockedPalettesFromBuffers(
  frames: readonly ImageBuffer[],
  extractCount = 8
): VideoLockedPalettes {
  if (frames.length === 0) {
    return {
      medianCutHex: null,
      egaOptimalHex: null,
      sampledFrameCount: 0,
    };
  }

  // Cap combined pixel count so extraction finishes in <15ms even on high-res buffers
  const targetSamplesPerFrame = Math.max(256, Math.floor(24_000 / frames.length));
  const sampledBytes: number[] = [];
  const egaHist = new Float64Array(64);

  for (let f = 0; f < frames.length; f++) {
    const buf = frames[f];
    const total = buf.width * buf.height;
    if (total <= 0) continue;
    const step = Math.max(1, Math.floor(total / targetSamplesPerFrame));
    for (let p = 0; p < total; p += step) {
      const idx = p * 4;
      const r = buf.data[idx];
      const g = buf.data[idx + 1];
      const b = buf.data[idx + 2];
      const a = buf.data[idx + 3];
      if (a < 16) continue;
      sampledBytes.push(r, g, b, 255);
      egaHist[quantizeToEga64Index(r, g, b)] += 1;
    }
  }

  const pixelCount = Math.floor(sampledBytes.length / 4);
  if (pixelCount === 0) {
    return {
      medianCutHex: null,
      egaOptimalHex: null,
      sampledFrameCount: frames.length,
    };
  }

  const compositeBuf: ImageBuffer = {
    width: pixelCount,
    height: 1,
    data: new Uint8ClampedArray(sampledBytes),
  };

  const medianCutHex = extractPaletteMedianCut(compositeBuf, Math.max(2, Math.min(32, extractCount)));
  const egaOptimalHex = selectOptimal16From64Ega(egaHist).map(([r, g, b]) => rgbToHex(r, g, b));

  return {
    medianCutHex,
    egaOptimalHex,
    sampledFrameCount: frames.length,
  };
}

function seekVideoOnce(video: HTMLVideoElement, timeSec: number, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || 0) - 0.02), timeSec));
    if (Math.abs(video.currentTime - clamped) < 0.01 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      video.removeEventListener('error', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', finish, { once: true });
    video.addEventListener('error', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

/**
 * Samples representative keyframes evenly across a loaded video clip once
 * and computes locked clip-wide Median Cut & EGA Optimal 16-of-64 palettes.
 */
export async function extractLockedPalettesFromVideo(
  objectUrl: string,
  durationSec: number,
  extractCount = 8,
  sampleCount = 7
): Promise<VideoLockedPalettes> {
  if (typeof document === 'undefined') {
    return { medianCutHex: null, egaOptimalHex: null, sampledFrameCount: 0 };
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  let canvas: HTMLCanvasElement | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Failed to load video for palette sampling.'));
      };
      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onErr);
      };
      if (video.readyState >= 2) {
        resolve();
        return;
      }
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onErr, { once: true });
      video.load();
    });

    const sw = Math.max(16, video.videoWidth || 160);
    const sh = Math.max(16, video.videoHeight || 90);
    const scale = Math.min(1, 160 / Math.max(sw, sh));
    const cw = Math.max(16, Math.round(sw * scale));
    const ch = Math.max(16, Math.round(sh * scale));

    canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { medianCutHex: null, egaOptimalHex: null, sampledFrameCount: 0 };
    }

    const dur = Math.max(0.1, Number.isFinite(video.duration) && video.duration > 0 ? video.duration : durationSec);
    const count = Math.max(1, Math.min(9, Math.round(sampleCount)));
    const buffers: ImageBuffer[] = [];

    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0.5 : (i + 0.5) / count;
      await seekVideoOnce(video, frac * dur);
      ctx.drawImage(video, 0, 0, cw, ch);
      const imgData = ctx.getImageData(0, 0, cw, ch);
      buffers.push({
        width: cw,
        height: ch,
        data: new Uint8ClampedArray(imgData.data),
      });
    }

    return buildLockedPalettesFromBuffers(buffers, extractCount);
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}
