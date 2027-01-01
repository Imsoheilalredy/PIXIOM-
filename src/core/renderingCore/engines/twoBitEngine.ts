import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  hexToRgb,
  lerpRgb,
  resolveActivePaletteHex,
  rgbLuminance255,
  type ColorCoreConfig,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
  TwoBitConfig,
} from '../types';

/**
 * Resolves 4 luminance-ordered RGB tones for 2-Bit (4-level) quantization.
 * - Palette mode: selects 4 evenly spaced luminance steps from the active built-in, extracted, or custom palette.
 * - Monochrome mode: interpolates 4 even tones from darkColor to lightColor.
 */
function resolveFourLevelRamp(colorConfig: ColorCoreConfig): [RgbTuple, RgbTuple, RgbTuple, RgbTuple] {
  if (colorConfig.mode === 'palette') {
    const paletteHex = resolveActivePaletteHex(colorConfig);
    const sorted = paletteHex
      .map(hexToRgb)
      .sort((a, b) => rgbLuminance255(a[0], a[1], a[2]) - rgbLuminance255(b[0], b[1], b[2]));
    const last = sorted.length - 1;
    if (sorted.length >= 4) {
      return [
        sorted[0],
        sorted[Math.round(last / 3)],
        sorted[Math.round((last * 2) / 3)],
        sorted[last],
      ];
    }
    const dark = sorted[0] ?? [15, 56, 15];
    const light = sorted[last] ?? [155, 188, 15];
    return [dark, lerpRgb(dark, light, 1 / 3), lerpRgb(dark, light, 2 / 3), light];
  }

  const dark = hexToRgb(colorConfig.monochrome.darkColor);
  const light = hexToRgb(colorConfig.monochrome.lightColor);
  return [dark, lerpRgb(dark, light, 1 / 3), lerpRgb(dark, light, 2 / 3), light];
}

function quantizeTwoBitScalar(normVal: number, gamma: number, spread: number, invert: boolean): 0 | 1 | 2 | 3 {
  const corrected = Math.pow(clamp(normVal, 0, 1), 1 / gamma);
  const v = invert ? 1 - corrected : corrected;
  const t1 = clamp(0.5 - 0.25 * spread, 0.04, 0.46);
  const t2 = 0.5;
  const t3 = clamp(0.5 + 0.25 * spread, 0.54, 0.96);

  if (v < t1) return 0;
  if (v < t2) return 1;
  if (v < t3) return 2;
  return 3;
}

const CHANNEL_2BIT_VALUES = [0, 85, 170, 255] as const;

export const twoBitEngine: RenderingEngine<'2bit'> = {
  id: '2bit',
  name: '2-Bit Bitmap',
  shortName: '2-Bit',
  family: 'classic-bitmap',
  familyLabel: 'Classic Bitmap',
  description:
    '4-level tonal quantization with non-linear gamma transfer and adjustable decision threshold spread.',

  createDefaultConfig(): TwoBitConfig {
    return {
      gamma: 1.0,
      spread: 1.0,
      brightness: 0,
      contrast: 10,
      invert: false,
    };
  },

  validateConfig(config: TwoBitConfig): TwoBitConfig {
    return {
      gamma: clamp(config.gamma, 0.4, 2.4),
      spread: clamp(config.spread, 0.25, 1.6),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
      invert: Boolean(config.invert),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: TwoBitConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    const isFullColor = colorConfig.mode === 'full';
    const ramp = isFullColor ? null : resolveFourLevelRamp(colorConfig);

    const mapPixel = (rIn: number, gIn: number, bIn: number): RgbTuple => {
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

      if (isFullColor || !ramp) {
        const rq = CHANNEL_2BIT_VALUES[quantizeTwoBitScalar(r / 255, cfg.gamma, cfg.spread, cfg.invert)];
        const gq = CHANNEL_2BIT_VALUES[quantizeTwoBitScalar(g / 255, cfg.gamma, cfg.spread, cfg.invert)];
        const bq = CHANNEL_2BIT_VALUES[quantizeTwoBitScalar(b / 255, cfg.gamma, cfg.spread, cfg.invert)];
        return [rq, gq, bq];
      }

      const lum = rgbLuminance255(r, g, b) / 255;
      const level = quantizeTwoBitScalar(lum, cfg.gamma, cfg.spread, cfg.invert);
      return ramp[level];
    };

    if (structure.kind === 'adaptive') {
      const { cells } = structure;
      const rendered: RenderedAdaptiveCell[] = new Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const [r, g, b] = mapPixel(c.r, c.g, c.b);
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
    const total = cols * rows;
    const out = new Uint8ClampedArray(total * 4);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const [r, g, b] = mapPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = rgba[idx + 3];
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
