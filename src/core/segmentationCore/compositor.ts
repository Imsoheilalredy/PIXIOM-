import { hexToRgb } from '../colorCore';
import type { ImageBuffer } from '../imageCore/types';
import type { RenderGridOutput, VectorPrimitive } from '../renderingCore/types';
import type { BackgroundProcessConfig, SubjectMask } from './types';

/**
 * Samples soft mask alpha [0..255] at floating-point image coordinate (x, y).
 */
export function sampleMaskAlpha(mask: SubjectMask, x: number, y: number): number {
  const sx = Math.max(0, Math.min(mask.width - 1, Math.round(x)));
  const sy = Math.max(0, Math.min(mask.height - 1, Math.round(y)));
  return mask.alpha[sy * mask.width + sx];
}

/**
 * Pure RGBA buffer compositor (used by unit tests & pixel-exact alpha compositing).
 * Composites foreground over background according to BackgroundMode and per-pixel soft SubjectMask.
 */
export function compositeRgbaBuffers(
  fgRgba: Uint8ClampedArray,
  bgRgba: Uint8ClampedArray,
  mask: SubjectMask,
  background: BackgroundProcessConfig
): Uint8ClampedArray {
  const total = mask.width * mask.height;
  const out = new Uint8ClampedArray(total * 4);
  const [solidR, solidG, solidB] = hexToRgb(background.solidColor);
  const fadeFactor = Math.max(0, Math.min(1, background.fadeOpacity / 100));

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const m = mask.alpha[i] / 255; // foreground coverage [0..1]
    const fgA = (fgRgba[idx + 3] / 255) * m;

    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let bgA = 0;

    if (background.mode === 'transparent') {
      bgA = 0;
    } else if (background.mode === 'solid') {
      bgR = solidR;
      bgG = solidG;
      bgB = solidB;
      bgA = 1;
    } else if (background.mode === 'fade') {
      bgR = bgRgba[idx];
      bgG = bgRgba[idx + 1];
      bgB = bgRgba[idx + 2];
      bgA = (bgRgba[idx + 3] / 255) * fadeFactor;
    } else {
      // 'original'
      bgR = bgRgba[idx];
      bgG = bgRgba[idx + 1];
      bgB = bgRgba[idx + 2];
      bgA = bgRgba[idx + 3] / 255;
    }

    // Standard Porter-Duff Source-Over compositing: fg over bg
    const invFgA = 1 - fgA;
    const outA = fgA + bgA * invFgA;
    if (outA <= 1e-5) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
    } else {
      out[idx] = Math.round((fgRgba[idx] * fgA + bgR * bgA * invFgA) / outA);
      out[idx + 1] = Math.round((fgRgba[idx + 1] * fgA + bgG * bgA * invFgA) / outA);
      out[idx + 2] = Math.round((fgRgba[idx + 2] * fgA + bgB * bgA * invFgA) / outA);
      out[idx + 3] = Math.round(Math.min(1, outA) * 255);
    }
  }

  return out;
}

/**
 * Composites rendered Foreground canvas and Background canvas (or untouched original buffer)
 * using the soft SubjectMask onto targetCanvas at arbitrary output dimensions (1x–8x PNG or live preview).
 */
export function compositeSegmentedCanvases(
  fgCanvas: HTMLCanvasElement,
  bgCanvas: HTMLCanvasElement | null,
  originalBuffer: ImageBuffer,
  mask: SubjectMask,
  background: BackgroundProcessConfig,
  targetCanvas: HTMLCanvasElement,
  width: number,
  height: number
): void {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (targetCanvas.width !== safeW) targetCanvas.width = safeW;
  if (targetCanvas.height !== safeH) targetCanvas.height = safeH;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, safeW, safeH);

  // 1. Draw Background Layer
  if (background.mode === 'solid') {
    ctx.fillStyle = background.solidColor;
    ctx.fillRect(0, 0, safeW, safeH);
  } else if (background.mode === 'original' || background.mode === 'fade') {
    const bgAlpha = background.mode === 'fade' ? Math.max(0, Math.min(1, background.fadeOpacity / 100)) : 1;
    if (bgAlpha > 0.002) {
      ctx.save();
      ctx.globalAlpha = bgAlpha;
      if (background.renderThroughEngine && bgCanvas) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bgCanvas, 0, 0, bgCanvas.width, bgCanvas.height, 0, 0, safeW, safeH);
      } else {
        const origCanvas = document.createElement('canvas');
        origCanvas.width = originalBuffer.width;
        origCanvas.height = originalBuffer.height;
        const origCtx = origCanvas.getContext('2d');
        if (origCtx) {
          const imgData = origCtx.createImageData(originalBuffer.width, originalBuffer.height);
          imgData.data.set(originalBuffer.data);
          origCtx.putImageData(imgData, 0, 0);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(origCanvas, 0, 0, originalBuffer.width, originalBuffer.height, 0, 0, safeW, safeH);
        }
      }
      ctx.restore();
    }
  }
  // Note: when mode === 'transparent', background stays completely transparent (alpha = 0).

  // 2. Build alpha-mask canvas from SubjectMask and apply via destination-in onto FG scratch canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = mask.width;
  maskCanvas.height = mask.height;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) return;

  const maskImg = maskCtx.createImageData(mask.width, mask.height);
  const md = maskImg.data;
  for (let i = 0; i < mask.alpha.length; i++) {
    const o = i * 4;
    md[o] = 255;
    md[o + 1] = 255;
    md[o + 2] = 255;
    md[o + 3] = mask.alpha[i];
  }
  maskCtx.putImageData(maskImg, 0, 0);

  const maskedFgCanvas = document.createElement('canvas');
  maskedFgCanvas.width = safeW;
  maskedFgCanvas.height = safeH;
  const fgCtx = maskedFgCanvas.getContext('2d');
  if (!fgCtx) return;

  fgCtx.imageSmoothingEnabled = false;
  fgCtx.drawImage(fgCanvas, 0, 0, fgCanvas.width, fgCanvas.height, 0, 0, safeW, safeH);
  fgCtx.globalCompositeOperation = 'destination-in';
  fgCtx.imageSmoothingEnabled = true;
  fgCtx.drawImage(maskCanvas, 0, 0, mask.width, mask.height, 0, 0, safeW, safeH);

  // 3. Composite masked Foreground cleanly over Background
  ctx.drawImage(maskedFgCanvas, 0, 0);
}

/**
 * Renders the translucent red rubylith mask inspection overlay + crisp boundary contour
 * onto an overlay canvas matching the source image dimensions.
 */
export function paintMaskRubylithOverlay(
  mask: SubjectMask,
  overlayCanvas: HTMLCanvasElement
): void {
  if (overlayCanvas.width !== mask.width) overlayCanvas.width = mask.width;
  if (overlayCanvas.height !== mask.height) overlayCanvas.height = mask.height;
  const ctx = overlayCanvas.getContext('2d');
  if (!ctx) return;

  const imgData = ctx.createImageData(mask.width, mask.height);
  const d = imgData.data;
  const { width, height, alpha } = mask;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const i = rowOff + x;
      const a = alpha[i];
      const o = i * 4;

      // Detect crisp boundary contour pixel for clear silhouette feedback
      const isFg = a >= 128;
      let isEdge = false;
      if (isFg) {
        if (
          (x > 0 && alpha[i - 1] < 128) ||
          (x < width - 1 && alpha[i + 1] < 128) ||
          (y > 0 && alpha[i - width] < 128) ||
          (y < height - 1 && alpha[i + width] < 128)
        ) {
          isEdge = true;
        }
      }

      if (isEdge) {
        // Luminous sky-blue silhouette edge matching PIXIOM accent (#6EA8FE)
        d[o] = 110;
        d[o + 1] = 168;
        d[o + 2] = 254;
        d[o + 3] = 235;
      } else if (a < 250) {
        // Translucent crimson rubylith tint over background areas
        const bgStrength = (255 - a) / 255;
        d[o] = 232;
        d[o + 1] = 56;
        d[o + 2] = 79;
        d[o + 3] = Math.round(bgStrength * 118);
      } else {
        d[o + 3] = 0;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Filters a RenderGridOutput (Regular Grid, Adaptive Grid, or Vector Primitives)
 * cleanly to either the Foreground subject or Background region defined by SubjectMask.
 * Used directly by genuine Vector SVG Export to clip/filter vector elements without raster images.
 */
export function filterRenderOutputByMask(
  output: RenderGridOutput,
  mask: SubjectMask,
  keepSide: 'foreground' | 'background',
  threshold = 128
): RenderGridOutput {
  const keepAlpha = (a: number) => (keepSide === 'foreground' ? a >= threshold : a < threshold);

  if (output.kind === 'regular') {
    const nextRgba = new Uint8ClampedArray(output.rgba);
    const cellW = mask.width / Math.max(1, output.cols);
    const cellH = mask.height / Math.max(1, output.rows);

    for (let row = 0; row < output.rows; row++) {
      const cy = (row + 0.5) * cellH;
      for (let col = 0; col < output.cols; col++) {
        const cx = (col + 0.5) * cellW;
        const mAlpha = sampleMaskAlpha(mask, cx, cy);
        if (!keepAlpha(mAlpha)) {
          nextRgba[(row * output.cols + col) * 4 + 3] = 0;
        }
      }
    }

    return {
      ...output,
      rgba: nextRgba,
    };
  }

  if (output.kind === 'adaptive') {
    const scaleX = mask.width / Math.max(1, output.sourceWidth);
    const scaleY = mask.height / Math.max(1, output.sourceHeight);
    const keptCells = output.cells.filter((c) => {
      const mAlpha = sampleMaskAlpha(mask, (c.x + c.width * 0.5) * scaleX, (c.y + c.height * 0.5) * scaleY);
      return keepAlpha(mAlpha);
    });
    return {
      ...output,
      cells: keptCells,
      cellCount: keptCells.length,
    };
  }

  // RenderVectorOutput: filter discrete vector primitives cleanly by geometric anchor
  const scaleX = mask.width / Math.max(1, output.sourceWidth);
  const scaleY = mask.height / Math.max(1, output.sourceHeight);
  const keptPrimitives: VectorPrimitive[] = [];

  for (let i = 0; i < output.primitives.length; i++) {
    const p = output.primitives[i];
    let px = 0;
    let py = 0;
    if (p.type === 'circle') {
      px = p.cx;
      py = p.cy;
    } else if (p.type === 'rect') {
      px = p.x + p.width * 0.5;
      py = p.y + p.height * 0.5;
    } else if (p.type === 'line') {
      px = (p.x1 + p.x2) * 0.5;
      py = (p.y1 + p.y2) * 0.5;
    } else if (p.type === 'polygon') {
      const pts = p.points;
      const vCount = Math.floor(pts.length / 2);
      if (vCount > 0) {
        let sx = 0;
        let sy = 0;
        for (let k = 0; k < pts.length; k += 2) {
          sx += pts[k];
          sy += pts[k + 1];
        }
        px = sx / vCount;
        py = sy / vCount;
      }
    } else {
      px = p.anchorX;
      py = p.anchorY;
    }
    const mAlpha = sampleMaskAlpha(mask, px * scaleX, py * scaleY);
    if (keepAlpha(mAlpha)) {
      keptPrimitives.push(p);
    }
  }

  return {
    ...output,
    primitives: keptPrimitives,
    primitiveCount: keptPrimitives.length,
  };
}
