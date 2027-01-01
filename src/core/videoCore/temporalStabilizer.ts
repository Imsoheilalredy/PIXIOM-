import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { EngineConfigMap, EngineId } from '../renderingCore/types';
import type { TemporalConsistencyConfig, VideoLockedPalettes } from './types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Motion-aware adaptive temporal luminance & chroma stabilizer.
 *
 * - Smooths tiny sensor/compression noise flicker on near-static pixels using
 *   a deadband + exponential low-pass filter controlled by `stabilityPct` [0..100].
 * - Immediately relaxes damping on genuine pixel motion or global scene cuts
 *   so fast motion stays crisp with zero ghosting or smearing.
 */
export class TemporalFrameStabilizer {
  private prevRgba: Float32Array | null = null;
  private width = 0;
  private height = 0;

  reset(): void {
    this.prevRgba = null;
    this.width = 0;
    this.height = 0;
  }

  stabilize(source: ImageBuffer, temporal: TemporalConsistencyConfig): ImageBuffer {
    const strength = Math.max(0, Math.min(100, temporal.temporalSmoothing)) / 100;
    if (!temporal.stabilizeLuminance || strength <= 0.005) {
      this.reset();
      return source;
    }

    const { width, height, data } = source;
    const totalPixels = width * height;
    const byteLen = totalPixels * 4;

    if (!this.prevRgba || this.width !== width || this.height !== height) {
      this.prevRgba = new Float32Array(byteLen);
      for (let i = 0; i < byteLen; i++) {
        this.prevRgba[i] = data[i];
      }
      this.width = width;
      this.height = height;
      return source;
    }

    // 1. Fast subsampled global scene-cut detection (resets stabilizer instantly on hard cuts)
    const stride = Math.max(1, Math.floor(totalPixels / 1024));
    let sampleDiffSum = 0;
    let sampleCount = 0;
    for (let p = 0; p < totalPixels; p += stride) {
      const idx = p * 4;
      const dr = Math.abs(data[idx] - this.prevRgba[idx]);
      const dg = Math.abs(data[idx + 1] - this.prevRgba[idx + 1]);
      const db = Math.abs(data[idx + 2] - this.prevRgba[idx + 2]);
      sampleDiffSum += (dr + dg + db) * 0.333333;
      sampleCount++;
    }
    const meanGlobalDiff = sampleCount > 0 ? sampleDiffSum / sampleCount : 0;

    if (meanGlobalDiff > 42) {
      // Scene cut detected — snap cleanly to new frame with zero ghosting
      for (let i = 0; i < byteLen; i++) {
        this.prevRgba[i] = data[i];
      }
      return source;
    }

    // 2. Motion-aware per-pixel hysteresis blending
    //    - deadband: tiny luminance noise below deadband stays heavily damped
    //    - motionCeiling: pixel delta above ceiling snaps immediately to live frame
    const maxHold = 0.86 * strength;
    const deadband = 2 + 10 * strength;
    const motionCeiling = 20 + 44 * strength;
    const out = new Uint8ClampedArray(byteLen);
    const prev = this.prevRgba;

    for (let i = 0; i < byteLen; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      const pr = prev[i];
      const pg = prev[i + 1];
      const pb = prev[i + 2];

      // Perceptual luminance delta + max channel delta
      const curL = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const prevL = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
      const lumaDiff = Math.abs(curL - prevL);
      const chromaDiff = Math.max(Math.abs(r - pr), Math.abs(g - pg), Math.abs(b - pb));
      const delta = Math.max(lumaDiff, chromaDiff * 0.75);

      let hold = 0;
      if (delta <= deadband) {
        hold = maxHold;
      } else if (delta < motionCeiling) {
        const t = (delta - deadband) / Math.max(1e-4, motionCeiling - deadband);
        // Smoothstep falloff so motion transition is clean without banding
        const smooth = 1 - t * t * (3 - 2 * t);
        hold = maxHold * smooth;
      }

      const live = 1 - hold;
      const nr = pr * hold + r * live;
      const ng = pg * hold + g * live;
      const nb = pb * hold + b * live;

      prev[i] = nr;
      prev[i + 1] = ng;
      prev[i + 2] = nb;
      prev[i + 3] = a;

      out[i] = clampByte(nr);
      out[i + 1] = clampByte(ng);
      out[i + 2] = clampByte(nb);
      out[i + 3] = a;
    }

    return { width, height, data: out };
  }
}

/**
 * Applies temporal stability tuning to rendering engine configurations:
 * - Ordered engines (Bayer, Blue Noise) remain 100% locked in fixed screen coordinates.
 * - Error-diffusion & stochastic engines receive deterministic stabilization damping
 *   to reduce frame-to-frame shimmer without blurring spatial edges.
 */
export function stabilizeEngineConfigForVideo<TId extends EngineId>(
  engineId: TId,
  config: EngineConfigMap[TId],
  temporal: TemporalConsistencyConfig
): EngineConfigMap[TId] {
  if (!temporal.stabilizeDithering || temporal.temporalSmoothing <= 0) {
    return config;
  }

  const strength = Math.max(0, Math.min(100, temporal.temporalSmoothing)) / 100;

  if (engineId === 'floyd-steinberg') {
    const c = config as EngineConfigMap['floyd-steinberg'];
    // Serpentine + slight diffusion damping eliminates horizontal scanning shimmer
    const dampedStrength = Math.max(0.35, c.strength * (1 - 0.14 * strength));
    return {
      ...c,
      serpentine: true,
      strength: Number(dampedStrength.toFixed(3)),
    } as EngineConfigMap[TId];
  }

  if (engineId === 'atkinson') {
    const c = config as EngineConfigMap['atkinson'];
    const dampedStrength = Math.max(0.35, c.strength * (1 - 0.14 * strength));
    return {
      ...c,
      strength: Number(dampedStrength.toFixed(3)),
    } as EngineConfigMap[TId];
  }

  if (engineId === 'thermal-print') {
    const c = config as EngineConfigMap['thermal-print'];
    // Damp high-frequency thermal grain slightly so static frames don't boil
    return {
      ...c,
      grain: Math.round(c.grain * (1 - 0.4 * strength)),
    } as EngineConfigMap[TId];
  }

  if (engineId === 'crosshatch') {
    const c = config as EngineConfigMap['crosshatch'];
    return {
      ...c,
      jitter: Math.round(c.jitter * (1 - 0.35 * strength)),
    } as EngineConfigMap[TId];
  }

  // Bayer, Blue Noise, Halftones, Stipple (deterministic cell-seeded), Display Sim, Classic Bitmap:
  // already anchored in fixed screen coordinates.
  return config;
}

/**
 * Resolves effective ColorCoreConfig for Video Mode honoring Keyframe Palette Lock:
 * - When `lockPalette` is ON and Extracted Median Cut palette is active -> uses locked clip palette.
 * - When `lockPalette` is ON and EGA Optimal 16-of-64 is active -> injects locked 16-color EGA table
 *   via paletteLocked so EGA never flickers its 16 registers from frame to frame.
 */
export function resolveVideoColorConfig(
  colorConfig: ColorCoreConfig,
  engineId: EngineId,
  engines: EngineConfigMap,
  lockedPalettes: VideoLockedPalettes | null,
  lockPalette: boolean
): ColorCoreConfig {
  if (!lockPalette || !lockedPalettes) {
    return colorConfig;
  }

  // 1. EGA Optimal 16-of-64: lock the clip-wide 16 EGA registers unless user already locked a custom palette
  if (
    engineId === 'ega' &&
    engines.ega.paletteMode === 'optimal-16-of-64' &&
    !colorConfig.paletteLocked &&
    lockedPalettes.egaOptimalHex &&
    lockedPalettes.egaOptimalHex.length > 0
  ) {
    return {
      ...colorConfig,
      mode: 'palette',
      paletteSource: 'extracted',
      extractedColors: [...lockedPalettes.egaOptimalHex],
      paletteLocked: true,
    };
  }

  // 2. Median Cut extracted palette: reuse the representative clip-wide palette cleanly
  if (
    colorConfig.mode === 'palette' &&
    colorConfig.paletteSource === 'extracted' &&
    lockedPalettes.medianCutHex &&
    lockedPalettes.medianCutHex.length > 0
  ) {
    return {
      ...colorConfig,
      extractedColors: [...lockedPalettes.medianCutHex],
    };
  }

  return colorConfig;
}
