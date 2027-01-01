import type { ImageBuffer } from '../imageCore/types';
import {
  boxBlurAlpha,
  jointBilateralUpsampleMask,
  morphologicalDilateErode,
  stampBrushPolyline,
} from './maskOps';
import type { AssistedSegmentationResult, ScribbleStroke } from './types';

interface ColorCluster {
  r: number;
  g: number;
  b: number;
  count: number;
}

/** Fast binary min-heap for edge-weighted Geodesic / Watershed Dijkstra distance transform */
class MinHeap {
  private nodes: Int32Array;
  private dists: Float32Array;
  public size = 0;

  constructor(capacity: number) {
    this.nodes = new Int32Array(capacity);
    this.dists = new Float32Array(capacity);
  }

  push(node: number, dist: number): void {
    let i = this.size++;
    if (i >= this.nodes.length) {
      const nextCap = this.nodes.length * 2;
      const nextNodes = new Int32Array(nextCap);
      const nextDists = new Float32Array(nextCap);
      nextNodes.set(this.nodes);
      nextDists.set(this.dists);
      this.nodes = nextNodes;
      this.dists = nextDists;
    }
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.dists[parent] <= dist) break;
      this.nodes[i] = this.nodes[parent];
      this.dists[i] = this.dists[parent];
      i = parent;
    }
    this.nodes[i] = node;
    this.dists[i] = dist;
  }

  pop(): { node: number; dist: number } {
    const topNode = this.nodes[0];
    const topDist = this.dists[0];
    this.size--;
    if (this.size > 0) {
      const lastNode = this.nodes[this.size];
      const lastDist = this.dists[this.size];
      let i = 0;
      const half = this.size >> 1;
      while (i < half) {
        let child = (i << 1) + 1;
        const right = child + 1;
        if (right < this.size && this.dists[right] < this.dists[child]) {
          child = right;
        }
        if (lastDist <= this.dists[child]) break;
        this.nodes[i] = this.nodes[child];
        this.dists[i] = this.dists[child];
        i = child;
      }
      this.nodes[i] = lastNode;
      this.dists[i] = lastDist;
    }
    return { node: topNode, dist: topDist };
  }
}

function colorDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11;
}

function buildColorModel(rgb: Float32Array, indices: readonly number[], k: number): ColorCluster[] {
  if (indices.length === 0) return [{ r: 128, g: 128, b: 128, count: 1 }];
  const actualK = Math.min(k, indices.length);
  const clusters: ColorCluster[] = [];

  for (let c = 0; c < actualK; c++) {
    const p = indices[Math.floor((c * indices.length) / actualK)] * 3;
    clusters.push({ r: rgb[p], g: rgb[p + 1], b: rgb[p + 2], count: 0 });
  }

  const sr = new Float64Array(actualK);
  const sg = new Float64Array(actualK);
  const sb = new Float64Array(actualK);
  const cnt = new Int32Array(actualK);

  for (let iter = 0; iter < 5; iter++) {
    sr.fill(0);
    sg.fill(0);
    sb.fill(0);
    cnt.fill(0);

    for (let i = 0; i < indices.length; i++) {
      const p = indices[i] * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c++) {
        const d = colorDistSq(r, g, b, clusters[c].r, clusters[c].g, clusters[c].b);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sr[best] += r;
      sg[best] += g;
      sb[best] += b;
      cnt[best]++;
    }

    for (let c = 0; c < actualK; c++) {
      if (cnt[c] > 0) {
        clusters[c].r = sr[c] / cnt[c];
        clusters[c].g = sg[c] / cnt[c];
        clusters[c].b = sb[c] / cnt[c];
        clusters[c].count = cnt[c];
      }
    }
  }

  return clusters.filter((c) => c.count > 0);
}

function minModelDistance(r: number, g: number, b: number, model: readonly ColorCluster[]): number {
  let best = Infinity;
  for (let i = 0; i < model.length; i++) {
    const d = colorDistSq(r, g, b, model[i].r, model[i].g, model[i].b);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * Computes edge-weighted Geodesic distance from a set of seed pixels across the image grid.
 * Crossing high-contrast image edges incurs high cost, snapping boundaries accurately to object contours.
 */
function computeGeodesicDistance(
  rgb: Float32Array,
  width: number,
  height: number,
  seeds: readonly number[],
  model: readonly ColorCluster[]
): Float32Array {
  const total = width * height;
  const dist = new Float32Array(total);
  dist.fill(1e9);

  const heap = new MinHeap(Math.max(1024, seeds.length * 4));
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    if (dist[s] > 0) {
      dist[s] = 0;
      heap.push(s, 0);
    }
  }

  const dirs = [-1, 1, -width, width];

  while (heap.size > 0) {
    const { node: u, dist: dU } = heap.pop();
    if (dU > dist[u]) continue;

    const ux = u % width;
    const uy = (u - ux) / width;
    const uOff = u * 3;
    const ur = rgb[uOff];
    const ug = rgb[uOff + 1];
    const ub = rgb[uOff + 2];

    for (let k = 0; k < 4; k++) {
      if (k === 0 && ux === 0) continue;
      if (k === 1 && ux === width - 1) continue;
      if (k === 2 && uy === 0) continue;
      if (k === 3 && uy === height - 1) continue;

      const v = u + dirs[k];
      const vOff = v * 3;
      const vr = rgb[vOff];
      const vg = rgb[vOff + 1];
      const vb = rgb[vOff + 2];

      // Edge-gradient cost + mild appearance model likelihood + tiny spatial step
      const gradCost = Math.sqrt(colorDistSq(ur, ug, ub, vr, vg, vb));
      const modelCost = minModelDistance(vr, vg, vb, model) * 0.18;
      const stepCost = 0.8 + gradCost * 1.45 + modelCost;
      const alt = dU + stepCost;

      if (alt < dist[v]) {
        dist[v] = alt;
        heap.push(v, alt);
      }
    }
  }

  return dist;
}

/**
 * Classical Interactive FG/BG Scribble Segmentation:
 * Combines GrabCut-style iterative color appearance clustering with Edge-Weighted Geodesic
 * Watershed propagation + Potts MRF smoothness regularization respecting hard user strokes.
 */
export function runAssistedSegmentation(
  source: ImageBuffer,
  strokes: readonly ScribbleStroke[]
): AssistedSegmentationResult {
  const t0 = performance.now();
  const maxDim = 220;
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
  const w = Math.max(16, Math.round(source.width * scale));
  const h = Math.max(16, Math.round(source.height * scale));
  const total = w * h;

  // Downsample RGB cleanly
  const rgb = new Float32Array(total * 3);
  const sxStep = source.width / w;
  const syStep = source.height / h;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(source.height - 1, Math.floor((y + 0.5) * syStep));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(source.width - 1, Math.floor((x + 0.5) * sxStep));
      const si = (sy * source.width + sx) * 4;
      const di = (y * w + x) * 3;
      rgb[di] = source.data[si];
      rgb[di + 1] = source.data[si + 1];
      rgb[di + 2] = source.data[si + 2];
    }
  }

  // Rasterize FG and BG scribble masks onto analysis grid
  const fgSeedBuf = new Uint8ClampedArray(total);
  const bgSeedBuf = new Uint8ClampedArray(total);

  for (let i = 0; i < strokes.length; i++) {
    const st = strokes[i];
    const scaledPts = st.points.map((p) => ({ x: p.x * scale, y: p.y * scale }));
    const scaledRadius = Math.max(1.5, st.radius * scale);
    if (st.kind === 'fg') {
      stampBrushPolyline(fgSeedBuf, w, h, scaledPts, scaledRadius, 100, 'add');
    } else {
      stampBrushPolyline(bgSeedBuf, w, h, scaledPts, scaledRadius, 100, 'add');
    }
  }

  const fgSeeds: number[] = [];
  const bgSeeds: number[] = [];
  // Hard constraint map: 1 = hard FG, -1 = hard BG, 0 = unknown
  const hardConstraint = new Int8Array(total);

  for (let i = 0; i < total; i++) {
    if (fgSeedBuf[i] >= 128 && bgSeedBuf[i] < 128) {
      fgSeeds.push(i);
      hardConstraint[i] = 1;
    } else if (bgSeedBuf[i] >= 128) {
      bgSeeds.push(i);
      hardConstraint[i] = -1;
    }
  }

  // If user only drew FG strokes without BG strokes, automatically seed border corners as BG priors
  if (fgSeeds.length > 0 && bgSeeds.length === 0) {
    for (let x = 0; x < w; x += 2) {
      if (hardConstraint[x] === 0) bgSeeds.push(x);
      const bot = (h - 1) * w + x;
      if (hardConstraint[bot] === 0) bgSeeds.push(bot);
    }
    for (let y = 0; y < h; y += 2) {
      const left = y * w;
      const right = y * w + (w - 1);
      if (hardConstraint[left] === 0) bgSeeds.push(left);
      if (hardConstraint[right] === 0) bgSeeds.push(right);
    }
  }

  // If no valid FG seeds exist at all, return empty mask
  if (fgSeeds.length === 0 || bgSeeds.length === 0) {
    return {
      mask: {
        width: source.width,
        height: source.height,
        alpha: new Uint8ClampedArray(source.width * source.height),
      },
      foregroundRatio: 0,
      computeMs: performance.now() - t0,
    };
  }

  // 1. Initial GrabCut-style color models from user strokes
  let fgModel = buildColorModel(rgb, fgSeeds, 5);
  let bgModel = buildColorModel(rgb, bgSeeds, 5);

  // 2. Edge-weighted Geodesic Distance Transform from FG vs BG seeds
  const geoFg = computeGeodesicDistance(rgb, w, h, fgSeeds, fgModel);
  const geoBg = computeGeodesicDistance(rgb, w, h, bgSeeds, bgModel);

  // Initial labeling combining geodesic watershed + color model likelihood
  const labels = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (hardConstraint[i] === 1) {
      labels[i] = 1;
    } else if (hardConstraint[i] === -1) {
      labels[i] = 0;
    } else {
      const off = i * 3;
      const dFg = minModelDistance(rgb[off], rgb[off + 1], rgb[off + 2], fgModel);
      const dBg = minModelDistance(rgb[off], rgb[off + 1], rgb[off + 2], bgModel);
      const scoreFg = geoFg[i] + dFg * 0.65;
      const scoreBg = geoBg[i] + dBg * 0.65;
      labels[i] = scoreFg <= scoreBg ? 1 : 0;
    }
  }

  // 3. Iterative GrabCut-style color model re-estimation + edge-preserving Potts MRF smoothness refinement
  const invTwoSigmaEdge = 1 / (2 * 26 * 26);

  for (let iter = 0; iter < 3; iter++) {
    // Subsample current FG / BG regions to refine color clusters
    const curFgIdx: number[] = [...fgSeeds];
    const curBgIdx: number[] = [...bgSeeds];
    for (let i = 0; i < total; i += 3) {
      if (labels[i] === 1) curFgIdx.push(i);
      else curBgIdx.push(i);
    }
    fgModel = buildColorModel(rgb, curFgIdx, 5);
    bgModel = buildColorModel(rgb, curBgIdx, 5);

    const nextLabels = new Uint8Array(labels);
    for (let y = 1; y < h - 1; y++) {
      const rowOff = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = rowOff + x;
        if (hardConstraint[i] !== 0) continue;

        const off = i * 3;
        const r = rgb[off];
        const g = rgb[off + 1];
        const b = rgb[off + 2];

        const dataFg = minModelDistance(r, g, b, fgModel) * 0.55 + geoFg[i] * 0.45;
        const dataBg = minModelDistance(r, g, b, bgModel) * 0.55 + geoBg[i] * 0.45;

        // Edge-aware 4-neighbor Potts smoothness term (strong across similar colors, weak across real edges)
        let smoothFg = 0;
        let smoothBg = 0;
        const nbrs = [i - 1, i + 1, i - w, i + w];
        for (let k = 0; k < 4; k++) {
          const n = nbrs[k];
          const nOff = n * 3;
          const cDiffSq = colorDistSq(r, g, b, rgb[nOff], rgb[nOff + 1], rgb[nOff + 2]);
          const edgeW = 14 * Math.exp(-cDiffSq * invTwoSigmaEdge);
          if (labels[n] === 1) smoothBg += edgeW;
          else smoothFg += edgeW;
        }

        nextLabels[i] = dataFg + smoothFg <= dataBg + smoothBg ? 1 : 0;
      }
    }
    labels.set(nextLabels);
  }

  // Convert to alpha & clean tiny isolated specks with light morphological open/close
  let lowAlpha: Uint8ClampedArray = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) {
    lowAlpha[i] = labels[i] === 1 ? 255 : 0;
  }
  lowAlpha = morphologicalDilateErode(lowAlpha, w, h, 1);
  lowAlpha = morphologicalDilateErode(lowAlpha, w, h, -1);
  // Re-enforce hard user seeds after smoothing
  for (let i = 0; i < total; i++) {
    if (hardConstraint[i] === 1) lowAlpha[i] = 255;
    else if (hardConstraint[i] === -1) lowAlpha[i] = 0;
  }
  lowAlpha = boxBlurAlpha(lowAlpha, w, h, 1);

  // Upsample cleanly with joint bilateral edge-snapping
  const fullAlpha = jointBilateralUpsampleMask(lowAlpha, w, h, source);

  let fgCount = 0;
  for (let i = 0; i < fullAlpha.length; i++) {
    if (fullAlpha[i] >= 128) fgCount++;
  }

  return {
    mask: {
      width: source.width,
      height: source.height,
      alpha: fullAlpha,
    },
    foregroundRatio: fullAlpha.length > 0 ? fgCount / fullAlpha.length : 0,
    computeMs: performance.now() - t0,
  };
}
