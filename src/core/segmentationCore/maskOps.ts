import type { ImageBuffer } from '../imageCore/types';
import type { MaskRefinementConfig, MaskStrokePoint, SubjectMask } from './types';

export function createEmptyMask(width: number, height: number, fillValue = 0): SubjectMask {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const alpha = new Uint8ClampedArray(safeW * safeH);
  if (fillValue !== 0) {
    alpha.fill(Math.max(0, Math.min(255, Math.round(fillValue))));
  }
  return { width: safeW, height: safeH, alpha };
}

export function cloneMask(mask: SubjectMask): SubjectMask {
  return {
    width: mask.width,
    height: mask.height,
    alpha: new Uint8ClampedArray(mask.alpha),
  };
}

export function invertMask(mask: SubjectMask): SubjectMask {
  const next = new Uint8ClampedArray(mask.alpha.length);
  for (let i = 0; i < mask.alpha.length; i++) {
    next[i] = 255 - mask.alpha[i];
  }
  return { width: mask.width, height: mask.height, alpha: next };
}

export function computeMaskCoverage(mask: SubjectMask): {
  foregroundPixels: number;
  totalPixels: number;
  ratio: number;
} {
  const totalPixels = mask.width * mask.height;
  let foregroundPixels = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (mask.alpha[i] >= 128) foregroundPixels++;
  }
  return {
    foregroundPixels,
    totalPixels,
    ratio: totalPixels > 0 ? foregroundPixels / totalPixels : 0,
  };
}

/**
 * Stamps a smooth anti-aliased brush stroke (capsule polyline) directly into an alpha buffer.
 * Supports soft feathered edges governed by hardness [0..100].
 */
export function stampBrushPolyline(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  points: readonly MaskStrokePoint[],
  radius: number,
  hardness: number,
  mode: 'add' | 'erase'
): void {
  if (points.length === 0) return;
  const r = Math.max(1, radius);
  const hardNorm = Math.max(0, Math.min(1, hardness / 100));
  const innerR = r * (0.1 + 0.88 * hardNorm);
  const invFeather = 1 / Math.max(0.5, r - innerR);

  const stampDisk = (cx: number, cy: number) => {
    const minX = Math.max(0, Math.floor(cx - r - 1));
    const maxX = Math.min(width - 1, Math.ceil(cx + r + 1));
    const minY = Math.max(0, Math.floor(cy - r - 1));
    const maxY = Math.min(height - 1, Math.ceil(cy + r + 1));
    const rSq = r * r;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const dySq = dy * dy;
      const rowOffset = y * width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dSq = dx * dx + dySq;
        if (dSq > rSq) continue;
        const d = Math.sqrt(dSq);
        let weight = 1;
        if (d > innerR) {
          const t = Math.max(0, Math.min(1, (r - d) * invFeather));
          // Smoothstep falloff for soft organic brush transitions
          weight = t * t * (3 - 2 * t);
        }
        const idx = rowOffset + x;
        const cur = alpha[idx];
        if (mode === 'add') {
          const target = Math.round(weight * 255);
          if (target > cur) alpha[idx] = target;
        } else {
          const keep = Math.round((1 - weight) * 255);
          if (keep < cur) alpha[idx] = keep;
        }
      }
    }
  };

  stampDisk(points[0].x, points[0].y);
  const step = Math.max(1, r * 0.25);

  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (dist < 0.01) {
      stampDisk(p1.x, p1.y);
      continue;
    }
    const steps = Math.max(1, Math.ceil(dist / step));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      stampDisk(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t);
    }
  }
}

export function paintBrushStrokeIntoMask(
  mask: SubjectMask,
  points: readonly MaskStrokePoint[],
  radius: number,
  hardness: number,
  mode: 'add' | 'erase'
): SubjectMask {
  const next = cloneMask(mask);
  stampBrushPolyline(next.alpha, next.width, next.height, points, radius, hardness, mode);
  return next;
}

/**
 * Separable O(W*H) morphological dilation (radius > 0) or erosion (radius < 0)
 * using monotonic sliding-window deque extrema.
 */
export function morphologicalDilateErode(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  signedRadius: number
): Uint8ClampedArray {
  const r = Math.min(24, Math.abs(Math.round(signedRadius)));
  if (r === 0) return new Uint8ClampedArray(src);
  const isDilate = signedRadius > 0;

  const temp = new Uint8ClampedArray(width * height);
  const out = new Uint8ClampedArray(width * height);
  const deque = new Int32Array(Math.max(width, height) + 2);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let head = 0;
    let tail = 0;
    // Seed initial window [0..min(width-1, r)]
    const initEnd = Math.min(width - 1, r);
    for (let x = 0; x <= initEnd; x++) {
      const val = src[rowOff + x];
      while (tail > head && (isDilate ? src[rowOff + deque[tail - 1]] <= val : src[rowOff + deque[tail - 1]] >= val)) {
        tail--;
      }
      deque[tail++] = x;
    }
    for (let x = 0; x < width; x++) {
      if (deque[head] < x - r) head++;
      out[rowOff + x] = 0; // unused here; writing to temp
      temp[rowOff + x] = src[rowOff + deque[head]];
      const nextX = x + r + 1;
      if (nextX < width) {
        const val = src[rowOff + nextX];
        while (
          tail > head &&
          (isDilate ? src[rowOff + deque[tail - 1]] <= val : src[rowOff + deque[tail - 1]] >= val)
        ) {
          tail--;
        }
        deque[tail++] = nextX;
      }
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let head = 0;
    let tail = 0;
    const initEnd = Math.min(height - 1, r);
    for (let y = 0; y <= initEnd; y++) {
      const val = temp[y * width + x];
      while (
        tail > head &&
        (isDilate ? temp[deque[tail - 1] * width + x] <= val : temp[deque[tail - 1] * width + x] >= val)
      ) {
        tail--;
      }
      deque[tail++] = y;
    }
    for (let y = 0; y < height; y++) {
      if (deque[head] < y - r) head++;
      out[y * width + x] = temp[deque[head] * width + x];
      const nextY = y + r + 1;
      if (nextY < height) {
        const val = temp[nextY * width + x];
        while (
          tail > head &&
          (isDilate ? temp[deque[tail - 1] * width + x] <= val : temp[deque[tail - 1] * width + x] >= val)
        ) {
          tail--;
        }
        deque[tail++] = nextY;
      }
    }
  }

  return out;
}

/**
 * Fast separable 2-pass box blur (Gaussian approximation) in O(W*H) time.
 */
export function boxBlurAlpha(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.min(24, Math.max(0, Math.round(radius)));
  if (r === 0) return new Uint8ClampedArray(src);

  let cur = new Uint8ClampedArray(src);
  const tmp = new Uint8ClampedArray(width * height);
  const out = new Uint8ClampedArray(width * height);

  for (let pass = 0; pass < 2; pass++) {
    const win = r * 2 + 1;
    // Horizontal
    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      let sum = cur[rowOff] * (r + 1);
      for (let k = 1; k <= r; k++) {
        sum += cur[rowOff + Math.min(width - 1, k)];
      }
      for (let x = 0; x < width; x++) {
        tmp[rowOff + x] = Math.round(sum / win);
        const addIdx = Math.min(width - 1, x + r + 1);
        const subIdx = Math.max(0, x - r);
        sum += cur[rowOff + addIdx] - cur[rowOff + subIdx];
      }
    }
    // Vertical
    for (let x = 0; x < width; x++) {
      let sum = tmp[x] * (r + 1);
      for (let k = 1; k <= r; k++) {
        sum += tmp[Math.min(height - 1, k) * width + x];
      }
      for (let y = 0; y < height; y++) {
        out[y * width + x] = Math.round(sum / win);
        const addY = Math.min(height - 1, y + r + 1);
        const subY = Math.max(0, y - r);
        sum += tmp[addY * width + x] - tmp[subY * width + x];
      }
    }
    cur = new Uint8ClampedArray(out);
  }

  return cur;
}

/**
 * Edge-aware guided feathering: blends blurred alpha with bilateral color-guided weights
 * near boundary pixels so feathering hugs true image edges without haloing across silhouettes.
 */
export function edgeAwareFeatherAlpha(
  alpha: Uint8ClampedArray,
  source: ImageBuffer,
  featherRadius: number
): Uint8ClampedArray {
  const r = Math.min(16, Math.max(0, Math.round(featherRadius)));
  if (r === 0) return new Uint8ClampedArray(alpha);

  const { width, height, data } = source;
  const blurred = boxBlurAlpha(alpha, width, height, r);
  const out = new Uint8ClampedArray(blurred);
  const sampleR = Math.min(4, Math.max(1, Math.round(r * 0.5)));
  const invSigmaColorSq = 1 / (2 * 28 * 28);

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const bVal = blurred[idx];
      // Only run bilateral refinement on boundary band (saves >85% CPU)
      if (bVal <= 3 || bVal >= 252) continue;

      const pIdx = idx * 4;
      const cr = data[pIdx];
      const cg = data[pIdx + 1];
      const cb = data[pIdx + 2];

      let wSum = 0;
      let aSum = 0;
      const y0 = Math.max(0, y - sampleR);
      const y1 = Math.min(height - 1, y + sampleR);
      const x0 = Math.max(0, x - sampleR);
      const x1 = Math.min(width - 1, x + sampleR);

      for (let ny = y0; ny <= y1; ny++) {
        const nRow = ny * width;
        for (let nx = x0; nx <= x1; nx++) {
          const nIdx = nRow + nx;
          const np = nIdx * 4;
          const dr = data[np] - cr;
          const dg = data[np + 1] - cg;
          const db = data[np + 2] - cb;
          const colorDistSq = dr * dr + dg * dg + db * db;
          const w = Math.exp(-colorDistSq * invSigmaColorSq);
          wSum += w;
          aSum += w * blurred[nIdx];
        }
      }

      if (wSum > 1e-4) {
        out[idx] = Math.max(0, Math.min(255, Math.round(aSum / wSum)));
      }
    }
  }

  return out;
}

/**
 * Joint bilateral upsampling from a low-res analysis mask back to full working resolution.
 * Aligns mask transitions cleanly to high-resolution source image contours.
 */
export function jointBilateralUpsampleMask(
  lowAlpha: Uint8ClampedArray,
  lowW: number,
  lowH: number,
  source: ImageBuffer
): Uint8ClampedArray {
  const { width, height, data } = source;
  const out = new Uint8ClampedArray(width * height);
  const scaleX = (lowW - 1) / Math.max(1, width - 1);
  const scaleY = (lowH - 1) / Math.max(1, height - 1);

  // Compute downsampled source RGB to guide bilateral color weights accurately
  const lowRgb = new Uint8ClampedArray(lowW * lowH * 3);
  const invX = width / lowW;
  const invY = height / lowH;
  for (let ly = 0; ly < lowH; ly++) {
    const sy = Math.min(height - 1, Math.floor((ly + 0.5) * invY));
    for (let lx = 0; lx < lowW; lx++) {
      const sx = Math.min(width - 1, Math.floor((lx + 0.5) * invX));
      const si = (sy * width + sx) * 4;
      const li = (ly * lowW + lx) * 3;
      lowRgb[li] = data[si];
      lowRgb[li + 1] = data[si + 1];
      lowRgb[li + 2] = data[si + 2];
    }
  }

  const invSigmaColorSq = 1 / (2 * 24 * 24);

  for (let y = 0; y < height; y++) {
    const fy = y * scaleY;
    const ly0 = Math.floor(fy);
    const ly1 = Math.min(lowH - 1, ly0 + 1);
    const ty = fy - ly0;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const fx = x * scaleX;
      const lx0 = Math.floor(fx);
      const lx1 = Math.min(lowW - 1, lx0 + 1);
      const tx = fx - lx0;

      const a00 = lowAlpha[ly0 * lowW + lx0];
      const a10 = lowAlpha[ly0 * lowW + lx1];
      const a01 = lowAlpha[ly1 * lowW + lx0];
      const a11 = lowAlpha[ly1 * lowW + lx1];

      // Fast path for uniform interior/exterior regions
      if (a00 === a10 && a00 === a01 && a00 === a11) {
        out[rowOff + x] = a00;
        continue;
      }

      const pIdx = (rowOff + x) * 4;
      const cr = data[pIdx];
      const cg = data[pIdx + 1];
      const cb = data[pIdx + 2];

      let wSum = 0;
      let aSum = 0;

      const samples: [number, number, number][] = [
        [lx0, ly0, (1 - tx) * (1 - ty)],
        [lx1, ly0, tx * (1 - ty)],
        [lx0, ly1, (1 - tx) * ty],
        [lx1, ly1, tx * ty],
      ];

      for (let k = 0; k < 4; k++) {
        const [slx, sly, sw] = samples[k];
        const li = sly * lowW + slx;
        const cOff = li * 3;
        const dr = lowRgb[cOff] - cr;
        const dg = lowRgb[cOff + 1] - cg;
        const db = lowRgb[cOff + 2] - cb;
        const w = (sw + 0.05) * Math.exp(-(dr * dr + dg * dg + db * db) * invSigmaColorSq);
        wSum += w;
        aSum += w * lowAlpha[li];
      }

      out[rowOff + x] = wSum > 1e-5 ? Math.max(0, Math.min(255, Math.round(aSum / wSum))) : a00;
    }
  }

  return out;
}

/**
 * Applies non-destructive Expand/Contract + edge-aware Feather refinement onto a base SubjectMask.
 */
export function applyMaskRefinement(
  baseMask: SubjectMask,
  source: ImageBuffer,
  refinement: MaskRefinementConfig
): SubjectMask {
  const expand = Math.max(-12, Math.min(12, Math.round(refinement.expandContract)));
  const feather = Math.max(0, Math.min(16, Math.round(refinement.feather)));
  if (expand === 0 && feather === 0) {
    return baseMask;
  }

  let alpha: Uint8ClampedArray = baseMask.alpha;
  if (expand !== 0) {
    alpha = morphologicalDilateErode(alpha, baseMask.width, baseMask.height, expand);
  }
  if (feather > 0) {
    alpha = edgeAwareFeatherAlpha(alpha, source, feather);
  }

  return {
    width: baseMask.width,
    height: baseMask.height,
    alpha,
  };
}
