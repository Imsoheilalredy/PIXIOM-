import type { ImageBuffer } from '../imageCore/types';
import { clamp, rgbLuminance255, rgbToHex } from './colorProcessor';

interface ColorBucket {
  pixels: Uint8Array; // packed [r0, g0, b0, r1, g1, b1, ...]
  count: number;
  channelRange: number;
  splitChannel: 0 | 1 | 2;
}

function createBucket(pixels: Uint8Array, count: number): ColorBucket {
  let minR = 255;
  let maxR = 0;
  let minG = 255;
  let maxG = 0;
  let minB = 255;
  let maxB = 0;

  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const r = pixels[o];
    const g = pixels[o + 1];
    const b = pixels[o + 2];
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (g < minG) minG = g;
    if (g > maxG) maxG = g;
    if (b < minB) minB = b;
    if (b > maxB) maxB = b;
  }

  // Perceptually weighted channel spans so green/luminance nuances split cleanly
  const rSpan = (maxR - minR) * 0.299;
  const gSpan = (maxG - minG) * 0.587;
  const bSpan = (maxB - minB) * 0.114;

  let splitChannel: 0 | 1 | 2 = 0;
  let channelRange = rSpan;
  if (gSpan >= rSpan && gSpan >= bSpan) {
    splitChannel = 1;
    channelRange = gSpan;
  } else if (bSpan >= rSpan && bSpan >= gSpan) {
    splitChannel = 2;
    channelRange = bSpan;
  }

  return { pixels, count, channelRange, splitChannel };
}

function splitBucketMedian(bucket: ColorBucket): [ColorBucket, ColorBucket] {
  const { pixels, count, splitChannel } = bucket;

  // Counting-sort by the widest channel (0..255) in O(N) time — much faster than JS Array.sort!
  const hist = new Uint32Array(256);
  for (let i = 0; i < count; i++) {
    hist[pixels[i * 3 + splitChannel]]++;
  }

  // Find median split value
  const half = Math.floor(count / 2);
  let cumulative = 0;
  let medianVal = 128;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= half) {
      medianVal = v;
      break;
    }
  }

  // Count exact left size; ensure neither half is empty when distinct values exist
  let leftCount = 0;
  for (let i = 0; i < count; i++) {
    if (pixels[i * 3 + splitChannel] <= medianVal) leftCount++;
  }
  if (leftCount === count) {
    leftCount = 0;
    for (let i = 0; i < count; i++) {
      if (pixels[i * 3 + splitChannel] < medianVal) leftCount++;
    }
  }
  if (leftCount === 0 || leftCount === count) {
    leftCount = half;
  }

  const rightCount = count - leftCount;
  const leftPixels = new Uint8Array(leftCount * 3);
  const rightPixels = new Uint8Array(rightCount * 3);

  let li = 0;
  let ri = 0;
  const useStrictLess = leftCount < cumulative;
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const val = pixels[o + splitChannel];
    const goLeft =
      (useStrictLess ? val < medianVal : val <= medianVal) && li < leftCount;
    if (goLeft || ri >= rightCount) {
      const lo = li * 3;
      leftPixels[lo] = pixels[o];
      leftPixels[lo + 1] = pixels[o + 1];
      leftPixels[lo + 2] = pixels[o + 2];
      li++;
    } else {
      const ro = ri * 3;
      rightPixels[ro] = pixels[o];
      rightPixels[ro + 1] = pixels[o + 1];
      rightPixels[ro + 2] = pixels[o + 2];
      ri++;
    }
  }

  return [createBucket(leftPixels, li), createBucket(rightPixels, ri)];
}

/**
 * Extracts a dominant color palette from an untouched ImageBuffer using deterministic
 * Median Cut quantization with O(N) histogram median partitioning.
 * Returns 2..32 hex colors ordered from darkest to lightest luminance.
 */
export function extractPaletteMedianCut(source: ImageBuffer, desiredCount: number): string[] {
  const targetCount = Math.round(clamp(desiredCount, 2, 32));
  const { width, height, data } = source;
  const totalPixels = width * height;
  if (totalPixels === 0) return ['#0a0d14', '#edf2fb'];

  // Uniform deterministic sampling up to ~24,000 pixels for sub-10ms responsiveness
  const maxSamples = 24000;
  const stride = Math.max(1, Math.floor(totalPixels / maxSamples));

  const temp: number[] = [];
  for (let i = 0; i < totalPixels; i += stride) {
    const idx = i * 4;
    if (data[idx + 3] < 16) continue; // ignore fully transparent pixels
    temp.push(data[idx], data[idx + 1], data[idx + 2]);
  }

  const sampleCount = Math.floor(temp.length / 3);
  if (sampleCount === 0) return ['#0a0d14', '#edf2fb'];

  const initialPixels = new Uint8Array(temp);
  const buckets: ColorBucket[] = [createBucket(initialPixels, sampleCount)];

  while (buckets.length < targetCount) {
    // Pick splittable bucket with highest perceptual range * log(count) priority
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      if (b.count < 2 || b.channelRange <= 0.5) continue;
      const score = b.channelRange * Math.log2(b.count + 1);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const chosen = buckets.splice(bestIdx, 1)[0];
    const [left, right] = splitBucketMedian(chosen);
    if (left.count > 0) buckets.push(left);
    if (right.count > 0) buckets.push(right);
  }

  // Average each bucket into its representative color
  const reps: { hex: string; lum: number }[] = [];
  const seen = new Set<string>();

  for (const b of buckets) {
    if (b.count === 0) continue;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let i = 0; i < b.count; i++) {
      const o = i * 3;
      sr += b.pixels[o];
      sg += b.pixels[o + 1];
      sb += b.pixels[o + 2];
    }
    const r = Math.round(sr / b.count);
    const g = Math.round(sg / b.count);
    const bl = Math.round(sb / b.count);
    const hex = rgbToHex(r, g, bl);
    if (!seen.has(hex)) {
      seen.add(hex);
      reps.push({ hex, lum: rgbLuminance255(r, g, bl) });
    }
  }

  reps.sort((a, b) => a.lum - b.lum);

  if (reps.length === 1) {
    // Guarantee at least 2 distinct tones if the source image is a single solid flat color
    const only = reps[0];
    const companion = only.lum > 128 ? '#0a0d14' : '#edf2fb';
    return only.lum > 128 ? [companion, only.hex] : [only.hex, companion];
  }

  return reps.map((c) => c.hex);
}
