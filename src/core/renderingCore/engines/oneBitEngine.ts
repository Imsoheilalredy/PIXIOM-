import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  resolveBinaryInkPair,
  rgbLuminance255,
} from '../../colorCore';
import type { ColorCoreConfig } from '../../colorCore';
import type { AdaptivePixelGrid, PixelGrid, PixelStructureResult } from '../../pixelStructureCore';
import type {
  OneBitConfig,
  RenderAdaptiveOutput,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderRegularOutput,
  RenderingEngine,
} from '../types';

/**
 * Computes the optimal global binary threshold using Otsu's inter-class variance maximization.
 * Accepts optional per-sample area weights so variable-size adaptive cells weight accurately by area.
 */
export function computeOtsuThreshold(lumaValues: Uint8Array, weights?: Float64Array): number {
  const hist = new Float64Array(256);
  const count = lumaValues.length;
  if (count === 0) return 128;

  let totalWeight = 0;
  for (let i = 0; i < count; i++) {
    const w = weights ? weights[i] : 1;
    hist[lumaValues[i]] += w;
    totalWeight += w;
  }
  if (totalWeight <= 0) return 128;

  let sumAll = 0;
  for (let t = 0; t < 256; t++) {
    sumAll += t * hist[t];
  }

  let sumB = 0;
  let weightB = 0;
  let maxVariance = -1;
  let bestThreshold = 128;

  for (let t = 0; t < 256; t++) {
    weightB += hist[t];
    if (weightB <= 0) continue;

    const weightF = totalWeight - weightB;
    if (weightF <= 0) break;

    sumB += t * hist[t];
    const meanB = sumB / weightB;
    const meanF = (sumAll - sumB) / weightF;
    const diff = meanB - meanF;
    const betweenVariance = weightB * weightF * diff * diff;

    if (betweenVariance > maxVariance) {
      maxVariance = betweenVariance;
      bestThreshold = t;
    }
  }

  return bestThreshold;
}

function renderOneBitRegular(
  grid: PixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: OneBitConfig,
  startMs: number
): RenderRegularOutput {
  const { cols, rows, rgba } = grid;
  const total = cols * rows;
  const out = new Uint8ClampedArray(total * 4);
  const sepR = new Uint8Array(total);
  const sepG = new Uint8Array(total);
  const sepB = new Uint8Array(total);
  const adjustedLuma = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const [sr, sg, sb] = applyChannelSeparation(
      rgba[idx],
      rgba[idx + 1],
      rgba[idx + 2],
      colorConfig.channel,
      colorConfig.mode
    );
    sepR[i] = sr;
    sepG[i] = sg;
    sepB[i] = sb;

    const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
    const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
    const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
    adjustedLuma[i] = Math.round(clamp(rgbLuminance255(r, g, b), 0, 255));
  }

  const activeThreshold = cfg.autoOtsu ? computeOtsuThreshold(adjustedLuma) : cfg.threshold;

  if (colorConfig.mode === 'full' && cfg.rgbChannelMode) {
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const rAdj = adjustChannelTone(sepR[i], cfg.brightness, cfg.contrast);
      const gAdj = adjustChannelTone(sepG[i], cfg.brightness, cfg.contrast);
      const bAdj = adjustChannelTone(sepB[i], cfg.brightness, cfg.contrast);

      out[idx] = rAdj >= activeThreshold !== cfg.invert ? 255 : 0;
      out[idx + 1] = gAdj >= activeThreshold !== cfg.invert ? 255 : 0;
      out[idx + 2] = bAdj >= activeThreshold !== cfg.invert ? 255 : 0;
      out[idx + 3] = rgba[idx + 3];
    }
  } else if (colorConfig.mode === 'full') {
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const isHigh = adjustedLuma[i] >= activeThreshold !== cfg.invert;
      if (isHigh) {
        out[idx] = sepR[i];
        out[idx + 1] = sepG[i];
        out[idx + 2] = sepB[i];
      } else {
        out[idx] = 8;
        out[idx + 1] = 10;
        out[idx + 2] = 14;
      }
      out[idx + 3] = rgba[idx + 3];
    }
  } else {
    const { dark, light } = resolveBinaryInkPair(colorConfig);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const isHigh = adjustedLuma[i] >= activeThreshold !== cfg.invert;
      const ink = isHigh ? light : dark;
      out[idx] = ink[0];
      out[idx + 1] = ink[1];
      out[idx + 2] = ink[2];
      out[idx + 3] = rgba[idx + 3];
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'regular',
    engineId: 'one-bit',
    cols,
    rows,
    rgba: out,
    computedThreshold: activeThreshold,
    renderMs: Math.max(0, endMs - startMs),
  };
}

function renderOneBitAdaptive(
  grid: AdaptivePixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: OneBitConfig,
  startMs: number
): RenderAdaptiveOutput {
  const { cells } = grid;
  const count = cells.length;
  const sepR = new Uint8Array(count);
  const sepG = new Uint8Array(count);
  const sepB = new Uint8Array(count);
  const adjustedLuma = new Uint8Array(count);
  const areaWeights = new Float64Array(count);

  for (let i = 0; i < count; i++) {
    const c = cells[i];
    const [sr, sg, sb] = applyChannelSeparation(
      c.r,
      c.g,
      c.b,
      colorConfig.channel,
      colorConfig.mode
    );
    sepR[i] = sr;
    sepG[i] = sg;
    sepB[i] = sb;

    const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
    const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
    const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
    adjustedLuma[i] = Math.round(clamp(rgbLuminance255(r, g, b), 0, 255));
    areaWeights[i] = c.width * c.height;
  }

  const activeThreshold = cfg.autoOtsu
    ? computeOtsuThreshold(adjustedLuma, areaWeights)
    : cfg.threshold;

  const renderedCells: RenderedAdaptiveCell[] = new Array(count);

  if (colorConfig.mode === 'full' && cfg.rgbChannelMode) {
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const rAdj = adjustChannelTone(sepR[i], cfg.brightness, cfg.contrast);
      const gAdj = adjustChannelTone(sepG[i], cfg.brightness, cfg.contrast);
      const bAdj = adjustChannelTone(sepB[i], cfg.brightness, cfg.contrast);
      renderedCells[i] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        r: rAdj >= activeThreshold !== cfg.invert ? 255 : 0,
        g: gAdj >= activeThreshold !== cfg.invert ? 255 : 0,
        b: bAdj >= activeThreshold !== cfg.invert ? 255 : 0,
        a: c.a,
      };
    }
  } else if (colorConfig.mode === 'full') {
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const isHigh = adjustedLuma[i] >= activeThreshold !== cfg.invert;
      renderedCells[i] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        r: isHigh ? sepR[i] : 8,
        g: isHigh ? sepG[i] : 10,
        b: isHigh ? sepB[i] : 14,
        a: c.a,
      };
    }
  } else {
    const { dark, light } = resolveBinaryInkPair(colorConfig);
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const isHigh = adjustedLuma[i] >= activeThreshold !== cfg.invert;
      const ink = isHigh ? light : dark;
      renderedCells[i] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        r: ink[0],
        g: ink[1],
        b: ink[2],
        a: c.a,
      };
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'adaptive',
    engineId: 'one-bit',
    sourceWidth: grid.sourceWidth,
    sourceHeight: grid.sourceHeight,
    cells: renderedCells,
    cellCount: count,
    showCellBorders: grid.showCellBorders,
    computedThreshold: activeThreshold,
    renderMs: Math.max(0, endMs - startMs),
  };
}

export const oneBitEngine: RenderingEngine<'one-bit'> = {
  id: 'one-bit',
  name: '1-Bit Bitmap',
  shortName: '1-Bit',
  family: 'classic-bitmap',
  familyLabel: 'Classic Bitmap',
  description:
    'Hard-edged binary luminance or per-channel RGB thresholding with optional automatic Otsu calibration.',

  createDefaultConfig(): OneBitConfig {
    return {
      threshold: 128,
      autoOtsu: false,
      invert: false,
      brightness: 0,
      contrast: 12,
      rgbChannelMode: false,
    };
  },

  validateConfig(config: OneBitConfig): OneBitConfig {
    return {
      threshold: Math.round(clamp(config.threshold, 0, 255)),
      autoOtsu: Boolean(config.autoOtsu),
      invert: Boolean(config.invert),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
      rgbChannelMode: Boolean(config.rgbChannelMode),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: OneBitConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    if (structure.kind === 'adaptive') {
      return renderOneBitAdaptive(structure, colorConfig, cfg, startMs);
    }
    return renderOneBitRegular(structure, colorConfig, cfg, startMs);
  },
};
