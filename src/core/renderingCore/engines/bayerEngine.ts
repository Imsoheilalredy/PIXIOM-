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
  BayerConfig,
  BayerMatrixSize,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
} from '../types';

const bayerMatrixCache = new Map<BayerMatrixSize, Float32Array>();

/**
 * Recursively constructs a genuine N x N Bayer threshold matrix normalized to [-0.5, +0.5].
 * M_2 = [[0, 2], [3, 1]]
 * M_{2n} = [[4*M_n, 4*M_n + 2], [4*M_n + 3, 4*M_n + 1]]
 */
export function buildBayerMatrix(size: BayerMatrixSize): Float32Array {
  const cached = bayerMatrixCache.get(size);
  if (cached) return cached;

  let m: number[][] = [
    [0, 2],
    [3, 1],
  ];

  while (m.length < size) {
    const prevN = m.length;
    const nextN = prevN * 2;
    const next: number[][] = Array.from({ length: nextN }, () => new Array(nextN).fill(0));
    for (let y = 0; y < prevN; y++) {
      for (let x = 0; x < prevN; x++) {
        const base = 4 * m[y][x];
        next[y][x] = base;
        next[y][x + prevN] = base + 2;
        next[y + prevN][x] = base + 3;
        next[y + prevN][x + prevN] = base + 1;
      }
    }
    m = next;
  }

  const total = size * size;
  const normalized = new Float32Array(total);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      normalized[y * size + x] = (m[y][x] + 0.5) / total - 0.5;
    }
  }

  bayerMatrixCache.set(size, normalized);
  return normalized;
}

export const bayerEngine: RenderingEngine<'bayer'> = {
  id: 'bayer',
  name: 'Bayer Ordered',
  shortName: 'Bayer',
  family: 'dithering',
  familyLabel: 'Dithering',
  description:
    'Recursive Bayer threshold matrix ordered dithering (2×2 to 16×16) producing structured cross-hatch retro halftone textures.',

  createDefaultConfig(): BayerConfig {
    return {
      matrixSize: 4,
      spread: 0.78,
      levels: 2,
      brightness: 0,
      contrast: 8,
    };
  },

  validateConfig(config: BayerConfig): BayerConfig {
    const validSize: BayerMatrixSize =
      config.matrixSize === 2 ||
      config.matrixSize === 4 ||
      config.matrixSize === 8 ||
      config.matrixSize === 16
        ? config.matrixSize
        : 4;
    return {
      matrixSize: validSize,
      spread: clamp(config.spread, 0, 1.5),
      levels: Math.round(clamp(config.levels, 2, 8)),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: BayerConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    const n = cfg.matrixSize;
    const mask = n - 1; // n is always a power of two (2, 4, 8, 16)
    const matrix = buildBayerMatrix(n);

    const isMono = colorConfig.mode === 'monochrome';
    const isPalette = colorConfig.mode === 'palette';
    const darkRgb = isMono ? hexToRgb(colorConfig.monochrome.darkColor) : null;
    const lightRgb = isMono ? hexToRgb(colorConfig.monochrome.lightColor) : null;
    const paletteRgb = isPalette ? resolveActivePaletteRgb(colorConfig) : null;
    const matcher = paletteRgb
      ? createPaletteMatcher(paletteRgb, colorConfig.distanceMetric)
      : null;

    // Step amplitude scales cleanly with quantization interval or palette density
    const paletteAmplitude = paletteRgb
      ? clamp(255 / Math.max(1.6, Math.cbrt(paletteRgb.length)), 32, 165)
      : 255 / Math.max(1, cfg.levels - 1);
    const stepAmplitude = (isPalette ? paletteAmplitude : 255 / Math.max(1, cfg.levels - 1)) * cfg.spread;

    const ditherPixel = (
      rIn: number,
      gIn: number,
      bIn: number,
      bx: number,
      by: number
    ): RgbTuple => {
      const [sr, sg, sb] = applyChannelSeparation(
        rIn,
        gIn,
        bIn,
        colorConfig.channel,
        colorConfig.mode
      );
      const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
      const offset = matrix[(by & mask) * n + (bx & mask)] * stepAmplitude;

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
        // Sample Bayer lattice cleanly from cell's spatial grid coordinates
        const bx = Math.floor(c.x / coordStep);
        const by = Math.floor(c.y / coordStep);
        const [r, g, b] = ditherPixel(c.r, c.g, c.b, bx, by);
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
