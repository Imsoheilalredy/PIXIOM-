import type { ImageBuffer } from '../imageCore/types';
import {
  boxBlurAlpha,
  jointBilateralUpsampleMask,
  morphologicalDilateErode,
} from './maskOps';
import type {
  AutomaticSegmentationOptions,
  AutomaticSegmentationResult,
  SegmentationConfidence,
} from './types';

interface Cluster3 {
  r: number;
  g: number;
  b: number;
  count: number;
}

/** Downsamples source ImageBuffer cleanly to a fast classical-CV analysis grid */
function downsampleForAnalysis(
  source: ImageBuffer,
  maxDim: number
): { width: number; height: number; rgb: Float32Array } {
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
  const w = Math.max(16, Math.round(source.width * scale));
  const h = Math.max(16, Math.round(source.height * scale));
  const rgb = new Float32Array(w * h * 3);

  const sxStep = source.width / w;
  const syStep = source.height / h;

  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * syStep);
    const y1 = Math.max(y0 + 1, Math.min(source.height, Math.floor((y + 1) * syStep)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sxStep);
      const x1 = Math.max(x0 + 1, Math.min(source.width, Math.floor((x + 1) * sxStep)));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        const rowOff = sy * source.width;
        for (let sx = x0; sx < x1; sx++) {
          const idx = (rowOff + sx) * 4;
          sr += source.data[idx];
          sg += source.data[idx + 1];
          sb += source.data[idx + 2];
          count++;
        }
      }
      const inv = count > 0 ? 1 / count : 1;
      const dst = (y * w + x) * 3;
      rgb[dst] = sr * inv;
      rgb[dst + 1] = sg * inv;
      rgb[dst + 2] = sb * inv;
    }
  }

  return { width: w, height: h, rgb };
}

/** Perceptual weighted squared RGB distance (fast approximation of CIE Lab) */
function perceptualDistSq(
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
  const rMean = (r1 + r2) * 0.5;
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

/** Deterministic k-means color clustering for border background modeling */
function clusterColors(samples: Float32Array, sampleCount: number, k: number): Cluster3[] {
  if (sampleCount === 0) return [{ r: 0, g: 0, b: 0, count: 1 }];
  const actualK = Math.min(k, sampleCount);
  const centroids: Cluster3[] = [];

  // Deterministic evenly-spaced seed initialization
  for (let i = 0; i < actualK; i++) {
    const si = Math.floor((i * sampleCount) / actualK) * 3;
    centroids.push({ r: samples[si], g: samples[si + 1], b: samples[si + 2], count: 0 });
  }

  const sumR = new Float64Array(actualK);
  const sumG = new Float64Array(actualK);
  const sumB = new Float64Array(actualK);
  const counts = new Int32Array(actualK);

  for (let iter = 0; iter < 6; iter++) {
    sumR.fill(0);
    sumG.fill(0);
    sumB.fill(0);
    counts.fill(0);

    for (let i = 0; i < sampleCount; i++) {
      const off = i * 3;
      const r = samples[off];
      const g = samples[off + 1];
      const b = samples[off + 2];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c++) {
        const d = perceptualDistSq(r, g, b, centroids[c].r, centroids[c].g, centroids[c].b);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sumR[best] += r;
      sumG[best] += g;
      sumB[best] += b;
      counts[best]++;
    }

    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        centroids[c].r = sumR[c] / counts[c];
        centroids[c].g = sumG[c] / counts[c];
        centroids[c].b = sumB[c] / counts[c];
        centroids[c].count = counts[c];
      }
    }
  }

  return centroids.filter((c) => c.count > 0);
}

/** Otsu threshold over [0..255] histogram */
function computeSaliencyOtsu(saliency: Uint8ClampedArray): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < saliency.length; i++) hist[saliency[i]]++;

  const total = saliency.length;
  let sumTotal = 0;
  for (let i = 0; i < 256; i++) sumTotal += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 110;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumTotal - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }

  return bestT;
}

/**
 * Keeps the primary coherent foreground component (plus secondary significant subject parts)
 * and fills internal background holes not connected to the image border.
 */
function filterComponentsAndFillHoles(
  binary: Uint8Array,
  saliency: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  const labels = new Int32Array(total);
  const queue = new Int32Array(total);

  interface CompStats {
    id: number;
    area: number;
    score: number;
    borderTouches: number;
  }
  const comps: CompStats[] = [];
  let nextLabel = 1;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const maxR = Math.hypot(cx, cy);

  for (let i = 0; i < total; i++) {
    if (binary[i] === 0 || labels[i] !== 0) continue;
    const id = nextLabel++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = id;

    let area = 0;
    let weightedSal = 0;
    let borderTouches = 0;

    while (head < tail) {
      const p = queue[head++];
      const px = p % width;
      const py = (p - px) / width;
      area++;
      if (px === 0 || py === 0 || px === width - 1 || py === height - 1) {
        borderTouches++;
      }
      const distNorm = Math.hypot(px - cx, py - cy) / Math.max(1, maxR);
      const centerW = 1.25 - 0.55 * distNorm;
      weightedSal += (saliency[p] / 255) * centerW;

      if (px > 0 && binary[p - 1] && labels[p - 1] === 0) {
        labels[p - 1] = id;
        queue[tail++] = p - 1;
      }
      if (px < width - 1 && binary[p + 1] && labels[p + 1] === 0) {
        labels[p + 1] = id;
        queue[tail++] = p + 1;
      }
      if (py > 0 && binary[p - width] && labels[p - width] === 0) {
        labels[p - width] = id;
        queue[tail++] = p - width;
      }
      if (py < height - 1 && binary[p + width] && labels[p + width] === 0) {
        labels[p + width] = id;
        queue[tail++] = p + width;
      }
    }

    const borderPenalty = Math.max(0.35, 1 - (borderTouches / Math.max(1, width + height)) * 1.4);
    comps.push({
      id,
      area,
      score: weightedSal * borderPenalty,
      borderTouches,
    });
  }

  if (comps.length === 0) {
    return new Uint8ClampedArray(total);
  }

  comps.sort((a, b) => b.score - a.score);
  const primary = comps[0];
  const keptIds = new Set<number>([primary.id]);

  // Keep substantial coherent secondary subject parts (>= 18% of primary score & not tiny specks)
  const minArea = Math.max(12, Math.floor(total * 0.004));
  for (let i = 1; i < comps.length; i++) {
    if (comps[i].area >= minArea && comps[i].score >= primary.score * 0.22) {
      keptIds.add(comps[i].id);
    }
  }

  const fgMask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (keptIds.has(labels[i])) fgMask[i] = 1;
  }

  // Flood-fill background from all 4 borders to fill enclosed interior holes
  const bgVisited = new Uint8Array(total);
  let head = 0;
  let tail = 0;
  const seedBg = (idx: number) => {
    if (fgMask[idx] === 0 && bgVisited[idx] === 0) {
      bgVisited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    seedBg(x);
    seedBg((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seedBg(y * width);
    seedBg(y * width + (width - 1));
  }

  while (head < tail) {
    const p = queue[head++];
    const px = p % width;
    const py = (p - px) / width;
    if (px > 0) seedBg(p - 1);
    if (px < width - 1) seedBg(p + 1);
    if (py > 0) seedBg(p - width);
    if (py < height - 1) seedBg(p + width);
  }

  // Anything not reachable from borders as background becomes solid foreground (fills internal holes)
  const alpha = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) {
    alpha[i] = bgVisited[i] === 1 ? 0 : 255;
  }

  return alpha;
}

/**
 * Classical Automatic Subject Selection:
 * 1. Perimeter & corner k-means background color modeling
 * 2. Center-weighted perceptual contrast saliency map
 * 3. Otsu-guided sensitivity thresholding
 * 4. Connected-component filtering & interior hole filling
 * 5. Morphological smoothing + joint bilateral edge-aware upsampling
 */
export function runAutomaticSegmentation(
  source: ImageBuffer,
  options: AutomaticSegmentationOptions
): AutomaticSegmentationResult {
  const t0 = performance.now();
  const sensitivity = Math.max(0, Math.min(100, Math.round(options.sensitivity)));
  const analysis = downsampleForAnalysis(source, 220);
  const { width: w, height: h, rgb } = analysis;
  const total = w * h;

  // 1. Collect border + corner samples (outer ~7% perimeter)
  const marginX = Math.max(2, Math.round(w * 0.07));
  const marginY = Math.max(2, Math.round(h * 0.07));
  const borderBuf: number[] = [];

  for (let y = 0; y < h; y++) {
    const isTopBot = y < marginY || y >= h - marginY;
    for (let x = 0; x < w; x++) {
      if (isTopBot || x < marginX || x >= w - marginX) {
        const off = (y * w + x) * 3;
        borderBuf.push(rgb[off], rgb[off + 1], rgb[off + 2]);
      }
    }
  }

  const borderSamples = new Float32Array(borderBuf);
  const borderCount = borderSamples.length / 3;
  const bgClusters = clusterColors(borderSamples, borderCount, 4);

  // Measure border color spread to assess background complexity / confidence
  let borderSpreadSum = 0;
  for (let i = 0; i < borderCount; i++) {
    const off = i * 3;
    let bestD = Infinity;
    for (let c = 0; c < bgClusters.length; c++) {
      const d = perceptualDistSq(
        borderSamples[off],
        borderSamples[off + 1],
        borderSamples[off + 2],
        bgClusters[c].r,
        bgClusters[c].g,
        bgClusters[c].b
      );
      if (d < bestD) bestD = d;
    }
    borderSpreadSum += Math.sqrt(bestD);
  }
  const meanBorderSpread = borderCount > 0 ? borderSpreadSum / borderCount : 0;

  // 2. Compute center-weighted contrast saliency map
  const rawSal = new Float32Array(total);
  let maxSal = 1e-4;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const invRx = 1 / Math.max(1, cx);
  const invRy = 1 / Math.max(1, cy);

  for (let y = 0; y < h; y++) {
    const dy = (y - cy) * invRy;
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) * invRx;
      const off = (y * w + x) * 3;
      const r = rgb[off];
      const g = rgb[off + 1];
      const b = rgb[off + 2];

      let minDistSq = Infinity;
      for (let c = 0; c < bgClusters.length; c++) {
        const d = perceptualDistSq(r, g, b, bgClusters[c].r, bgClusters[c].g, bgClusters[c].b);
        if (d < minDistSq) minDistSq = d;
      }

      const colorContrast = Math.sqrt(minDistSq);
      // Gentle radial center prior (does not zero out subjects reaching image edges)
      const radialSq = dx * dx + dy * dy;
      const centerWeight = 0.72 + 0.42 * Math.exp(-radialSq * 0.75);
      const val = colorContrast * centerWeight;
      rawSal[y * w + x] = val;
      if (val > maxSal) maxSal = val;
    }
  }

  // Normalize saliency [0..255] and gently smooth noise
  const salU8 = new Uint8ClampedArray(total);
  const invMax = 255 / maxSal;
  for (let i = 0; i < total; i++) {
    salU8[i] = Math.max(0, Math.min(255, Math.round(rawSal[i] * invMax)));
  }
  const smoothSal = boxBlurAlpha(salU8, w, h, 2);

  // 3. Otsu threshold modulated cleanly by user Sensitivity [0..100]
  const otsuT = computeSaliencyOtsu(smoothSal);
  // sensitivity 50 -> otsuT; 100 -> softer threshold (captures more); 0 -> stricter threshold
  const shift = (50 - sensitivity) * 1.15;
  const threshold = Math.max(12, Math.min(242, Math.round(otsuT + shift)));

  const binary = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    binary[i] = smoothSal[i] >= threshold ? 1 : 0;
  }

  // 4. Connected-component filtering & interior hole filling
  let cleanAlpha = filterComponentsAndFillHoles(binary, smoothSal, w, h);

  // 5. Morphological closing (dilate -> erode) to bridge small boundary gaps, then soft edge anti-aliasing
  cleanAlpha = morphologicalDilateErode(cleanAlpha, w, h, 2);
  cleanAlpha = morphologicalDilateErode(cleanAlpha, w, h, -2);
  cleanAlpha = boxBlurAlpha(cleanAlpha, w, h, 1);

  // 6. Joint bilateral edge-aware upsample back to full image resolution
  const fullAlpha = jointBilateralUpsampleMask(cleanAlpha, w, h, source);

  let fgCount = 0;
  for (let i = 0; i < fullAlpha.length; i++) {
    if (fullAlpha[i] >= 128) fgCount++;
  }
  const foregroundRatio = fullAlpha.length > 0 ? fgCount / fullAlpha.length : 0;

  let confidence: SegmentationConfidence = 'high';
  if (
    foregroundRatio < 0.03 ||
    foregroundRatio > 0.90 ||
    meanBorderSpread > 78 ||
    maxSal < 55
  ) {
    confidence = 'low';
  } else if (meanBorderSpread > 48 || foregroundRatio > 0.78) {
    confidence = 'medium';
  }

  return {
    mask: {
      width: source.width,
      height: source.height,
      alpha: fullAlpha,
    },
    confidence,
    foregroundRatio,
    computeMs: performance.now() - t0,
  };
}
