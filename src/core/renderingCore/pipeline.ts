import type { ColorCoreConfig } from '../colorCore';
import type { ImageBuffer } from '../imageCore';
import {
  buildAdaptiveGrid,
  buildRegularGrid,
  type AdaptiveTemporalHysteresis,
  type PixelStructureConfig,
  type PixelStructureResult,
} from '../pixelStructureCore';
import { engineRegistry } from './registry';
import type {
  EngineConfigMap,
  EngineId,
  RenderGridOutput,
  RenderVectorOutput,
} from './types';

export interface PipelineExecutionResult {
  readonly structure: PixelStructureResult;
  readonly output: RenderGridOutput;
}

/**
 * Executes the complete local rendering pipeline:
 * Untouched ImageBuffer -> Pixel Structure Core (Regular OR Adaptive Quadtree) -> Active Rendering Engine + Color Core.
 * Enforces single-active-engine execution (no multi-engine chaining).
 */
export function executeRenderingPipeline<TId extends EngineId>(
  sourceBuffer: ImageBuffer,
  structureConfig: PixelStructureConfig,
  colorConfig: ColorCoreConfig,
  activeEngineId: TId,
  engineConfig: EngineConfigMap[TId],
  adaptiveHysteresis?: AdaptiveTemporalHysteresis
): PipelineExecutionResult {
  const structure: PixelStructureResult =
    structureConfig.mode === 'adaptive'
      ? buildAdaptiveGrid(sourceBuffer, structureConfig, adaptiveHysteresis)
      : buildRegularGrid(sourceBuffer, structureConfig);
  const engine = engineRegistry.get(activeEngineId);
  const output = engine.render(structure, colorConfig, engineConfig);
  return { structure, output };
}

function appendRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function paintVectorOutputToCanvas(
  output: RenderVectorOutput,
  dstCtx: CanvasRenderingContext2D,
  safeW: number,
  safeH: number
): void {
  const scaleX = safeW / Math.max(1, output.sourceWidth);
  const scaleY = safeH / Math.max(1, output.sourceHeight);

  dstCtx.save();
  dstCtx.imageSmoothingEnabled = !output.crispEdges;
  dstCtx.fillStyle = output.backgroundColor;
  dstCtx.fillRect(0, 0, safeW, safeH);

  dstCtx.scale(scaleX, scaleY);

  const primitives = output.primitives;
  const len = primitives.length;

  let currentAlpha = 1;
  const setAlpha = (nextAlpha: number) => {
    if (Math.abs(nextAlpha - currentAlpha) > 0.002) {
      currentAlpha = nextAlpha;
      dstCtx.globalAlpha = nextAlpha;
    }
  };

  let i = 0;
  while (i < len) {
    const p = primitives[i];
    const alpha = p.opacity ?? 1;
    setAlpha(alpha);

    if (p.type === 'circle') {
      const fill = p.fill;
      const stroke = p.stroke;
      const strokeWidth = p.strokeWidth ?? 0;
      const isHollow = fill === 'none' && Boolean(stroke) && strokeWidth > 0;

      if (isHollow && stroke) {
        dstCtx.strokeStyle = stroke;
        dstCtx.lineWidth = strokeWidth;
        dstCtx.beginPath();
        let batched = 0;
        while (i < len && batched < 2048) {
          const cur = primitives[i];
          if (
            cur.type !== 'circle' ||
            cur.fill !== 'none' ||
            cur.stroke !== stroke ||
            (cur.strokeWidth ?? 0) !== strokeWidth ||
            Math.abs((cur.opacity ?? 1) - alpha) > 0.002
          ) {
            break;
          }
          dstCtx.moveTo(cur.cx + cur.r, cur.cy);
          dstCtx.arc(cur.cx, cur.cy, cur.r, 0, Math.PI * 2);
          i++;
          batched++;
        }
        dstCtx.stroke();
        continue;
      }

      dstCtx.fillStyle = fill;
      dstCtx.beginPath();
      let batched = 0;
      while (i < len && batched < 2048) {
        const cur = primitives[i];
        if (
          cur.type !== 'circle' ||
          cur.fill !== fill ||
          Boolean(cur.stroke) ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002
        ) {
          break;
        }
        dstCtx.moveTo(cur.cx + cur.r, cur.cy);
        dstCtx.arc(cur.cx, cur.cy, cur.r, 0, Math.PI * 2);
        i++;
        batched++;
      }
      dstCtx.fill();
      continue;
    }

    if (p.type === 'line') {
      const stroke = p.stroke;
      const strokeWidth = p.strokeWidth;
      const lineCap = p.lineCap ?? 'round';
      dstCtx.strokeStyle = stroke;
      dstCtx.lineWidth = strokeWidth;
      dstCtx.lineCap = lineCap;
      dstCtx.beginPath();
      let batched = 0;
      while (i < len && batched < 2048) {
        const cur = primitives[i];
        if (
          cur.type !== 'line' ||
          cur.stroke !== stroke ||
          cur.strokeWidth !== strokeWidth ||
          (cur.lineCap ?? 'round') !== lineCap ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002
        ) {
          break;
        }
        dstCtx.moveTo(cur.x1, cur.y1);
        dstCtx.lineTo(cur.x2, cur.y2);
        i++;
        batched++;
      }
      dstCtx.stroke();
      continue;
    }

    if (p.type === 'polygon') {
      const fill = p.fill;
      const stroke = p.stroke;
      const strokeWidth = p.strokeWidth ?? 0;
      const lineJoin = p.lineJoin ?? 'miter';
      const hasFill = fill !== 'none' && fill !== '';
      const hasStroke = Boolean(stroke) && strokeWidth > 0;

      if (hasFill) dstCtx.fillStyle = fill;
      if (hasStroke && stroke) {
        dstCtx.strokeStyle = stroke;
        dstCtx.lineWidth = strokeWidth;
        dstCtx.lineJoin = lineJoin;
      }

      dstCtx.beginPath();
      let batched = 0;
      while (i < len && batched < 2048) {
        const cur = primitives[i];
        if (
          cur.type !== 'polygon' ||
          cur.fill !== fill ||
          cur.stroke !== stroke ||
          (cur.strokeWidth ?? 0) !== strokeWidth ||
          (cur.lineJoin ?? 'miter') !== lineJoin ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002
        ) {
          break;
        }
        const pts = cur.points;
        if (pts.length >= 6) {
          dstCtx.moveTo(pts[0], pts[1]);
          for (let k = 2; k < pts.length; k += 2) {
            dstCtx.lineTo(pts[k], pts[k + 1]);
          }
          dstCtx.closePath();
        }
        i++;
        batched++;
      }
      if (hasFill) dstCtx.fill();
      if (hasStroke) dstCtx.stroke();
      continue;
    }

    if (p.type === 'path') {
      const fill = p.fill;
      const stroke = p.stroke;
      const strokeWidth = p.strokeWidth ?? 0;
      const lineCap = p.lineCap ?? 'round';
      const lineJoin = p.lineJoin ?? 'round';
      const hasFill = Boolean(fill) && fill !== 'none';
      const hasStroke = Boolean(stroke) && strokeWidth > 0;

      if (hasFill && fill) dstCtx.fillStyle = fill;
      if (hasStroke && stroke) {
        dstCtx.strokeStyle = stroke;
        dstCtx.lineWidth = strokeWidth;
        dstCtx.lineCap = lineCap;
        dstCtx.lineJoin = lineJoin;
      }

      if (typeof Path2D !== 'undefined') {
        const combined = new Path2D();
        let batched = 0;
        while (i < len && batched < 1024) {
          const cur = primitives[i];
          if (
            cur.type !== 'path' ||
            cur.fill !== fill ||
            cur.stroke !== stroke ||
            (cur.strokeWidth ?? 0) !== strokeWidth ||
            (cur.lineCap ?? 'round') !== lineCap ||
            (cur.lineJoin ?? 'round') !== lineJoin ||
            Math.abs((cur.opacity ?? 1) - alpha) > 0.002
          ) {
            break;
          }
          combined.addPath(new Path2D(cur.d));
          i++;
          batched++;
        }
        if (hasFill) dstCtx.fill(combined);
        if (hasStroke) dstCtx.stroke(combined);
      } else {
        i++;
      }
      continue;
    }

    // Rect primitive (axis-aligned sharp, rounded rx, or rotated)
    const fill = p.fill;
    const rotDeg = p.rotationDeg ?? 0;
    const rx = p.rx ?? 0;
    dstCtx.fillStyle = fill;

    if (Math.abs(rotDeg) < 0.01 && rx < 0.05) {
      while (i < len) {
        const cur = primitives[i];
        if (
          cur.type !== 'rect' ||
          cur.fill !== fill ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002 ||
          Math.abs(cur.rotationDeg ?? 0) >= 0.01 ||
          (cur.rx ?? 0) >= 0.05
        ) {
          break;
        }
        dstCtx.fillRect(cur.x, cur.y, cur.width, cur.height);
        i++;
      }
    } else if (Math.abs(rotDeg) < 0.01) {
      dstCtx.beginPath();
      let batched = 0;
      while (i < len && batched < 2048) {
        const cur = primitives[i];
        if (
          cur.type !== 'rect' ||
          cur.fill !== fill ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002 ||
          Math.abs(cur.rotationDeg ?? 0) >= 0.01 ||
          (cur.rx ?? 0) < 0.05
        ) {
          break;
        }
        appendRoundedRectPath(dstCtx, cur.x, cur.y, cur.width, cur.height, cur.rx ?? 0);
        i++;
        batched++;
      }
      dstCtx.fill();
    } else {
      const rad = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      dstCtx.beginPath();
      let batched = 0;
      while (i < len && batched < 2048) {
        const cur = primitives[i];
        if (
          cur.type !== 'rect' ||
          cur.fill !== fill ||
          Math.abs((cur.opacity ?? 1) - alpha) > 0.002 ||
          Math.abs((cur.rotationDeg ?? 0) - rotDeg) >= 0.01
        ) {
          break;
        }
        const cx = cur.x + cur.width * 0.5;
        const cy = cur.y + cur.height * 0.5;
        const hw = cur.width * 0.5;
        const hh = cur.height * 0.5;
        const dx1 = -hw * cos - -hh * sin;
        const dy1 = -hw * sin + -hh * cos;
        const dx2 = hw * cos - -hh * sin;
        const dy2 = hw * sin + -hh * cos;
        const dx3 = hw * cos - hh * sin;
        const dy3 = hw * sin + hh * cos;
        const dx4 = -hw * cos - hh * sin;
        const dy4 = -hw * sin + hh * cos;
        dstCtx.moveTo(cx + dx1, cy + dy1);
        dstCtx.lineTo(cx + dx2, cy + dy2);
        dstCtx.lineTo(cx + dx3, cy + dy3);
        dstCtx.lineTo(cx + dx4, cy + dy4);
        dstCtx.closePath();
        i++;
        batched++;
      }
      dstCtx.fill();
    }
  }

  setAlpha(1);

  if (output.showCellBorders && output.adaptiveCellRects && output.adaptiveCellRects.length > 0) {
    dstCtx.strokeStyle = 'rgba(135, 186, 255, 0.30)';
    dstCtx.lineWidth = 1 / Math.max(0.5, Math.min(scaleX, scaleY));
    dstCtx.beginPath();
    for (let j = 0; j < output.adaptiveCellRects.length; j++) {
      const c = output.adaptiveCellRects[j];
      dstCtx.rect(c.x, c.y, c.width, c.height);
    }
    dstCtx.stroke();
  }

  dstCtx.restore();
}

/**
 * Paints Regular Grid, Adaptive Quadtree, or Vector Primitive rendered outputs cleanly onto a canvas.
 */
export function paintRenderedGridToCanvas(
  output: RenderGridOutput,
  targetCanvas: HTMLCanvasElement,
  displayWidth: number,
  displayHeight: number,
  scratchCanvas?: HTMLCanvasElement
): void {
  const safeW = Math.max(1, Math.round(displayWidth));
  const safeH = Math.max(1, Math.round(displayHeight));

  if (targetCanvas.width !== safeW) targetCanvas.width = safeW;
  if (targetCanvas.height !== safeH) targetCanvas.height = safeH;

  const dstCtx = targetCanvas.getContext('2d');
  if (!dstCtx) return;

  dstCtx.clearRect(0, 0, safeW, safeH);

  if (output.kind === 'vector') {
    paintVectorOutputToCanvas(output, dstCtx, safeW, safeH);
    return;
  }

  if (output.kind === 'adaptive') {
    const scaleX = safeW / Math.max(1, output.sourceWidth);
    const scaleY = safeH / Math.max(1, output.sourceHeight);
    const { cells, showCellBorders } = output;

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.a === 0) continue;
      const rx = Math.floor(c.x * scaleX);
      const ry = Math.floor(c.y * scaleY);
      const rw = Math.max(1, Math.ceil((c.x + c.width) * scaleX) - rx);
      const rh = Math.max(1, Math.ceil((c.y + c.height) * scaleY) - ry);

      dstCtx.fillStyle =
        c.a >= 255
          ? `rgb(${c.r},${c.g},${c.b})`
          : `rgba(${c.r},${c.g},${c.b},${(c.a / 255).toFixed(3)})`;
      dstCtx.fillRect(rx, ry, rw, rh);
    }

    if (showCellBorders) {
      dstCtx.strokeStyle = 'rgba(135, 186, 255, 0.28)';
      dstCtx.lineWidth = 1;
      dstCtx.beginPath();
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const rx = Math.floor(c.x * scaleX) + 0.5;
        const ry = Math.floor(c.y * scaleY) + 0.5;
        const rw = Math.max(1, Math.ceil((c.x + c.width) * scaleX) - Math.floor(c.x * scaleX));
        const rh = Math.max(1, Math.ceil((c.y + c.height) * scaleY) - Math.floor(c.y * scaleY));
        dstCtx.rect(rx, ry, rw, rh);
      }
      dstCtx.stroke();
    }
    return;
  }

  // Regular Grid crisp nearest-neighbor blit
  const offscreen = scratchCanvas ?? document.createElement('canvas');
  if (offscreen.width !== output.cols) offscreen.width = output.cols;
  if (offscreen.height !== output.rows) offscreen.height = output.rows;

  const offCtx = offscreen.getContext('2d');
  if (!offCtx) return;

  const imgData = offCtx.createImageData(output.cols, output.rows);
  imgData.data.set(output.rgba);
  offCtx.putImageData(imgData, 0, 0);

  dstCtx.imageSmoothingEnabled = false;
  dstCtx.drawImage(offscreen, 0, 0, output.cols, output.rows, 0, 0, safeW, safeH);
}
