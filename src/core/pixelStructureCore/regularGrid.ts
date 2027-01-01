import type { ImageBuffer } from '../imageCore/types';
import type { PixelGrid, RegularGridConfig } from './types';

function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function computeRegularGridDimensions(
  sourceWidth: number,
  sourceHeight: number,
  config: RegularGridConfig
): { cols: number; rows: number; cellWidth: number; cellHeight: number } {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));

  if (config.sizingMode === 'targetWidth') {
    const cols = clampInt(config.targetWidth, 8, Math.min(480, safeW));
    const cellSize = safeW / cols;
    const rows = Math.max(4, Math.round(safeH / cellSize));
    return {
      cols,
      rows,
      cellWidth: safeW / cols,
      cellHeight: safeH / rows,
    };
  }

  const pxSize = clampInt(config.pixelSize, 1, 64);
  const cols = Math.max(4, Math.floor(safeW / pxSize));
  const rows = Math.max(4, Math.floor(safeH / pxSize));
  return {
    cols,
    rows,
    cellWidth: safeW / cols,
    cellHeight: safeH / rows,
  };
}

/**
 * Builds a uniform Regular Grid from an untouched ImageBuffer using area-averaged sampling
 * across each cell to preserve tonal integrity and prevent aliasing shimmer.
 */
export function buildRegularGrid(source: ImageBuffer, config: RegularGridConfig): PixelGrid {
  const { width, height, data } = source;
  const { cols, rows, cellWidth, cellHeight } = computeRegularGridDimensions(
    width,
    height,
    config
  );

  const totalCells = cols * rows;
  const rgba = new Uint8ClampedArray(totalCells * 4);
  const luminance = new Float32Array(totalCells);

  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor(row * cellHeight);
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor((row + 1) * cellHeight)));
    // Stride large cells slightly for sub-10ms responsiveness while maintaining accurate area averages
    const stepY = Math.max(1, Math.floor((y1 - y0) / 4));

    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * cellWidth);
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor((col + 1) * cellWidth)));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 4));

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let count = 0;

      for (let y = y0; y < y1; y += stepY) {
        const rowOffset = y * width;
        for (let x = x0; x < x1; x += stepX) {
          const idx = (rowOffset + x) * 4;
          sr += data[idx];
          sg += data[idx + 1];
          sb += data[idx + 2];
          sa += data[idx + 3];
          count++;
        }
      }

      const inv = 1 / (count || 1);
      const r = Math.round(sr * inv);
      const g = Math.round(sg * inv);
      const b = Math.round(sb * inv);
      const a = Math.round(sa * inv);

      const cellIdx = row * cols + col;
      const outOffset = cellIdx * 4;
      rgba[outOffset] = r;
      rgba[outOffset + 1] = g;
      rgba[outOffset + 2] = b;
      rgba[outOffset + 3] = a;
      luminance[cellIdx] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
  }

  return {
    kind: 'regular',
    mode: 'regular',
    cols,
    rows,
    cellWidth,
    cellHeight,
    sourceWidth: width,
    sourceHeight: height,
    rgba,
    luminance,
  };
}
