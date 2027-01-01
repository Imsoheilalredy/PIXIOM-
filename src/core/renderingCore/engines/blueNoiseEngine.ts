import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  hexToRgb,
  lerpRgb,
  quantizeChannel,
  resolveActivePaletteRgb,
  rgbLuminance255,
  type ColorCoreConfig,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  BlueNoiseConfig,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
} from '../types';

export const BLUE_NOISE_TILE_SIZE = 64;
const TILE_PIXELS = BLUE_NOISE_TILE_SIZE * BLUE_NOISE_TILE_SIZE;

let cachedBlueNoiseMask: Float32Array | null = null;

/**
 * Generates a deterministic, seamless tileable 64x64 Blue Noise threshold texture using
 * Ulichney's toroidal Void-and-Cluster algorithm (incremental Gaussian energy field, sigma = 1.5).
 * Returns centered thresholds in [-0.5, +0.5] and caches the texture in memory.
 */
export function getBlueNoiseMask64(): Float32Array {
  if (cachedBlueNoiseMask) return cachedBlueNoiseMask;

  const N = BLUE_NOISE_TILE_SIZE;
  const mask = N - 1;
  const radius = 5;
  const sigma = 1.5;
  const twoSigmaSq = 2 * sigma * sigma;

  // Precompute toroidal Gaussian kernel offsets and weights
  const kDx: number[] = [];
  const kDy: number[] = [];
  const kW: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      const d2 = dx * dx + dy * dy;
      kDx.push(dx);
      kDy.push(dy);
      kW.push(Math.exp(-d2 / twoSigmaSq));
    }
  }
  const kLen = kW.length;

  // Deterministic Mulberry32 PRNG strictly for initial minority seed placement
  let seed = 0x51a7b3c9;
  const nextRand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const binary = new Uint8Array(TILE_PIXELS);
  const energy = new Float32Array(TILE_PIXELS);

  const applyKernel = (idx: number, sign: number) => {
    const x = idx & mask;
    const y = idx >> 6;
    for (let k = 0; k < kLen; k++) {
      const nx = (x + kDx[k]) & mask;
      const ny = (y + kDy[k]) & mask;
      energy[(ny << 6) | nx] += sign * kW[k];
    }
  };

  const setPixel = (idx: number, val: 0 | 1) => {
    if (binary[idx] === val) return;
    binary[idx] = val;
    applyKernel(idx, val === 1 ? 1 : -1);
  };

  const findTightestCluster = (): number => {
    let bestIdx = -1;
    let bestE = -Infinity;
    for (let i = 0; i < TILE_PIXELS; i++) {
      if (binary[i] === 1 && energy[i] > bestE) {
        bestE = energy[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const findLargestVoid = (): number => {
    let bestIdx = -1;
    let bestE = Infinity;
    for (let i = 0; i < TILE_PIXELS; i++) {
      if (binary[i] === 0 && energy[i] < bestE) {
        bestE = energy[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  // Seed ~10% initial minority pixels cleanly distributed on torus
  const initialOnes = Math.floor(TILE_PIXELS * 0.1);
  let placed = 0;
  while (placed < initialOnes) {
    const idx = Math.floor(nextRand() * TILE_PIXELS);
    if (binary[idx] === 0) {
      setPixel(idx, 1);
      placed++;
    }
  }

  // Relax initial seed pattern via void-and-cluster swaps until locally optimal
  for (let iter = 0; iter < 512; iter++) {
    const cluster = findTightestCluster();
    if (cluster < 0) break;
    setPixel(cluster, 0);
    const largestVoid = findLargestVoid();
    if (largestVoid === cluster || largestVoid < 0) {
      setPixel(cluster, 1);
      break;
    }
    setPixel(largestVoid, 1);
  }

  const prototypeBinary = new Uint8Array(binary);
  const prototypeEnergy = new Float32Array(energy);
  const ranks = new Int32Array(TILE_PIXELS);

  // Phase 1: Remove initial minority pixels from tightest cluster down to rank 0
  for (let r = initialOnes - 1; r >= 0; r--) {
    const cluster = findTightestCluster();
    ranks[cluster] = r;
    setPixel(cluster, 0);
  }

  // Restore prototype state for Phase 2 & Phase 3
  binary.set(prototypeBinary);
  energy.set(prototypeEnergy);

  // Phase 2: Insert into largest void from rank initialOnes up to 50% fill
  const halfPixels = TILE_PIXELS >> 1;
  for (let r = initialOnes; r < halfPixels; r++) {
    const largestVoid = findLargestVoid();
    ranks[largestVoid] = r;
    setPixel(largestVoid, 1);
  }

  // Phase 3: Invert energy sense — fill remaining 50% by repeatedly picking tightest cluster of zeros
  // Equivalent to finding zero with minimum zero-energy = maximum one-energy!
  // Wait: tightest cluster of 0s has MINIMUM sum of 1-neighbors (since total kernel sum is constant).
  // So finding the 0 with minimum `energy[i]` IS the tightest cluster of 0s!
  // Wait: Let's check! A 0 surrounded by 0s has FEW 1-neighbors -> LOW `energy[i]` -> that's the largest VOID of 1s = tightest CLUSTER of 0s!
  // And we want to break the tightest cluster of 0s by turning its center into a 1 -> exact same `findLargestVoid()`!
  for (let r = halfPixels; r < TILE_PIXELS; r++) {
    const idx = findLargestVoid();
    ranks[idx] = r;
    setPixel(idx, 1);
  }

  // Normalize ranks [0..4095] to centered threshold offsets in [-0.5, +0.5]
  const normalized = new Float32Array(TILE_PIXELS);
  for (let i = 0; i < TILE_PIXELS; i++) {
    normalized[i] = (ranks[i] + 0.5) / TILE_PIXELS - 0.5;
  }

  cachedBlueNoiseMask = normalized;
  return normalized;
}

export const blueNoiseEngine: RenderingEngine<'blue-noise'> = {
  id: 'blue-noise',
  name: 'Blue Noise',
  shortName: 'Blue Noise',
  family: 'dithering',
  familyLabel: 'Dithering',
  description:
    'Seamless 64×64 Void-and-Cluster Blue Noise mask delivering organic, isotropic grain free of directional worms or grid patterns.',

  createDefaultConfig(): BlueNoiseConfig {
    return {
      strength: 0.85,
      scale: 1,
      bias: 0,
      levels: 2,
      contrast: 6,
    };
  },

  validateConfig(config: BlueNoiseConfig): BlueNoiseConfig {
    return {
      strength: clamp(config.strength, 0, 1.5),
      scale: Math.round(clamp(config.scale, 1, 4)),
      bias: Math.round(clamp(config.bias, -100, 100)),
      levels: Math.round(clamp(config.levels, 2, 8)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: BlueNoiseConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    const tile = getBlueNoiseMask64();
    const mask = BLUE_NOISE_TILE_SIZE - 1;
    const scaleDiv = cfg.scale;

    const isMono = colorConfig.mode === 'monochrome';
    const isPalette = colorConfig.mode === 'palette';
    const darkRgb = isMono ? hexToRgb(colorConfig.monochrome.darkColor) : null;
    const lightRgb = isMono ? hexToRgb(colorConfig.monochrome.lightColor) : null;
    const paletteRgb = isPalette ? resolveActivePaletteRgb(colorConfig) : null;
    const matcher = paletteRgb
      ? createPaletteMatcher(paletteRgb, colorConfig.distanceMetric)
      : null;

    const paletteAmplitude = paletteRgb
      ? clamp(255 / Math.max(1.6, Math.cbrt(paletteRgb.length)), 32, 165)
      : 255 / Math.max(1, cfg.levels - 1);
    const noiseAmplitude = (isPalette ? paletteAmplitude : 255 / Math.max(1, cfg.levels - 1)) * cfg.strength;

    const sampleBlueNoise = (sx: number, sy: number): number => {
      const tx = Math.floor(sx / scaleDiv) & mask;
      const ty = Math.floor(sy / scaleDiv) & mask;
      return tile[(ty << 6) | tx];
    };

    const ditherPixel = (
      rIn: number,
      gIn: number,
      bIn: number,
      sx: number,
      sy: number
    ): RgbTuple => {
      const [sr, sg, sb] = applyChannelSeparation(
        rIn,
        gIn,
        bIn,
        colorConfig.channel,
        colorConfig.mode
      );
      const r = adjustChannelTone(sr, cfg.bias, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.bias, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.bias, cfg.contrast);
      const offset = sampleBlueNoise(sx, sy) * noiseAmplitude;

      if (isMono && darkRgb && lightRgb) {
        const lum = clamp(rgbLuminance255(r, g, b) + offset, 0, 255);
        const q = quantizeChannel(lum, cfg.levels);
        return lerpRgb(darkRgb, lightRgb, q / 255);
      }

      if (matcher) {
        return matcher.match(
          clamp(r + offset, 0, 255),
          clamp(g + offset, 0, 255),
          clamp(b + offset, 0, 255)
        );
      }

      return [
        quantizeChannel(clamp(r + offset, 0, 255), cfg.levels),
        quantizeChannel(clamp(g + offset, 0, 255), cfg.levels),
        quantizeChannel(clamp(b + offset, 0, 255), cfg.levels),
      ];
    };

    if (structure.kind === 'adaptive') {
      const { cells, minCellSize } = structure;
      const coordStep = Math.max(1, minCellSize);
      const rendered: RenderedAdaptiveCell[] = new Array(cells.length);

      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const sx = Math.floor(c.x / coordStep);
        const sy = Math.floor(c.y / coordStep);
        const [r, g, b] = ditherPixel(c.r, c.g, c.b, sx, sy);
        rendered[i] = {
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height,
          r,
          g,
          b,
          a: c.a,
        };
      }

      const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        kind: 'adaptive',
        engineId: this.id,
        sourceWidth: structure.sourceWidth,
        sourceHeight: structure.sourceHeight,
        cells: rendered,
        cellCount: rendered.length,
        showCellBorders: structure.showCellBorders,
        renderMs: Math.max(0, endMs - startMs),
      };
    }

    const { cols, rows, rgba } = structure;
    const out = new Uint8ClampedArray(cols * rows * 4);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = (y * cols + x) * 4;
        const [r, g, b] = ditherPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2], x, y);
        out[idx] = r;
        out[idx + 1] = g;
        out[idx + 2] = b;
        out[idx + 3] = rgba[idx + 3];
      }
    }

    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      kind: 'regular',
      engineId: this.id,
      cols,
      rows,
      rgba: out,
      renderMs: Math.max(0, endMs - startMs),
    };
  },
};
