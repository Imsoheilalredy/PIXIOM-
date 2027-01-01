import {
  applyChannelSeparation,
  createPaletteMatcher,
  hexToRgb,
  resolveActivePaletteHex,
  rgbLuminance255,
  rgbToHex,
  type ColorCoreConfig,
  type PaletteMatcher,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';

type RegularGridData = Extract<PixelStructureResult, { kind: 'regular' }>;

export interface PatternCellSample {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export interface ResolvedPatternColors {
  readonly backgroundColor: string;
  readonly inkColor: string;
  readonly isDarkGround: boolean;
  readonly matcher: PaletteMatcher | null;
}

/**
 * Resolves harmonized paper/ground and ink colors from active Color Core settings.
 * - Monochrome mode uses the user's Dark Ink & Light Ink directly.
 * - Palette mode uses the palette's lightest/darkest tone as ground and quantizes marks via the active metric.
 * - Full Color mode uses warm studio paper (#f4f1ea) for ink-on-paper or deep graphite (#0a0d14) for inverted/glow.
 */
export function resolvePatternColors(
  colorConfig: ColorCoreConfig,
  invert: boolean,
  preferDarkGroundForColor = false
): ResolvedPatternColors {
  if (colorConfig.mode === 'monochrome') {
    const darkHex = colorConfig.monochrome.darkColor;
    const lightHex = colorConfig.monochrome.lightColor;
    return {
      backgroundColor: invert ? darkHex : lightHex,
      inkColor: invert ? lightHex : darkHex,
      isDarkGround: invert,
      matcher: null,
    };
  }

  if (colorConfig.mode === 'palette') {
    const paletteHex = resolveActivePaletteHex(colorConfig);
    const sorted = [...paletteHex].sort((a, b) => {
      const ra = hexToRgb(a);
      const rb = hexToRgb(b);
      return rgbLuminance255(ra[0], ra[1], ra[2]) - rgbLuminance255(rb[0], rb[1], rb[2]);
    });
    const darkest = sorted[0] ?? '#0a0d14';
    const lightest = sorted[sorted.length - 1] ?? '#f4f1ea';
    const matcher = createPaletteMatcher(paletteHex.map(hexToRgb), colorConfig.distanceMetric);
    const useDark = preferDarkGroundForColor ? !invert : invert;
    return {
      backgroundColor: useDark ? darkest : lightest,
      inkColor: useDark ? lightest : darkest,
      isDarkGround: useDark,
      matcher,
    };
  }

  // Full color mode
  const useDark = preferDarkGroundForColor ? !invert : invert;
  return {
    backgroundColor: useDark ? '#0a0d14' : '#f4f1ea',
    inkColor: useDark ? '#edf2fb' : '#0a0d14',
    isDarkGround: useDark,
    matcher: null,
  };
}

/**
 * Resolves the mark fill/stroke hex color for a given sample RGB under active Color Core rules.
 */
export function resolveMarkColorHex(
  r: number,
  g: number,
  b: number,
  colorConfig: ColorCoreConfig,
  resolved: ResolvedPatternColors,
  forceMonochromeInk = false
): string {
  if (forceMonochromeInk || colorConfig.mode === 'monochrome') {
    return resolved.inkColor;
  }
  const [sr, sg, sb] = applyChannelSeparation(r, g, b, colorConfig.channel, colorConfig.mode);
  if (colorConfig.mode === 'palette' && resolved.matcher) {
    const [mr, mg, mb] = resolved.matcher.match(sr, sg, sb);
    return rgbToHex(mr, mg, mb);
  }
  return rgbToHex(sr, sg, sb);
}

/**
 * Extracts a normalized cell list in source-image pixel space for either Regular or Adaptive grids.
 */
export function extractPatternCells(structure: PixelStructureResult): PatternCellSample[] {
  if (structure.kind === 'adaptive') {
    const out: PatternCellSample[] = new Array(structure.cells.length);
    for (let i = 0; i < structure.cells.length; i++) {
      const c = structure.cells[i];
      out[i] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        cx: c.x + c.width * 0.5,
        cy: c.y + c.height * 0.5,
        r: c.r,
        g: c.g,
        b: c.b,
        a: c.a,
      };
    }
    return out;
  }

  const { cols, rows, sourceWidth, sourceHeight, rgba } = structure;
  const cellW = sourceWidth / Math.max(1, cols);
  const cellH = sourceHeight / Math.max(1, rows);
  const out: PatternCellSample[] = new Array(cols * rows);

  let idx = 0;
  for (let row = 0; row < rows; row++) {
    const y = row * cellH;
    const cy = y + cellH * 0.5;
    for (let col = 0; col < cols; col++) {
      const x = col * cellW;
      const p = idx * 4;
      out[idx] = {
        x,
        y,
        width: cellW,
        height: cellH,
        cx: x + cellW * 0.5,
        cy,
        r: rgba[p],
        g: rgba[p + 1],
        b: rgba[p + 2],
        a: rgba[p + 3],
      };
      idx++;
    }
  }
  return out;
}

/**
 * Samples a RegularGridStructure at an arbitrary source-space coordinate (sx, sy)
 * with bilinear interpolation for smooth angled halftone screens.
 */
export function sampleRegularGridBilinear(
  grid: RegularGridData,
  sx: number,
  sy: number
): [number, number, number, number] {
  const fx = (sx / Math.max(1, grid.sourceWidth)) * grid.cols - 0.5;
  const fy = (sy / Math.max(1, grid.sourceHeight)) * grid.rows - 0.5;

  const x0 = Math.max(0, Math.min(grid.cols - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(fy)));
  const x1 = Math.min(grid.cols - 1, x0 + 1);
  const y1 = Math.min(grid.rows - 1, y0 + 1);

  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));

  const i00 = (y0 * grid.cols + x0) * 4;
  const i10 = (y0 * grid.cols + x1) * 4;
  const i01 = (y1 * grid.cols + x0) * 4;
  const i11 = (y1 * grid.cols + x1) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const { rgba } = grid;
  return [
    rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11,
    rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11,
    rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11,
    rgba[i00 + 3] * w00 + rgba[i10 + 3] * w10 + rgba[i01 + 3] * w01 + rgba[i11 + 3] * w11,
  ];
}

/** Deterministic integer hash returning uniform float in [0, 1) — zero Math.random() */
export function deterministicHash01(a: number, b: number, c = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function extractAdaptiveCellRects(
  structure: PixelStructureResult
): readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[] | undefined {
  if (structure.kind !== 'adaptive' || !structure.showCellBorders) return undefined;
  return structure.cells.map((c) => ({
    x: c.x,
    y: c.y,
    width: c.width,
    height: c.height,
  }));
}
