import {
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  ClusterMatrixSize,
  PatternBitmapConfig,
  PatternBitmapMode,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import {
  extractAdaptiveCellRects,
  extractPatternCells,
  resolveMarkColorHex,
  resolvePatternColors,
  sampleRegularGridBilinear,
  type ResolvedPatternColors,
} from './patternHelpers';

export interface PatternBitmapOptionMeta {
  readonly id: PatternBitmapMode;
  readonly label: string;
  readonly shortLabel: string;
  readonly supportsAngle: boolean;
  readonly supportsStrokeRange: boolean;
  readonly supportsWave: boolean;
  readonly supportsFocalCenter: boolean;
  readonly supportsClusterSize: boolean;
}

export const PATTERN_BITMAP_OPTIONS: readonly PatternBitmapOptionMeta[] = [
  {
    id: 'line-screen',
    label: 'Line Screen',
    shortLabel: 'Line',
    supportsAngle: true,
    supportsStrokeRange: true,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'wave-line',
    label: 'Wave Line',
    shortLabel: 'Wave',
    supportsAngle: true,
    supportsStrokeRange: true,
    supportsWave: true,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'concentric',
    label: 'Concentric Rings',
    shortLabel: 'Concentric',
    supportsAngle: false,
    supportsStrokeRange: true,
    supportsWave: false,
    supportsFocalCenter: true,
    supportsClusterSize: false,
  },
  {
    id: 'plus-cross',
    label: 'Plus / Cross',
    shortLabel: 'Plus / ×',
    supportsAngle: true,
    supportsStrokeRange: true,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'hollow-ring',
    label: 'Hollow Rings',
    shortLabel: 'Rings',
    supportsAngle: false,
    supportsStrokeRange: true,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'diamond-star',
    label: '4-Point Star',
    shortLabel: '4-Pt Star',
    supportsAngle: true,
    supportsStrokeRange: false,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'cluster-dot',
    label: 'Clustered Dot',
    shortLabel: 'Cluster Dot',
    supportsAngle: false,
    supportsStrokeRange: false,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: true,
  },
  {
    id: 'basketweave',
    label: 'Basketweave',
    shortLabel: 'Weave',
    supportsAngle: false,
    supportsStrokeRange: false,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'chevron',
    label: 'Chevron Zigzag',
    shortLabel: 'Chevron',
    supportsAngle: true,
    supportsStrokeRange: true,
    supportsWave: true,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
  {
    id: 'hex-lattice',
    label: 'Hex Lattice',
    shortLabel: 'Hex Grid',
    supportsAngle: false,
    supportsStrokeRange: true,
    supportsWave: false,
    supportsFocalCenter: false,
    supportsClusterSize: false,
  },
];

const VALID_PATTERN_MODES = new Set<PatternBitmapMode>(PATTERN_BITMAP_OPTIONS.map((o) => o.id));

/**
 * Genuine 4x4 Spiral Clustered-Dot Ordered Dither matrix (16 tonal levels).
 * Unlike dispersed Bayer matrices, thresholds grow radially outward from a single dot cluster.
 */
export const CLUSTER_DOT_4X4: readonly (readonly number[])[] = [
  [12, 5, 6, 13],
  [4, 0, 1, 7],
  [11, 3, 2, 8],
  [15, 10, 9, 14],
];

/**
 * Genuine 8x8 Dual-Cluster 45-degree Halftone Ordered Dither matrix (64 tonal levels).
 * Dots grow spirally from staggered centers (1,1) and (5,5), merge into crisp diamonds
 * at 50% midtones (31/32), and invert to circular highlight pores in deep shadows.
 */
export const CLUSTER_DOT_8X8: readonly (readonly number[])[] = [
  [24, 10, 12, 26, 35, 47, 49, 37],
  [8, 0, 2, 14, 45, 59, 61, 51],
  [22, 6, 4, 16, 43, 57, 63, 53],
  [30, 20, 18, 28, 33, 41, 55, 39],
  [34, 46, 48, 36, 25, 11, 13, 27],
  [44, 58, 60, 50, 9, 1, 3, 15],
  [42, 56, 62, 52, 23, 7, 5, 17],
  [32, 40, 54, 38, 31, 21, 19, 29],
];

/**
 * Genuine 8x8 MacPaint-inspired alternating horizontal/vertical Basketweave
 * tonal priority matrix (16 levels). Alternating 4x4 warp/weft blocks weave
 * cleanly from delicate stitches in highlights to classic 50% basketweave midtones
 * to dense interlocked shadows.
 */
export const BASKETWEAVE_8X8: readonly (readonly number[])[] = [
  [13, 10, 10, 13, 13, 2, 7, 15],
  [2, 0, 0, 2, 10, 0, 4, 11],
  [7, 4, 4, 7, 10, 0, 4, 11],
  [15, 11, 11, 15, 13, 2, 7, 15],
  [13, 2, 7, 15, 13, 10, 10, 13],
  [10, 0, 4, 11, 2, 0, 0, 2],
  [10, 0, 4, 11, 7, 4, 4, 7],
  [13, 2, 7, 15, 15, 11, 11, 15],
];

const MAX_PRIMITIVES = 52_000;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function fmtCoord(v: number, crisp: boolean): string {
  const n = crisp ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10;
  if (Math.abs(n) < 1e-5) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function quantizeStroke(raw: number, crisp: boolean, minPx: number, maxPx: number): number {
  const clamped = clamp(raw, minPx, maxPx);
  if (crisp) {
    return Math.max(0.75, Math.round(clamped * 2) / 2);
  }
  return Math.max(0.35, Math.round(clamped * 4) / 4);
}

function computePatternTone(
  r: number,
  g: number,
  b: number,
  colorConfig: ColorCoreConfig,
  isDarkGround: boolean,
  cfg: PatternBitmapConfig
): number {
  const [sr, sg, sb] = applyChannelSeparation(r, g, b, colorConfig.channel, colorConfig.mode);
  let lum = rgbLuminance255(sr, sg, sb) / 255;

  if (cfg.contrast !== 0) {
    const cFactor = (259 * (cfg.contrast + 255)) / (255 * (259 - cfg.contrast));
    lum = clamp((lum - 0.5) * cFactor + 0.5, 0, 1);
  }

  let density = isDarkGround ? lum : 1 - lum;
  if (cfg.thresholdBias !== 0) {
    density = clamp(density + cfg.thresholdBias / 100, 0, 1);
  }
  if (cfg.gamma !== 1) {
    density = Math.pow(density, cfg.gamma);
  }
  return clamp(density, 0, 1);
}

interface StructureSampler {
  sample(x: number, y: number): [number, number, number, number];
}

/**
 * Unified O(1) spatial sampler supporting BOTH Regular Grid (bilinear)
 * and Adaptive Quadtree Grid (coarse spatial bucket lookup).
 */
function createStructureSampler(structure: PixelStructureResult): StructureSampler {
  if (structure.kind === 'regular') {
    return {
      sample(x: number, y: number): [number, number, number, number] {
        const cx = clamp(x, 0, structure.sourceWidth - 0.001);
        const cy = clamp(y, 0, structure.sourceHeight - 0.001);
        return sampleRegularGridBilinear(structure, cx, cy);
      },
    };
  }

  const { cells, sourceWidth, sourceHeight } = structure;
  const gridCols = 32;
  const gridRows = 32;
  const buckets: number[][] = Array.from({ length: gridCols * gridRows }, () => []);
  const invW = gridCols / Math.max(1, sourceWidth);
  const invH = gridRows / Math.max(1, sourceHeight);

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const bx0 = clamp(Math.floor(c.x * invW), 0, gridCols - 1);
    const by0 = clamp(Math.floor(c.y * invH), 0, gridRows - 1);
    const bx1 = clamp(Math.floor((c.x + c.width) * invW), 0, gridCols - 1);
    const by1 = clamp(Math.floor((c.y + c.height) * invH), 0, gridRows - 1);
    for (let by = by0; by <= by1; by++) {
      const rowOff = by * gridCols;
      for (let bx = bx0; bx <= bx1; bx++) {
        buckets[rowOff + bx].push(i);
      }
    }
  }

  return {
    sample(x: number, y: number): [number, number, number, number] {
      const cx = clamp(x, 0, sourceWidth - 0.001);
      const cy = clamp(y, 0, sourceHeight - 0.001);
      const bx = clamp(Math.floor(cx * invW), 0, gridCols - 1);
      const by = clamp(Math.floor(cy * invH), 0, gridRows - 1);
      const bucket = buckets[by * gridCols + bx];
      for (let k = 0; k < bucket.length; k++) {
        const c = cells[bucket[k]];
        if (cx >= c.x && cx <= c.x + c.width && cy >= c.y && cy <= c.y + c.height) {
          return [c.r, c.g, c.b, c.a];
        }
      }
      if (bucket.length > 0) {
        const c = cells[bucket[0]];
        return [c.r, c.g, c.b, c.a];
      }
      return [0, 0, 0, 0];
    },
  };
}

function getBaseCellPitch(structure: PixelStructureResult): number {
  if (structure.kind === 'regular') {
    const cw = structure.sourceWidth / Math.max(1, structure.cols);
    const ch = structure.sourceHeight / Math.max(1, structure.rows);
    return Math.max(2, (cw + ch) * 0.5);
  }
  if (structure.cells.length === 0) return 8;
  // Median-like cell span from adaptive area average
  const avgArea = (structure.sourceWidth * structure.sourceHeight) / structure.cells.length;
  return clamp(Math.sqrt(avgArea) * 0.55, 3, 24);
}

/** 1. LINE SCREEN — Parallel tone-modulated Photoshop halftone line screen at angle 0..180° */
function renderLineScreen(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const pitch = Math.max(2.2, getBaseCellPitch(structure) * cfg.scale);
  const segStep = Math.max(2.0, pitch * 0.72);

  const rad = (cfg.angle * Math.PI) / 180;
  const tx = Math.cos(rad);
  const ty = Math.sin(rad);
  const nx = -ty;
  const ny = tx;

  const midX = srcW * 0.5;
  const midY = srcH * 0.5;
  const halfDiag = Math.hypot(srcW, srcH) * 0.5 + pitch;
  const bandSteps = Math.ceil(halfDiag / pitch);
  const lineSteps = Math.ceil((halfDiag * 2) / segStep);
  const lineCap = cfg.crispEdges ? 'butt' : 'round';

  for (let b = -bandSteps; b <= bandSteps; b++) {
    if (primitives.length >= MAX_PRIMITIVES) break;
    const offset = b * pitch;
    const bx = midX + nx * offset;
    const by = midY + ny * offset;

    let runActive = false;
    let runX1 = 0;
    let runY1 = 0;
    let runX2 = 0;
    let runY2 = 0;
    let runStroke = '';
    let runWidth = 0;

    const flushRun = () => {
      if (!runActive || primitives.length >= MAX_PRIMITIVES) return;
      primitives.push({
        type: 'line',
        x1: cfg.crispEdges ? Math.round(runX1 * 2) / 2 : round2(runX1),
        y1: cfg.crispEdges ? Math.round(runY1 * 2) / 2 : round2(runY1),
        x2: cfg.crispEdges ? Math.round(runX2 * 2) / 2 : round2(runX2),
        y2: cfg.crispEdges ? Math.round(runY2 * 2) / 2 : round2(runY2),
        strokeWidth: runWidth,
        stroke: runStroke,
        lineCap,
      });
      runActive = false;
    };

    for (let s = 0; s < lineSteps; s++) {
      const t0 = -halfDiag + s * segStep;
      const t1 = t0 + segStep;
      const tMid = (t0 + t1) * 0.5;
      const px = bx + tx * tMid;
      const py = by + ty * tMid;

      if (px < -pitch || px > srcW + pitch || py < -pitch || py > srcH + pitch) {
        flushRun();
        continue;
      }

      const [r, g, bCh, a] = sampler.sample(px, py);
      if (a < 10) {
        flushRun();
        continue;
      }

      const tone = computePatternTone(r, g, bCh, colorConfig, colors.isDarkGround, cfg);
      const rawWeight = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * pitch;
      if (tone < 0.03 && cfg.minStroke <= 0.01) {
        flushRun();
        continue;
      }
      const sw = quantizeStroke(rawWeight, cfg.crispEdges, 0.4, pitch * 1.05);
      const stroke = resolveMarkColorHex(r, g, bCh, colorConfig, colors, false);

      const x1 = bx + tx * t0;
      const y1 = by + ty * t0;
      const x2 = bx + tx * t1;
      const y2 = by + ty * t1;

      if (runActive && runStroke === stroke && runWidth === sw) {
        runX2 = x2;
        runY2 = y2;
      } else {
        flushRun();
        runActive = true;
        runX1 = x1;
        runY1 = y1;
        runX2 = x2;
        runY2 = y2;
        runStroke = stroke;
        runWidth = sw;
      }
    }
    flushRun();
  }
}

/** 2. WAVE LINE — Continuous tone-modulated sine-wave engraving bands */
function renderWaveLine(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const pitch = Math.max(2.4, getBaseCellPitch(structure) * cfg.scale);
  const segStep = Math.max(2.0, pitch * 0.62);

  const rad = (cfg.angle * Math.PI) / 180;
  const tx = Math.cos(rad);
  const ty = Math.sin(rad);
  const nx = -ty;
  const ny = tx;

  const midX = srcW * 0.5;
  const midY = srcH * 0.5;
  const halfDiag = Math.hypot(srcW, srcH) * 0.5 + pitch;
  const bandSteps = Math.ceil(halfDiag / pitch);
  const sampleCount = Math.ceil((halfDiag * 2) / segStep);
  const omega = (Math.PI * 2 * cfg.waveFrequency) / Math.max(10, pitch * 5.5);
  const lineCap = cfg.crispEdges ? 'butt' : 'round';
  const lineJoin = cfg.crispEdges ? 'miter' : 'round';

  for (let b = -bandSteps; b <= bandSteps; b++) {
    if (primitives.length >= MAX_PRIMITIVES) break;
    const offset = b * pitch;
    const bx = midX + nx * offset;
    const by = midY + ny * offset;

    let runPts: number[] = [];
    let runStroke = '';
    let runWidth = 0;

    const flushWaveRun = () => {
      if (runPts.length < 4 || primitives.length >= MAX_PRIMITIVES) {
        runPts = [];
        return;
      }
      let d = `M${fmtCoord(runPts[0], cfg.crispEdges)} ${fmtCoord(runPts[1], cfg.crispEdges)}`;
      for (let k = 2; k < runPts.length; k += 2) {
        d += `L${fmtCoord(runPts[k], cfg.crispEdges)} ${fmtCoord(runPts[k + 1], cfg.crispEdges)}`;
      }
      const midIdx = Math.floor(runPts.length / 4) * 2;
      primitives.push({
        type: 'path',
        d,
        anchorX: runPts[midIdx],
        anchorY: runPts[midIdx + 1],
        fill: 'none',
        stroke: runStroke,
        strokeWidth: runWidth,
        lineCap,
        lineJoin,
      });
      runPts = [];
    };

    let prevWx = 0;
    let prevWy = 0;
    let hasPrev = false;

    for (let s = 0; s <= sampleCount; s++) {
      const t = -halfDiag + s * segStep;
      const baseX = bx + tx * t;
      const baseY = by + ty * t;

      if (baseX < -pitch || baseX > srcW + pitch || baseY < -pitch || baseY > srcH + pitch) {
        flushWaveRun();
        hasPrev = false;
        continue;
      }

      const [r, g, bCh, a] = sampler.sample(baseX, baseY);
      if (a < 10) {
        flushWaveRun();
        hasPrev = false;
        continue;
      }

      const tone = computePatternTone(r, g, bCh, colorConfig, colors.isDarkGround, cfg);
      const ampPx = pitch * 0.46 * cfg.waveAmplitude * (0.28 + 0.72 * tone);
      const waveDisp = Math.sin(t * omega + b * 0.55) * ampPx;
      const wx = baseX + nx * waveDisp;
      const wy = baseY + ny * waveDisp;

      if (tone < 0.03 && cfg.minStroke <= 0.01) {
        flushWaveRun();
        prevWx = wx;
        prevWy = wy;
        hasPrev = true;
        continue;
      }

      const rawWeight = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * pitch * 0.92;
      const sw = quantizeStroke(rawWeight, cfg.crispEdges, 0.45, pitch * 0.98);
      const stroke = resolveMarkColorHex(r, g, bCh, colorConfig, colors, false);

      if (!hasPrev) {
        prevWx = wx;
        prevWy = wy;
        hasPrev = true;
        continue;
      }

      if (runPts.length > 0 && runStroke === stroke && runWidth === sw && runPts.length < 160) {
        runPts.push(wx, wy);
      } else {
        flushWaveRun();
        runStroke = stroke;
        runWidth = sw;
        runPts = [prevWx, prevWy, wx, wy];
      }

      prevWx = wx;
      prevWy = wy;
    }
    flushWaveRun();
  }
}

/** 3. CONCENTRIC RINGS — Radial tone-modulated rings around adjustable focal point (Center X/Y) */
function renderConcentric(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const pitch = Math.max(2.4, getBaseCellPitch(structure) * cfg.scale);
  const fx = (srcW * cfg.centerX) / 100;
  const fy = (srcH * cfg.centerY) / 100;

  const maxRadius = Math.max(
    Math.hypot(fx, fy),
    Math.hypot(srcW - fx, fy),
    Math.hypot(fx, srcH - fy),
    Math.hypot(srcW - fx, srcH - fy)
  );
  const lineCap = cfg.crispEdges ? 'butt' : 'round';
  const lineJoin = cfg.crispEdges ? 'miter' : 'round';

  for (let r = pitch * 0.5; r <= maxRadius + pitch * 0.5; r += pitch) {
    if (primitives.length >= MAX_PRIMITIVES) break;

    const circumference = Math.PI * 2 * r;
    const segCount = clamp(Math.ceil(circumference / Math.max(2.6, pitch * 0.78)), 16, 220);
    const dTheta = (Math.PI * 2) / segCount;

    // Track whether the whole ring can collapse to a single pure <circle>
    let allInside = true;
    let uniformStroke: string | null = null;
    let uniformWidth: number | null = null;
    let isUniform = true;

    const segStrokes: (string | null)[] = new Array(segCount);
    const segWidths: number[] = new Array(segCount);

    for (let s = 0; s < segCount; s++) {
      const midTheta = (s + 0.5) * dTheta;
      const mx = fx + Math.cos(midTheta) * r;
      const my = fy + Math.sin(midTheta) * r;

      if (mx < -pitch || mx > srcW + pitch || my < -pitch || my > srcH + pitch) {
        allInside = false;
        isUniform = false;
        segStrokes[s] = null;
        segWidths[s] = 0;
        continue;
      }

      const [red, green, blue, alpha] = sampler.sample(mx, my);
      if (alpha < 10) {
        isUniform = false;
        segStrokes[s] = null;
        segWidths[s] = 0;
        continue;
      }

      const tone = computePatternTone(red, green, blue, colorConfig, colors.isDarkGround, cfg);
      if (tone < 0.03 && cfg.minStroke <= 0.01) {
        isUniform = false;
        segStrokes[s] = null;
        segWidths[s] = 0;
        continue;
      }

      const rawWeight = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * pitch * 0.92;
      const sw = quantizeStroke(rawWeight, cfg.crispEdges, 0.45, pitch * 0.98);
      const stroke = resolveMarkColorHex(red, green, blue, colorConfig, colors, false);

      segStrokes[s] = stroke;
      segWidths[s] = sw;

      if (uniformStroke === null) {
        uniformStroke = stroke;
        uniformWidth = sw;
      } else if (uniformStroke !== stroke || uniformWidth !== sw) {
        isUniform = false;
      }
    }

    if (allInside && isUniform && uniformStroke && uniformWidth && uniformWidth > 0) {
      primitives.push({
        type: 'circle',
        cx: round2(fx),
        cy: round2(fy),
        r: round2(r),
        fill: 'none',
        stroke: uniformStroke,
        strokeWidth: uniformWidth,
      });
      continue;
    }

    // Emit merged arc polylines as genuine <path> primitives
    let s = 0;
    while (s < segCount && primitives.length < MAX_PRIMITIVES) {
      const stroke = segStrokes[s];
      const sw = segWidths[s];
      if (!stroke || sw <= 0) {
        s++;
        continue;
      }
      const startIdx = s;
      while (s < segCount && segStrokes[s] === stroke && segWidths[s] === sw && s - startIdx < 64) {
        s++;
      }
      const endIdx = s;
      const startTheta = startIdx * dTheta;
      let d = `M${fmtCoord(fx + Math.cos(startTheta) * r, cfg.crispEdges)} ${fmtCoord(fy + Math.sin(startTheta) * r, cfg.crispEdges)}`;
      for (let k = startIdx + 1; k <= endIdx; k++) {
        const th = k * dTheta;
        d += `L${fmtCoord(fx + Math.cos(th) * r, cfg.crispEdges)} ${fmtCoord(fy + Math.sin(th) * r, cfg.crispEdges)}`;
      }
      const anchorTheta = ((startIdx + endIdx) * 0.5) * dTheta;
      primitives.push({
        type: 'path',
        d,
        anchorX: fx + Math.cos(anchorTheta) * r,
        anchorY: fy + Math.sin(anchorTheta) * r,
        fill: 'none',
        stroke,
        strokeWidth: sw,
        lineCap,
        lineJoin,
      });
    }
  }
}

/** Shared lattice iterator for cell-centered mark patterns (Regular scaled pitch OR Adaptive quadtree) */
function forEachLatticeCell(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  scale: number,
  minPitch: number,
  cb: (cx: number, cy: number, span: number, r: number, g: number, b: number, a: number) => boolean
): void {
  if (structure.kind === 'adaptive') {
    const cells = extractPatternCells(structure);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const span = Math.min(c.width, c.height);
      if (!cb(c.cx, c.cy, span, c.r, c.g, c.b, c.a)) break;
    }
    return;
  }

  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const pitch = Math.max(minPitch, getBaseCellPitch(structure) * scale);

  if (Math.abs(scale - 1) < 0.02) {
    const cells = extractPatternCells(structure);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!cb(c.cx, c.cy, Math.min(c.width, c.height), c.r, c.g, c.b, c.a)) break;
    }
    return;
  }

  const cols = Math.max(1, Math.ceil(srcW / pitch));
  const rows = Math.max(1, Math.ceil(srcH / pitch));
  for (let row = 0; row < rows; row++) {
    const cy = (row + 0.5) * pitch;
    if (cy > srcH + pitch * 0.5) break;
    for (let col = 0; col < cols; col++) {
      const cx = (col + 0.5) * pitch;
      if (cx > srcW + pitch * 0.5) break;
      const [r, g, b, a] = sampler.sample(cx, cy);
      if (!cb(cx, cy, pitch, r, g, b, a)) return;
    }
  }
}

/** 4. PLUS / CROSS — Crisp + or × micro-cross grid expanding cleanly with darkness */
function renderPlusCross(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const rad = (cfg.angle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const cosB = -sinA;
  const sinB = cosA;
  const lineCap = cfg.crispEdges ? 'butt' : 'round';

  forEachLatticeCell(structure, sampler, cfg.scale, 2.5, (cx, cy, span, r, g, b, a) => {
    if (primitives.length + 2 > MAX_PRIMITIVES) return false;
    if (a < 10) return true;

    const tone = computePatternTone(r, g, b, colorConfig, colors.isDarkGround, cfg);
    if (tone < 0.04 && cfg.minStroke <= 0.01) return true;

    const arm = span * 0.5 * (0.16 + 0.84 * Math.pow(tone, 0.72));
    if (arm < 0.45) return true;

    const rawSw = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * span * 0.36;
    const sw = quantizeStroke(rawSw, cfg.crispEdges, 0.55, span * 0.48);
    const stroke = resolveMarkColorHex(r, g, b, colorConfig, colors, false);

    const scx = cfg.crispEdges ? Math.round(cx * 2) / 2 : round2(cx);
    const scy = cfg.crispEdges ? Math.round(cy * 2) / 2 : round2(cy);

    primitives.push({
      type: 'line',
      x1: round2(scx - cosA * arm),
      y1: round2(scy - sinA * arm),
      x2: round2(scx + cosA * arm),
      y2: round2(scy + sinA * arm),
      strokeWidth: sw,
      stroke,
      lineCap,
    });
    primitives.push({
      type: 'line',
      x1: round2(scx - cosB * arm),
      y1: round2(scy - sinB * arm),
      x2: round2(scx + cosB * arm),
      y2: round2(scy + sinB * arm),
      strokeWidth: sw,
      stroke,
      lineCap,
    });
    return true;
  });
}

/** 5. HOLLOW RINGS — Open circular O-rings modulating radius & stroke width */
function renderHollowRing(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  forEachLatticeCell(structure, sampler, cfg.scale, 2.6, (cx, cy, span, r, g, b, a) => {
    if (primitives.length >= MAX_PRIMITIVES) return false;
    if (a < 10) return true;

    const tone = computePatternTone(r, g, b, colorConfig, colors.isDarkGround, cfg);
    if (tone < 0.04 && cfg.minStroke <= 0.01) return true;

    const halfS = span * 0.5;
    const outerR = halfS * (0.26 + 0.68 * Math.sqrt(tone));
    const rawSw = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * halfS * 0.58;
    const sw = quantizeStroke(rawSw, cfg.crispEdges, 0.5, Math.max(0.55, outerR * 0.82));
    const centerR = Math.max(0.4, outerR - sw * 0.5);
    if (centerR < 0.35) return true;

    const stroke = resolveMarkColorHex(r, g, b, colorConfig, colors, false);
    primitives.push({
      type: 'circle',
      cx: cfg.crispEdges ? Math.round(cx * 2) / 2 : round2(cx),
      cy: cfg.crispEdges ? Math.round(cy * 2) / 2 : round2(cy),
      r: round2(centerR),
      fill: 'none',
      stroke,
      strokeWidth: sw,
    });
    return true;
  });
}

/** 6. 4-POINT STAR — Concave Y2K / Manga sparkle star tessellation */
function renderDiamondStar(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const baseRad = (cfg.angle * Math.PI) / 180;
  const tipAngles = [
    baseRad,
    baseRad + Math.PI * 0.5,
    baseRad + Math.PI,
    baseRad + Math.PI * 1.5,
  ];
  const waistAngles = [
    baseRad + Math.PI * 0.25,
    baseRad + Math.PI * 0.75,
    baseRad + Math.PI * 1.25,
    baseRad + Math.PI * 1.75,
  ];
  const tipCos = tipAngles.map(Math.cos);
  const tipSin = tipAngles.map(Math.sin);
  const waistCos = waistAngles.map(Math.cos);
  const waistSin = waistAngles.map(Math.sin);

  forEachLatticeCell(structure, sampler, cfg.scale, 3.0, (cx, cy, span, r, g, b, a) => {
    if (primitives.length >= MAX_PRIMITIVES) return false;
    if (a < 10) return true;

    const tone = computePatternTone(r, g, b, colorConfig, colors.isDarkGround, cfg);
    if (tone < 0.04) return true;

    const halfS = span * 0.5;
    // Outer radius grows slightly past halfS in deep shadows so sparkle tips merge into a connected mesh
    const outerR = halfS * (0.18 + 1.12 * Math.pow(tone, 0.66));
    if (outerR < 0.55) return true;
    // Concave inner waist stays razor-sharp in highlights and plumps cleanly in deep shadows
    const innerR = outerR * (0.14 + 0.44 * tone * tone);

    const fill = resolveMarkColorHex(r, g, b, colorConfig, colors, false);

    if (cfg.crispEdges) {
      const pts: number[] = new Array(16);
      for (let k = 0; k < 4; k++) {
        pts[k * 4] = round2(cx + tipCos[k] * outerR);
        pts[k * 4 + 1] = round2(cy + tipSin[k] * outerR);
        pts[k * 4 + 2] = round2(cx + waistCos[k] * innerR);
        pts[k * 4 + 3] = round2(cy + waistSin[k] * innerR);
      }
      primitives.push({
        type: 'polygon',
        points: pts,
        fill,
      });
    } else {
      // Smooth concave quadratic Bezier 4-point sparkle star <path>
      const t0x = cx + tipCos[0] * outerR;
      const t0y = cy + tipSin[0] * outerR;
      let d = `M${fmtCoord(t0x, false)} ${fmtCoord(t0y, false)}`;
      for (let k = 0; k < 4; k++) {
        const nextK = (k + 1) & 3;
        const wx = cx + waistCos[k] * innerR;
        const wy = cy + waistSin[k] * innerR;
        const nxPt = cx + tipCos[nextK] * outerR;
        const nyPt = cy + tipSin[nextK] * outerR;
        d += `Q${fmtCoord(wx, false)} ${fmtCoord(wy, false)} ${fmtCoord(nxPt, false)} ${fmtCoord(nyPt, false)}`;
      }
      d += 'Z';
      primitives.push({
        type: 'path',
        d,
        anchorX: cx,
        anchorY: cy,
        fill,
      });
    }
    return true;
  });
}

/** Shared helper for locked screen-space threshold matrix patterns (Clustered Dot & Basketweave) */
function renderMatrixBitmapPattern(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  matrix: readonly (readonly number[])[],
  matrixSize: number,
  maxRank: number,
  primitives: VectorPrimitive[]
): void {
  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const denom = maxRank + 1;

  if (structure.kind === 'adaptive') {
    const cells = extractPatternCells(structure);
    const minCell = cells.reduce((acc, c) => Math.min(acc, c.width, c.height), 8);
    const dotPx = Math.max(1.5, Math.min(6, minCell * 0.5) * cfg.scale);
    const rx = cfg.crispEdges ? 0 : round2(dotPx * 0.25);

    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;

      const tone = computePatternTone(c.r, c.g, c.b, colorConfig, colors.isDarkGround, cfg);
      if (tone <= 0.005) continue;
      const fill = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);

      const gx0 = Math.floor(c.x / dotPx);
      const gy0 = Math.floor(c.y / dotPx);
      const gx1 = Math.ceil((c.x + c.width) / dotPx);
      const gy1 = Math.ceil((c.y + c.height) / dotPx);

      for (let gy = gy0; gy < gy1; gy++) {
        const my = ((gy % matrixSize) + matrixSize) % matrixSize;
        const rowMat = matrix[my];
        const y0 = Math.max(c.y, gy * dotPx);
        const y1 = Math.min(c.y + c.height, (gy + 1) * dotPx);
        const h = y1 - y0;
        if (h <= 0.05) continue;

        for (let gx = gx0; gx < gx1; gx++) {
          if (primitives.length >= MAX_PRIMITIVES) break;
          const mx = ((gx % matrixSize) + matrixSize) % matrixSize;
          const threshold = (rowMat[mx] + 0.5) / denom;
          if (tone >= threshold) {
            const x0 = Math.max(c.x, gx * dotPx);
            const x1 = Math.min(c.x + c.width, (gx + 1) * dotPx);
            const w = x1 - x0;
            if (w > 0.05) {
              primitives.push({
                type: 'rect',
                x: round2(x0),
                y: round2(y0),
                width: round2(w),
                height: round2(h),
                rx: rx > 0.05 ? rx : undefined,
                fill,
              });
            }
          }
        }
      }
    }
    return;
  }

  // Regular Grid: 1:1 grid cell evaluation when scale ≈ 1, or scaled pitch lattice
  const useExactGrid = Math.abs(cfg.scale - 1) < 0.02;
  const pitch = Math.max(1.5, getBaseCellPitch(structure) * cfg.scale);
  const cols = useExactGrid ? structure.cols : Math.max(1, Math.ceil(srcW / pitch));
  const rows = useExactGrid ? structure.rows : Math.max(1, Math.ceil(srcH / pitch));
  const cellW = srcW / cols;
  const cellH = srcH / rows;
  const rx = cfg.crispEdges ? 0 : round2(Math.min(cellW, cellH) * 0.25);
  const rgba = structure.rgba;

  for (let row = 0; row < rows; row++) {
    if (primitives.length >= MAX_PRIMITIVES) break;
    const my = row % matrixSize;
    const rowMat = matrix[my];
    const y = row * cellH;
    const cy = y + cellH * 0.5;

    for (let col = 0; col < cols; col++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      let r: number;
      let g: number;
      let b: number;
      let a: number;

      if (useExactGrid) {
        const idx = (row * cols + col) * 4;
        r = rgba[idx];
        g = rgba[idx + 1];
        b = rgba[idx + 2];
        a = rgba[idx + 3];
      } else {
        [r, g, b, a] = sampler.sample(col * cellW + cellW * 0.5, cy);
      }
      if (a < 10) continue;

      const tone = computePatternTone(r, g, b, colorConfig, colors.isDarkGround, cfg);
      const threshold = (rowMat[col % matrixSize] + 0.5) / denom;
      if (tone >= threshold) {
        const fill = resolveMarkColorHex(r, g, b, colorConfig, colors, false);
        primitives.push({
          type: 'rect',
          x: round2(col * cellW),
          y: round2(y),
          width: round2(cellW + (cfg.crispEdges ? 0.02 : 0)),
          height: round2(cellH + (cfg.crispEdges ? 0.02 : 0)),
          rx: rx > 0.05 ? rx : undefined,
          fill,
        });
      }
    }
  }
}

/** 7. CLUSTERED DOT — Genuine 4x4 & 8x8 spiral clustered-dot ordered dither */
function renderClusterDot(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  if (cfg.clusterSize === 4) {
    renderMatrixBitmapPattern(structure, sampler, colorConfig, colors, cfg, CLUSTER_DOT_4X4, 4, 15, primitives);
  } else {
    renderMatrixBitmapPattern(structure, sampler, colorConfig, colors, cfg, CLUSTER_DOT_8X8, 8, 63, primitives);
  }
}

/** 8. BASKETWEAVE — Genuine MacPaint repeating 8x8 alternating warp/weft woven tile */
function renderBasketweave(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  renderMatrixBitmapPattern(structure, sampler, colorConfig, colors, cfg, BASKETWEAVE_8X8, 8, 15, primitives);
}

/** 9. CHEVRON ZIGZAG — Angular repeating triangle-wave bands modulated in thickness */
function renderChevron(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const pitch = Math.max(2.6, getBaseCellPitch(structure) * cfg.scale);
  const period = Math.max(8, pitch * (4.4 / cfg.waveFrequency));
  const halfPeriod = period * 0.5;
  const ampPx = pitch * 0.52 * cfg.waveAmplitude;

  const rad = (cfg.angle * Math.PI) / 180;
  const tx = Math.cos(rad);
  const ty = Math.sin(rad);
  const nx = -ty;
  const ny = tx;

  const midX = srcW * 0.5;
  const midY = srcH * 0.5;
  const halfDiag = Math.hypot(srcW, srcH) * 0.5 + pitch;
  const bandSteps = Math.ceil(halfDiag / pitch);
  const legCount = Math.ceil((halfDiag * 2) / halfPeriod);
  const lineCap = cfg.crispEdges ? 'butt' : 'round';
  const lineJoin = cfg.crispEdges ? 'miter' : 'round';

  for (let b = -bandSteps; b <= bandSteps; b++) {
    if (primitives.length >= MAX_PRIMITIVES) break;
    const offset = b * pitch;
    const bx = midX + nx * offset;
    const by = midY + ny * offset;

    let runPts: number[] = [];
    let runStroke = '';
    let runWidth = 0;

    const flushChevronRun = () => {
      if (runPts.length < 4 || primitives.length >= MAX_PRIMITIVES) {
        runPts = [];
        return;
      }
      let d = `M${fmtCoord(runPts[0], cfg.crispEdges)} ${fmtCoord(runPts[1], cfg.crispEdges)}`;
      for (let k = 2; k < runPts.length; k += 2) {
        d += `L${fmtCoord(runPts[k], cfg.crispEdges)} ${fmtCoord(runPts[k + 1], cfg.crispEdges)}`;
      }
      const midIdx = Math.floor(runPts.length / 4) * 2;
      primitives.push({
        type: 'path',
        d,
        anchorX: runPts[midIdx],
        anchorY: runPts[midIdx + 1],
        fill: 'none',
        stroke: runStroke,
        strokeWidth: runWidth,
        lineCap,
        lineJoin,
      });
      runPts = [];
    };

    for (let leg = 0; leg < legCount; leg++) {
      const t0 = -halfDiag + leg * halfPeriod;
      const t1 = t0 + halfPeriod;
      const sign0 = (leg & 1) === 0 ? -1 : 1;
      const sign1 = -sign0;

      const x0 = bx + tx * t0 + nx * (sign0 * ampPx);
      const y0 = by + ty * t0 + ny * (sign0 * ampPx);
      const x1 = bx + tx * t1 + nx * (sign1 * ampPx);
      const y1 = by + ty * t1 + ny * (sign1 * ampPx);
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;

      if (mx < -pitch || mx > srcW + pitch || my < -pitch || my > srcH + pitch) {
        flushChevronRun();
        continue;
      }

      const [r, g, bCh, a] = sampler.sample(mx, my);
      if (a < 10) {
        flushChevronRun();
        continue;
      }

      const tone = computePatternTone(r, g, bCh, colorConfig, colors.isDarkGround, cfg);
      if (tone < 0.03 && cfg.minStroke <= 0.01) {
        flushChevronRun();
        continue;
      }

      const rawWeight = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * pitch * 0.88;
      const sw = quantizeStroke(rawWeight, cfg.crispEdges, 0.45, pitch * 0.98);
      const stroke = resolveMarkColorHex(r, g, bCh, colorConfig, colors, false);

      if (runPts.length > 0 && runStroke === stroke && runWidth === sw && runPts.length < 140) {
        runPts.push(x1, y1);
      } else {
        flushChevronRun();
        runStroke = stroke;
        runWidth = sw;
        runPts = [x0, y0, x1, y1];
      }
    }
    flushChevronRun();
  }
}

/** 10. HEX LATTICE — True staggered hexagonal honeycomb tessellation */
const HEX_UNIT_X = Array.from({ length: 6 }, (_, k) => Math.cos(((60 * k - 30) * Math.PI) / 180));
const HEX_UNIT_Y = Array.from({ length: 6 }, (_, k) => Math.sin(((60 * k - 30) * Math.PI) / 180));

function emitHexagon(
  cx: number,
  cy: number,
  outerR: number,
  tone: number,
  colorHex: string,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  if (tone < 0.04 && cfg.minStroke <= 0.01) return;

  const rDraw = outerR * clamp(0.2 + 0.78 * Math.sqrt(tone), 0.14, 0.96);
  if (rDraw < 0.5) return;

  const pts: number[] = new Array(12);
  for (let k = 0; k < 6; k++) {
    pts[k * 2] = round2(cx + HEX_UNIT_X[k] * rDraw);
    pts[k * 2 + 1] = round2(cy + HEX_UNIT_Y[k] * rDraw);
  }

  // Highlights & midtones render crisp honeycomb rings; deep shadows fill solid hexagons
  if (tone >= 0.74) {
    primitives.push({
      type: 'polygon',
      points: pts,
      fill: colorHex,
    });
  } else {
    const rawSw = (cfg.minStroke + (cfg.maxStroke - cfg.minStroke) * tone) * outerR * 0.48;
    const sw = quantizeStroke(rawSw, cfg.crispEdges, 0.5, Math.max(0.6, rDraw * 0.65));
    primitives.push({
      type: 'polygon',
      points: pts,
      fill: 'none',
      stroke: colorHex,
      strokeWidth: sw,
      lineJoin: cfg.crispEdges ? 'miter' : 'round',
    });
  }
}

function renderHexLattice(
  structure: PixelStructureResult,
  sampler: StructureSampler,
  colorConfig: ColorCoreConfig,
  colors: ResolvedPatternColors,
  cfg: PatternBitmapConfig,
  primitives: VectorPrimitive[]
): void {
  if (structure.kind === 'adaptive') {
    const cells = extractPatternCells(structure);
    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;
      const tone = computePatternTone(c.r, c.g, c.b, colorConfig, colors.isDarkGround, cfg);
      const hex = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);
      const outerR = Math.min(c.width, c.height) * 0.5 * clamp(cfg.scale, 0.5, 1.25);
      emitHexagon(c.cx, c.cy, outerR, tone, hex, cfg, primitives);
    }
    return;
  }

  const srcW = structure.sourceWidth;
  const srcH = structure.sourceHeight;
  const outerR = Math.max(2.2, getBaseCellPitch(structure) * cfg.scale * 0.62);
  const dx = Math.sqrt(3) * outerR;
  const dy = 1.5 * outerR;
  const rows = Math.ceil(srcH / dy) + 1;
  const cols = Math.ceil(srcW / dx) + 1;

  for (let row = 0; row <= rows; row++) {
    if (primitives.length >= MAX_PRIMITIVES) break;
    const cy = row * dy;
    const xShift = (row & 1) === 1 ? dx * 0.5 : 0;
    for (let col = 0; col <= cols; col++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const cx = col * dx + xShift;
      if (cx < -outerR || cx > srcW + outerR || cy < -outerR || cy > srcH + outerR) continue;
      const [r, g, b, a] = sampler.sample(cx, cy);
      if (a < 10) continue;
      const tone = computePatternTone(r, g, b, colorConfig, colors.isDarkGround, cfg);
      const hex = resolveMarkColorHex(r, g, b, colorConfig, colors, false);
      emitHexagon(cx, cy, outerR, tone, hex, cfg, primitives);
    }
  }
}

export const patternBitmapEngine: RenderingEngine<'pattern-bitmap'> = {
  id: 'pattern-bitmap',
  name: 'Pattern Bitmap',
  shortName: 'Pattern Bit',
  family: 'classic-bitmap',
  familyLabel: 'Classic Bitmap',
  description:
    '10 distinct procedural & matrix bitmap screens — Line, Wave, Concentric, Plus/Cross, Hollow Rings, 4-Point Star, Clustered Dot, Basketweave, Chevron, and Hex Lattice.',

  createDefaultConfig(): PatternBitmapConfig {
    return {
      pattern: 'plus-cross',
      scale: 1.0,
      angle: 0,
      contrast: 12,
      gamma: 1.0,
      thresholdBias: 0,
      minStroke: 0.08,
      maxStroke: 0.85,
      waveFrequency: 1.4,
      waveAmplitude: 0.45,
      centerX: 50,
      centerY: 50,
      clusterSize: 8,
      invert: false,
      crispEdges: true,
    };
  },

  validateConfig(config: PatternBitmapConfig): PatternBitmapConfig {
    const minStroke = clamp(Number.isFinite(config.minStroke) ? config.minStroke : 0.08, 0, 0.45);
    const maxStroke = clamp(
      Number.isFinite(config.maxStroke) ? config.maxStroke : 0.85,
      Math.max(0.35, minStroke + 0.05),
      1.0
    );
    const clusterSize: ClusterMatrixSize = config.clusterSize === 4 ? 4 : 8;
    const pattern: PatternBitmapMode = VALID_PATTERN_MODES.has(config.pattern)
      ? config.pattern
      : 'plus-cross';

    return {
      pattern,
      scale: clamp(Number.isFinite(config.scale) ? config.scale : 1.0, 0.5, 2.5),
      angle: clamp(Math.round(Number.isFinite(config.angle) ? config.angle : 0), 0, 180),
      contrast: clamp(Math.round(Number.isFinite(config.contrast) ? config.contrast : 0), -100, 100),
      gamma: clamp(Number.isFinite(config.gamma) ? config.gamma : 1.0, 0.4, 2.4),
      thresholdBias: clamp(
        Math.round(Number.isFinite(config.thresholdBias) ? config.thresholdBias : 0),
        -50,
        50
      ),
      minStroke,
      maxStroke,
      waveFrequency: clamp(
        Number.isFinite(config.waveFrequency) ? config.waveFrequency : 1.4,
        0.5,
        4.0
      ),
      waveAmplitude: clamp(
        Number.isFinite(config.waveAmplitude) ? config.waveAmplitude : 0.45,
        0.05,
        1.0
      ),
      centerX: clamp(Math.round(Number.isFinite(config.centerX) ? config.centerX : 50), 0, 100),
      centerY: clamp(Math.round(Number.isFinite(config.centerY) ? config.centerY : 50), 0, 100),
      clusterSize,
      invert: Boolean(config.invert),
      crispEdges: Boolean(config.crispEdges),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: PatternBitmapConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    const colors = resolvePatternColors(colorConfig, cfg.invert, false);
    const sampler = createStructureSampler(structure);
    const primitives: VectorPrimitive[] = [];

    switch (cfg.pattern) {
      case 'line-screen':
        renderLineScreen(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'wave-line':
        renderWaveLine(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'concentric':
        renderConcentric(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'plus-cross':
        renderPlusCross(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'hollow-ring':
        renderHollowRing(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'diamond-star':
        renderDiamondStar(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'cluster-dot':
        renderClusterDot(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'basketweave':
        renderBasketweave(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'chevron':
        renderChevron(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
      case 'hex-lattice':
        renderHexLattice(structure, sampler, colorConfig, colors, cfg, primitives);
        break;
    }

    return {
      kind: 'vector',
      engineId: this.id,
      structureKind: structure.kind,
      sourceWidth: structure.sourceWidth,
      sourceHeight: structure.sourceHeight,
      cols: structure.kind === 'regular' ? structure.cols : undefined,
      rows: structure.kind === 'regular' ? structure.rows : undefined,
      cellCount: structure.kind === 'adaptive' ? structure.cellCount : undefined,
      adaptiveCellRects: extractAdaptiveCellRects(structure),
      showCellBorders: structure.kind === 'adaptive' ? structure.showCellBorders : undefined,
      crispEdges: cfg.crispEdges,
      backgroundColor: colors.backgroundColor,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
