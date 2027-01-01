import type { ImageBuffer } from '../imageCore/types';
import type { AdaptiveCell, AdaptiveGridConfig, AdaptivePixelGrid } from './types';

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export interface AdaptiveIntegralCache {
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly sumR: Float64Array;
  readonly sumG: Float64Array;
  readonly sumB: Float64Array;
  readonly sumA: Float64Array;
  readonly sumR2: Float64Array;
  readonly sumG2: Float64Array;
  readonly sumB2: Float64Array;
  readonly sumEdge: Float64Array;
}

// WeakMap keyed by the untouched ImageBuffer.data Uint8ClampedArray so dragging
// Adaptive Grid sliders reuses the precomputed integral tables instantaneously.
const integralCacheMap = new WeakMap<Uint8ClampedArray, AdaptiveIntegralCache>();

function getOrBuildIntegralTables(source: ImageBuffer): AdaptiveIntegralCache {
  const cached = integralCacheMap.get(source.data);
  if (cached && cached.width === source.width && cached.height === source.height) {
    return cached;
  }

  const { width, height, data } = source;
  const stride = width + 1;
  const len = stride * (height + 1);

  const sumR = new Float64Array(len);
  const sumG = new Float64Array(len);
  const sumB = new Float64Array(len);
  const sumA = new Float64Array(len);
  const sumR2 = new Float64Array(len);
  const sumG2 = new Float64Array(len);
  const sumB2 = new Float64Array(len);
  const sumEdge = new Float64Array(len);

  // Precompute Rec.709 luminance plane for Sobel gradient magnitude
  const luma = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    luma[i] = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
  }

  for (let y = 0; y < height; y++) {
    let rowR = 0;
    let rowG = 0;
    let rowB = 0;
    let rowA = 0;
    let rowR2 = 0;
    let rowG2 = 0;
    let rowB2 = 0;
    let rowEdge = 0;

    const prevRow = y * stride;
    const curRow = (y + 1) * stride;
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < height ? y + 1 : height - 1;

    for (let x = 0; x < width; x++) {
      const pIdx = (y * width + x) * 4;
      const r = data[pIdx];
      const g = data[pIdx + 1];
      const b = data[pIdx + 2];
      const a = data[pIdx + 3];

      // 3x3 Sobel gradient magnitude (clamped at image borders)
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < width ? x + 1 : width - 1;
      const tl = luma[ym1 * width + xm1];
      const tc = luma[ym1 * width + x];
      const tr = luma[ym1 * width + xp1];
      const ml = luma[y * width + xm1];
      const mr = luma[y * width + xp1];
      const bl = luma[yp1 * width + xm1];
      const bc = luma[yp1 * width + x];
      const br = luma[yp1 * width + xp1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const edgeMag = Math.min(255, Math.hypot(gx, gy) * 0.25);

      rowR += r;
      rowG += g;
      rowB += b;
      rowA += a;
      rowR2 += r * r;
      rowG2 += g * g;
      rowB2 += b * b;
      rowEdge += edgeMag;

      const outIdx = curRow + x + 1;
      const aboveIdx = prevRow + x + 1;
      sumR[outIdx] = sumR[aboveIdx] + rowR;
      sumG[outIdx] = sumG[aboveIdx] + rowG;
      sumB[outIdx] = sumB[aboveIdx] + rowB;
      sumA[outIdx] = sumA[aboveIdx] + rowA;
      sumR2[outIdx] = sumR2[aboveIdx] + rowR2;
      sumG2[outIdx] = sumG2[aboveIdx] + rowG2;
      sumB2[outIdx] = sumB2[aboveIdx] + rowB2;
      sumEdge[outIdx] = sumEdge[aboveIdx] + rowEdge;
    }
  }

  const tables: AdaptiveIntegralCache = {
    width,
    height,
    stride,
    sumR,
    sumG,
    sumB,
    sumA,
    sumR2,
    sumG2,
    sumB2,
    sumEdge,
  };
  integralCacheMap.set(source.data, tables);
  return tables;
}

function queryRectSum(
  table: Float64Array,
  stride: number,
  x: number,
  y: number,
  w: number,
  h: number
): number {
  const x2 = x + w;
  const y2 = y + h;
  return (
    table[y2 * stride + x2] -
    table[y * stride + x2] -
    table[y2 * stride + x] +
    table[y * stride + x]
  );
}

export function normalizeAdaptiveGridConfig(config: AdaptiveGridConfig): AdaptiveGridConfig {
  const minCellSize = Math.round(clampNum(config.minCellSize, 2, 16));
  const maxCellSize = Math.round(clampNum(config.maxCellSize, Math.max(16, minCellSize * 2), 128));
  const detailThreshold = Math.round(clampNum(config.detailThreshold, 4, 64));
  const edgeSensitivity = Math.round(clampNum(config.edgeSensitivity, 0, 100));
  return {
    mode: 'adaptive',
    minCellSize,
    maxCellSize,
    detailThreshold,
    edgeSensitivity,
    showCellBorders: Boolean(config.showCellBorders),
  };
}

export interface AdaptiveTemporalHysteresis {
  readonly prevSplits: ReadonlyMap<string, boolean>;
  readonly nextSplits: Map<string, boolean>;
  /** Deadband around detailThreshold preventing flickering split/merge toggles */
  readonly hysteresisDelta: number;
}

/**
 * Genuine Quadtree Subdivision driven by O(1) integral-image color variance and Sobel edge energy.
 * Produces an explicit array of variable-size rectangular cells covering the full image seamlessly.
 * When `hysteresis` is supplied (Video Mode), previous-frame split decisions are preserved unless
 * local variance/edge energy crosses `detailThreshold ± hysteresisDelta`.
 */
export function buildAdaptiveGrid(
  source: ImageBuffer,
  rawConfig: AdaptiveGridConfig,
  hysteresis?: AdaptiveTemporalHysteresis
): AdaptivePixelGrid {
  const cfg = normalizeAdaptiveGridConfig(rawConfig);
  const { width, height } = source;
  const tables = getOrBuildIntegralTables(source);
  const { stride, sumR, sumG, sumB, sumA, sumR2, sumG2, sumB2, sumEdge } = tables;

  const cells: AdaptiveCell[] = [];
  const edgeWeight = (cfg.edgeSensitivity / 100) * 1.15;
  const threshold = cfg.detailThreshold;
  const minSize = cfg.minCellSize;
  const maxSize = cfg.maxCellSize;
  const hDelta = hysteresis ? Math.max(0, hysteresis.hysteresisDelta) : 0;

  // Iterative stack avoids JS recursion depth limits on extreme image sizes
  const stack: number[] = [0, 0, width, height];

  while (stack.length > 0) {
    const h = stack.pop()!;
    const w = stack.pop()!;
    const y = stack.pop()!;
    const x = stack.pop()!;

    if (w <= 0 || h <= 0) continue;

    const area = w * h;
    const invArea = 1 / area;

    const sR = queryRectSum(sumR, stride, x, y, w, h);
    const sG = queryRectSum(sumG, stride, x, y, w, h);
    const sB = queryRectSum(sumB, stride, x, y, w, h);
    const sA = queryRectSum(sumA, stride, x, y, w, h);

    const meanR = sR * invArea;
    const meanG = sG * invArea;
    const meanB = sB * invArea;
    const meanA = sA * invArea;

    const canSplitX = w >= minSize * 2;
    const canSplitY = h >= minSize * 2;
    const forceSplit = w > maxSize || h > maxSize;

    let shouldSplit = false;
    if (forceSplit && (canSplitX || canSplitY)) {
      shouldSplit = true;
    } else if (canSplitX || canSplitY) {
      const sR2 = queryRectSum(sumR2, stride, x, y, w, h);
      const sG2 = queryRectSum(sumG2, stride, x, y, w, h);
      const sB2 = queryRectSum(sumB2, stride, x, y, w, h);

      const varR = Math.max(0, sR2 * invArea - meanR * meanR);
      const varG = Math.max(0, sG2 * invArea - meanG * meanG);
      const varB = Math.max(0, sB2 * invArea - meanB * meanB);

      // Perceptually weighted RMS color spread across the region
      const colorStd = Math.sqrt(varR * 0.299 + varG * 0.587 + varB * 0.114);
      const meanEdge = queryRectSum(sumEdge, stride, x, y, w, h) * invArea;
      const energy = colorStd + meanEdge * edgeWeight;

      if (hysteresis && hDelta > 0) {
        const key = `${x},${y},${w},${h}`;
        const prev = hysteresis.prevSplits.get(key);
        if (prev === true) {
          shouldSplit = energy >= Math.max(1, threshold - hDelta);
        } else if (prev === false) {
          shouldSplit = energy > threshold + hDelta;
        } else {
          shouldSplit = energy > threshold;
        }
        hysteresis.nextSplits.set(key, shouldSplit);
      } else if (energy > threshold) {
        shouldSplit = true;
      }
    }

    if (shouldSplit) {
      const splitX = canSplitX && (w > maxSize || !canSplitY || w >= h * 0.65);
      const splitY = canSplitY && (h > maxSize || !canSplitX || h >= w * 0.65);

      if (splitX && splitY) {
        const w1 = Math.floor(w / 2);
        const w2 = w - w1;
        const h1 = Math.floor(h / 2);
        const h2 = h - h1;
        // Push in reverse order so top-left is visited first
        stack.push(x + w1, y + h1, w2, h2);
        stack.push(x, y + h1, w1, h2);
        stack.push(x + w1, y, w2, h1);
        stack.push(x, y, w1, h1);
        continue;
      } else if (splitX) {
        const w1 = Math.floor(w / 2);
        const w2 = w - w1;
        stack.push(x + w1, y, w2, h);
        stack.push(x, y, w1, h);
        continue;
      } else if (splitY) {
        const h1 = Math.floor(h / 2);
        const h2 = h - h1;
        stack.push(x, y + h1, w, h2);
        stack.push(x, y, w, h1);
        continue;
      }
    }

    const r = Math.round(clampNum(meanR, 0, 255));
    const g = Math.round(clampNum(meanG, 0, 255));
    const b = Math.round(clampNum(meanB, 0, 255));
    const a = Math.round(clampNum(meanA, 0, 255));
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    cells.push({
      x,
      y,
      width: w,
      height: h,
      r,
      g,
      b,
      a,
      lum,
    });
  }

  return {
    kind: 'adaptive',
    mode: 'adaptive',
    sourceWidth: width,
    sourceHeight: height,
    minCellSize: minSize,
    maxCellSize: maxSize,
    cells,
    cellCount: cells.length,
    showCellBorders: cfg.showCellBorders,
  };
}
