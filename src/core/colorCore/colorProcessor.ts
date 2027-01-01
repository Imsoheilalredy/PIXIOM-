import { getBuiltinPalette } from './palettes';
import type {
  ChannelSeparationMode,
  ColorCoreConfig,
  ColorDistanceMetric,
  ColorMode,
  LabTuple,
  RgbTuple,
} from './types';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function hexToRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '').trim();
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(expanded, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Rec. 709 perceptual luminance in [0..255] */
export function rgbLuminance255(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Converts sRGB [0..255] to CIE L*a*b* (D65 reference white) for perceptual CIE76 color quantization.
 */
export function rgbToLab(r: number, g: number, b: number): LabTuple {
  let rl = clamp(r, 0, 255) / 255;
  let gl = clamp(g, 0, 255) / 255;
  let bl = clamp(b, 0, 255) / 255;

  rl = rl > 0.04045 ? Math.pow((rl + 0.055) / 1.055, 2.4) : rl / 12.92;
  gl = gl > 0.04045 ? Math.pow((gl + 0.055) / 1.055, 2.4) : gl / 12.92;
  bl = bl > 0.04045 ? Math.pow((bl + 0.055) / 1.055, 2.4) : bl / 12.92;

  // sRGB -> XYZ (D65 normalized)
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;

  const eps = 0.008856;
  const kappa = 903.3;
  const fx = x > eps ? Math.cbrt(x) : (kappa * x + 16) / 116;
  const fy = y > eps ? Math.cbrt(y) : (kappa * y + 16) / 116;
  const fz = z > eps ? Math.cbrt(z) : (kappa * z + 16) / 116;

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE76Sq(a: LabTuple, b: LabTuple): number {
  const dL = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dL * dL + da * da + db * db;
}

/** Applies brightness (-100..100) and contrast (-100..100) to an 8-bit channel value */
export function adjustChannelTone(val: number, brightness: number, contrast: number): number {
  const c = clamp(contrast, -100, 100) * 1.2;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const bOffset = brightness * 1.5;
  return clamp(factor * (val + bOffset - 128) + 128, 0, 255);
}

/**
 * Isolates or transforms RGB channels prior to rendering.
 * - In Full Color mode: Red/Green/Blue output pure color plates `(r,0,0)` / `(0,g,0)` / `(0,0,b)`.
 * - In Monochrome or Palette mode: isolated channels map full `[0..255]` dynamic range to grayscale
 *   so the selected channel drives the entire ink or palette spectrum.
 */
export function applyChannelSeparation(
  r: number,
  g: number,
  b: number,
  channel: ChannelSeparationMode,
  colorMode: ColorMode
): RgbTuple {
  if (channel === 'rgb') return [r, g, b];
  if (channel === 'luminance') {
    const lum = Math.round(rgbLuminance255(r, g, b));
    return [lum, lum, lum];
  }
  if (colorMode === 'full') {
    if (channel === 'red') return [r, 0, 0];
    if (channel === 'green') return [0, g, 0];
    return [0, 0, b];
  }
  const isolated = channel === 'red' ? r : channel === 'green' ? g : b;
  return [isolated, isolated, isolated];
}

/**
 * Finds the perceptually nearest color in an RGB palette using either weighted RGB or CIE76 Lab distance.
 */
export function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  paletteRgb: readonly RgbTuple[],
  metric: ColorDistanceMetric = 'weighted-rgb'
): RgbTuple {
  let best: RgbTuple = paletteRgb[0] ?? [0, 0, 0];
  let bestDist = Infinity;

  if (metric === 'cie76') {
    const targetLab = rgbToLab(r, g, b);
    for (let i = 0; i < paletteRgb.length; i++) {
      const p = paletteRgb[i];
      const dist = deltaE76Sq(targetLab, rgbToLab(p[0], p[1], p[2]));
      if (dist < bestDist) {
        bestDist = dist;
        best = p;
      }
    }
    return best;
  }

  for (let i = 0; i < paletteRgb.length; i++) {
    const p = paletteRgb[i];
    const dr = r - p[0];
    const dg = g - p[1];
    const db = b - p[2];
    const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

export interface PaletteMatcher {
  match(r: number, g: number, b: number): RgbTuple;
}

// Fast 5-bit-per-channel (32x32x32) LUT cache so CIE76 Lab palette matching runs in O(1) per pixel
const lutCache = new Map<string, Uint8Array>();

export function createPaletteMatcher(
  paletteRgb: readonly RgbTuple[],
  metric: ColorDistanceMetric
): PaletteMatcher {
  if (paletteRgb.length === 0) {
    return { match: () => [0, 0, 0] };
  }

  const key = `${metric}:${paletteRgb.map((c) => `${c[0]},${c[1]},${c[2]}`).join('|')}`;
  let lut = lutCache.get(key);

  if (!lut) {
    lut = new Uint8Array(32 * 32 * 32);
    const paletteLab: LabTuple[] | null =
      metric === 'cie76' ? paletteRgb.map((p) => rgbToLab(p[0], p[1], p[2])) : null;

    for (let ri = 0; ri < 32; ri++) {
      const r = (ri << 3) | (ri >> 2);
      for (let gi = 0; gi < 32; gi++) {
        const g = (gi << 3) | (gi >> 2);
        for (let bi = 0; bi < 32; bi++) {
          const b = (bi << 3) | (bi >> 2);
          let bestIdx = 0;
          let bestDist = Infinity;

          if (paletteLab) {
            const lab = rgbToLab(r, g, b);
            for (let i = 0; i < paletteLab.length; i++) {
              const d = deltaE76Sq(lab, paletteLab[i]);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
          } else {
            for (let i = 0; i < paletteRgb.length; i++) {
              const p = paletteRgb[i];
              const dr = r - p[0];
              const dg = g - p[1];
              const db = b - p[2];
              const d = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
          }
          lut[(ri << 10) | (gi << 5) | bi] = bestIdx;
        }
      }
    }

    if (lutCache.size > 24) {
      const oldestKey = lutCache.keys().next().value;
      if (oldestKey) lutCache.delete(oldestKey);
    }
    lutCache.set(key, lut);
  }

  const safeLut = lut;
  return {
    match(r: number, g: number, b: number): RgbTuple {
      const ri = clamp(Math.round(r), 0, 255) >> 3;
      const gi = clamp(Math.round(g), 0, 255) >> 3;
      const bi = clamp(Math.round(b), 0, 255) >> 3;
      const idx = safeLut[(ri << 10) | (gi << 5) | bi];
      return paletteRgb[idx] ?? paletteRgb[0];
    },
  };
}

/**
 * Quantizes a single [0..255] channel value uniformly into `levels` discrete steps (levels >= 2).
 */
export function quantizeChannel(val: number, levels: number): number {
  const safeLevels = Math.max(2, Math.round(levels));
  const step = 255 / (safeLevels - 1);
  return clamp(Math.round(Math.round(clamp(val, 0, 255) / step) * step), 0, 255);
}

/**
 * Interpolates a normalized tone [0..1] between monochrome dark and light ink colors.
 */
export function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

/**
 * Returns the active hex color list when Color Core is in palette mode (built-in, extracted, or custom).
 */
export function resolveActivePaletteHex(colorConfig: ColorCoreConfig): readonly string[] {
  if (colorConfig.paletteSource === 'extracted' && colorConfig.extractedColors.length >= 2) {
    return colorConfig.extractedColors;
  }
  if (colorConfig.paletteSource === 'custom' && colorConfig.customColors.length >= 2) {
    return colorConfig.customColors;
  }
  return getBuiltinPalette(colorConfig.paletteId).colors;
}

/**
 * Returns the resolved RGB palette array for the active Color Core configuration.
 */
export function resolveActivePaletteRgb(
  colorConfig: ColorCoreConfig,
  monoLevels = 2
): RgbTuple[] | null {
  if (colorConfig.mode === 'palette') {
    return resolveActivePaletteHex(colorConfig).map(hexToRgb);
  }
  if (colorConfig.mode === 'monochrome') {
    const dark = hexToRgb(colorConfig.monochrome.darkColor);
    const light = hexToRgb(colorConfig.monochrome.lightColor);
    const steps = Math.max(2, Math.round(monoLevels));
    const shades: RgbTuple[] = [];
    for (let i = 0; i < steps; i++) {
      shades.push(lerpRgb(dark, light, i / (steps - 1)));
    }
    return shades;
  }
  return null;
}

/**
 * Returns the darkest and brightest endpoint RGB pair for binary (1-Bit) rendering.
 */
export function resolveBinaryInkPair(colorConfig: ColorCoreConfig): {
  dark: RgbTuple;
  light: RgbTuple;
} {
  if (colorConfig.mode === 'palette') {
    const rgbList = resolveActivePaletteHex(colorConfig).map(hexToRgb);
    let darkest = rgbList[0];
    let lightest = rgbList[0];
    let minL = Infinity;
    let maxL = -Infinity;
    for (const c of rgbList) {
      const l = rgbLuminance255(c[0], c[1], c[2]);
      if (l < minL) {
        minL = l;
        darkest = c;
      }
      if (l > maxL) {
        maxL = l;
        lightest = c;
      }
    }
    return { dark: darkest, light: lightest };
  }

  return {
    dark: hexToRgb(colorConfig.monochrome.darkColor),
    light: hexToRgb(colorConfig.monochrome.lightColor),
  };
}
