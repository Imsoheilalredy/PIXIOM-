import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  hexToRgb,
  lerpRgb,
  quantizeChannel,
  resolveActivePaletteRgb,
  rgbLuminance255,
} from '../../colorCore';
import type { ColorCoreConfig } from '../../colorCore';
import type { AdaptivePixelGrid, PixelGrid, PixelStructureResult } from '../../pixelStructureCore';
import type {
  FloydSteinbergConfig,
  RenderAdaptiveOutput,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderRegularOutput,
  RenderingEngine,
} from '../types';

const W_RIGHT = 7 / 16;
const W_BOTTOM_LEFT = 3 / 16;
const W_BOTTOM = 5 / 16;
const W_BOTTOM_RIGHT = 1 / 16;

function renderFloydRegular(
  grid: PixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: FloydSteinbergConfig,
  startMs: number
): RenderRegularOutput {
  const { cols, rows, rgba } = grid;
  const total = cols * rows;
  const out = new Uint8ClampedArray(total * 4);
  const strength = cfg.strength;

  if (colorConfig.mode === 'monochrome') {
    const lumaBuf = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const [sr, sg, sb] = applyChannelSeparation(
        rgba[idx],
        rgba[idx + 1],
        rgba[idx + 2],
        colorConfig.channel,
        colorConfig.mode
      );
      const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
      lumaBuf[i] = rgbLuminance255(r, g, b);
    }

    const darkRgb = hexToRgb(colorConfig.monochrome.darkColor);
    const lightRgb = hexToRgb(colorConfig.monochrome.lightColor);
    const levels = cfg.levels;

    for (let y = 0; y < rows; y++) {
      const reverse = cfg.serpentine && (y & 1) === 1;
      const xStart = reverse ? cols - 1 : 0;
      const xEnd = reverse ? -1 : cols;
      const step = reverse ? -1 : 1;

      for (let x = xStart; x !== xEnd; x += step) {
        const i = y * cols + x;
        const oldVal = clamp(lumaBuf[i], 0, 255);
        const newVal = quantizeChannel(oldVal, levels);
        const err = (oldVal - newVal) * strength;

        const rgb = lerpRgb(darkRgb, lightRgb, newVal / 255);
        const outIdx = i * 4;
        out[outIdx] = rgb[0];
        out[outIdx + 1] = rgb[1];
        out[outIdx + 2] = rgb[2];
        out[outIdx + 3] = rgba[outIdx + 3];

        const nx = x + step;
        if (nx >= 0 && nx < cols) {
          lumaBuf[y * cols + nx] += err * W_RIGHT;
        }
        if (y + 1 < rows) {
          const bxLeft = x - step;
          if (bxLeft >= 0 && bxLeft < cols) {
            lumaBuf[(y + 1) * cols + bxLeft] += err * W_BOTTOM_LEFT;
          }
          lumaBuf[(y + 1) * cols + x] += err * W_BOTTOM;
          if (nx >= 0 && nx < cols) {
            lumaBuf[(y + 1) * cols + nx] += err * W_BOTTOM_RIGHT;
          }
        }
      }
    }
  } else {
    const rBuf = new Float32Array(total);
    const gBuf = new Float32Array(total);
    const bBuf = new Float32Array(total);

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const [sr, sg, sb] = applyChannelSeparation(
        rgba[idx],
        rgba[idx + 1],
        rgba[idx + 2],
        colorConfig.channel,
        colorConfig.mode
      );
      rBuf[i] = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      gBuf[i] = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      bBuf[i] = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
    }

    const paletteRgb =
      colorConfig.mode === 'palette' ? resolveActivePaletteRgb(colorConfig) : null;
    const matcher = paletteRgb
      ? createPaletteMatcher(paletteRgb, colorConfig.distanceMetric)
      : null;
    const levels = cfg.levels;

    for (let y = 0; y < rows; y++) {
      const reverse = cfg.serpentine && (y & 1) === 1;
      const xStart = reverse ? cols - 1 : 0;
      const xEnd = reverse ? -1 : cols;
      const step = reverse ? -1 : 1;

      for (let x = xStart; x !== xEnd; x += step) {
        const i = y * cols + x;
        const oldR = clamp(rBuf[i], 0, 255);
        const oldG = clamp(gBuf[i], 0, 255);
        const oldB = clamp(bBuf[i], 0, 255);

        let newR: number;
        let newG: number;
        let newB: number;

        if (matcher) {
          const matched = matcher.match(oldR, oldG, oldB);
          newR = matched[0];
          newG = matched[1];
          newB = matched[2];
        } else {
          newR = quantizeChannel(oldR, levels);
          newG = quantizeChannel(oldG, levels);
          newB = quantizeChannel(oldB, levels);
        }

        const outIdx = i * 4;
        out[outIdx] = newR;
        out[outIdx + 1] = newG;
        out[outIdx + 2] = newB;
        out[outIdx + 3] = rgba[outIdx + 3];

        const errR = (oldR - newR) * strength;
        const errG = (oldG - newG) * strength;
        const errB = (oldB - newB) * strength;

        const nx = x + step;
        if (nx >= 0 && nx < cols) {
          const ni = y * cols + nx;
          rBuf[ni] += errR * W_RIGHT;
          gBuf[ni] += errG * W_RIGHT;
          bBuf[ni] += errB * W_RIGHT;
        }
        if (y + 1 < rows) {
          const nextRow = (y + 1) * cols;
          const bxLeft = x - step;
          if (bxLeft >= 0 && bxLeft < cols) {
            const li = nextRow + bxLeft;
            rBuf[li] += errR * W_BOTTOM_LEFT;
            gBuf[li] += errG * W_BOTTOM_LEFT;
            bBuf[li] += errB * W_BOTTOM_LEFT;
          }
          const bi = nextRow + x;
          rBuf[bi] += errR * W_BOTTOM;
          gBuf[bi] += errG * W_BOTTOM;
          bBuf[bi] += errB * W_BOTTOM;

          if (nx >= 0 && nx < cols) {
            const ri = nextRow + nx;
            rBuf[ri] += errR * W_BOTTOM_RIGHT;
            gBuf[ri] += errG * W_BOTTOM_RIGHT;
            bBuf[ri] += errB * W_BOTTOM_RIGHT;
          }
        }
      }
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'regular',
    engineId: 'floyd-steinberg',
    cols,
    rows,
    rgba: out,
    renderMs: Math.max(0, endMs - startMs),
  };
}

/**
 * Spatial Floyd-Steinberg error diffusion over variable-size Adaptive Quadtree cells.
 * Builds a coarse cell-index lookup map at minCellSize granularity to route 7/16, 3/16,
 * 5/16, and 1/16 quantization error into unvisited spatial neighbor cells.
 */
function renderFloydAdaptive(
  grid: AdaptivePixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: FloydSteinbergConfig,
  startMs: number
): RenderAdaptiveOutput {
  const { cells, sourceWidth, sourceHeight, minCellSize } = grid;
  const count = cells.length;
  const strength = cfg.strength;

  // Order cell indices top-to-bottom (and serpentine left-to-right / right-to-left by vertical band)
  const bandHeight = Math.max(2, minCellSize);
  const order = new Int32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  order.sort((a, b) => {
    const ca = cells[a];
    const cb = cells[b];
    const bandA = Math.floor(ca.y / bandHeight);
    const bandB = Math.floor(cb.y / bandHeight);
    if (bandA !== bandB) return bandA - bandB;
    const rev = cfg.serpentine && (bandA & 1) === 1;
    return rev ? cb.x - ca.x : ca.x - cb.x;
  });

  // Build spatial lookup grid quantized to step = max(1, floor(minCellSize / 2))
  const mapStep = Math.max(1, Math.floor(minCellSize / 2));
  const mapW = Math.max(1, Math.ceil(sourceWidth / mapStep));
  const mapH = Math.max(1, Math.ceil(sourceHeight / mapStep));
  const cellMap = new Int32Array(mapW * mapH).fill(-1);

  for (let i = 0; i < count; i++) {
    const c = cells[i];
    const gx0 = Math.floor(c.x / mapStep);
    const gy0 = Math.floor(c.y / mapStep);
    const gx1 = Math.min(mapW, Math.ceil((c.x + c.width) / mapStep));
    const gy1 = Math.min(mapH, Math.ceil((c.y + c.height) / mapStep));
    for (let gy = gy0; gy < gy1; gy++) {
      const rowOff = gy * mapW;
      for (let gx = gx0; gx < gx1; gx++) {
        cellMap[rowOff + gx] = i;
      }
    }
  }

  const lookupCell = (px: number, py: number): number => {
    if (px < 0 || py < 0 || px >= sourceWidth || py >= sourceHeight) return -1;
    const gx = Math.min(mapW - 1, Math.floor(px / mapStep));
    const gy = Math.min(mapH - 1, Math.floor(py / mapStep));
    return cellMap[gy * mapW + gx];
  };

  const visited = new Uint8Array(count);
  const renderedCells: RenderedAdaptiveCell[] = new Array(count);

  const probeWeights = [W_RIGHT, W_BOTTOM_LEFT, W_BOTTOM, W_BOTTOM_RIGHT];
  const neighborIds = new Int32Array(4);
  const neighborWts = new Float32Array(4);

  const gatherNeighbors = (cellIdx: number, reverse: boolean): number => {
    const c = cells[cellIdx];
    const dir = reverse ? -1 : 1;
    const probeDist = Math.max(1, Math.floor(mapStep * 0.75));
    const rightX = dir > 0 ? c.x + c.width + probeDist : c.x - probeDist;
    const leftX = dir > 0 ? c.x - probeDist : c.x + c.width + probeDist;
    const midX = c.x + c.width * 0.5;
    const midY = c.y + c.height * 0.5;
    const belowY = c.y + c.height + probeDist;

    const candidates = [
      lookupCell(rightX, midY),
      lookupCell(leftX, belowY),
      lookupCell(midX, belowY),
      lookupCell(rightX, belowY),
    ];

    let uniqueCount = 0;
    let weightSum = 0;
    for (let k = 0; k < 4; k++) {
      const nid = candidates[k];
      if (nid < 0 || nid === cellIdx || visited[nid]) continue;
      // Merge duplicate hits on the same larger neighbor cell
      let found = -1;
      for (let u = 0; u < uniqueCount; u++) {
        if (neighborIds[u] === nid) {
          found = u;
          break;
        }
      }
      if (found >= 0) {
        neighborWts[found] += probeWeights[k];
      } else {
        neighborIds[uniqueCount] = nid;
        neighborWts[uniqueCount] = probeWeights[k];
        uniqueCount++;
      }
      weightSum += probeWeights[k];
    }

    if (weightSum > 0 && weightSum < 0.999) {
      const inv = 1 / weightSum;
      for (let u = 0; u < uniqueCount; u++) {
        neighborWts[u] *= inv;
      }
    }
    return uniqueCount;
  };

  if (colorConfig.mode === 'monochrome') {
    const lumaBuf = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const [sr, sg, sb] = applyChannelSeparation(
        c.r,
        c.g,
        c.b,
        colorConfig.channel,
        colorConfig.mode
      );
      const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
      lumaBuf[i] = rgbLuminance255(r, g, b);
    }

    const darkRgb = hexToRgb(colorConfig.monochrome.darkColor);
    const lightRgb = hexToRgb(colorConfig.monochrome.lightColor);

    for (let k = 0; k < count; k++) {
      const idx = order[k];
      const c = cells[idx];
      visited[idx] = 1;

      const oldVal = clamp(lumaBuf[idx], 0, 255);
      const newVal = quantizeChannel(oldVal, cfg.levels);
      const err = (oldVal - newVal) * strength;
      const rgb = lerpRgb(darkRgb, lightRgb, newVal / 255);

      renderedCells[idx] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        a: c.a,
      };

      const band = Math.floor(c.y / bandHeight);
      const reverse = cfg.serpentine && (band & 1) === 1;
      const nCount = gatherNeighbors(idx, reverse);
      const srcArea = c.width * c.height;

      for (let u = 0; u < nCount; u++) {
        const nid = neighborIds[u];
        const nc = cells[nid];
        const areaScale = Math.min(1, srcArea / Math.max(1, nc.width * nc.height));
        lumaBuf[nid] += err * neighborWts[u] * areaScale;
      }
    }
  } else {
    const rBuf = new Float32Array(count);
    const gBuf = new Float32Array(count);
    const bBuf = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const [sr, sg, sb] = applyChannelSeparation(
        c.r,
        c.g,
        c.b,
        colorConfig.channel,
        colorConfig.mode
      );
      rBuf[i] = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      gBuf[i] = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      bBuf[i] = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
    }

    const paletteRgb =
      colorConfig.mode === 'palette' ? resolveActivePaletteRgb(colorConfig) : null;
    const matcher = paletteRgb
      ? createPaletteMatcher(paletteRgb, colorConfig.distanceMetric)
      : null;

    for (let k = 0; k < count; k++) {
      const idx = order[k];
      const c = cells[idx];
      visited[idx] = 1;

      const oldR = clamp(rBuf[idx], 0, 255);
      const oldG = clamp(gBuf[idx], 0, 255);
      const oldB = clamp(bBuf[idx], 0, 255);

      let newR: number;
      let newG: number;
      let newB: number;
      if (matcher) {
        const matched = matcher.match(oldR, oldG, oldB);
        newR = matched[0];
        newG = matched[1];
        newB = matched[2];
      } else {
        newR = quantizeChannel(oldR, cfg.levels);
        newG = quantizeChannel(oldG, cfg.levels);
        newB = quantizeChannel(oldB, cfg.levels);
      }

      renderedCells[idx] = {
        x: c.x,
        y: c.y,
        width: c.width,
        height: c.height,
        r: newR,
        g: newG,
        b: newB,
        a: c.a,
      };

      const errR = (oldR - newR) * strength;
      const errG = (oldG - newG) * strength;
      const errB = (oldB - newB) * strength;

      const band = Math.floor(c.y / bandHeight);
      const reverse = cfg.serpentine && (band & 1) === 1;
      const nCount = gatherNeighbors(idx, reverse);
      const srcArea = c.width * c.height;

      for (let u = 0; u < nCount; u++) {
        const nid = neighborIds[u];
        const nc = cells[nid];
        const areaScale = Math.min(1, srcArea / Math.max(1, nc.width * nc.height));
        const w = neighborWts[u] * areaScale;
        rBuf[nid] += errR * w;
        gBuf[nid] += errG * w;
        bBuf[nid] += errB * w;
      }
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'adaptive',
    engineId: 'floyd-steinberg',
    sourceWidth,
    sourceHeight,
    cells: renderedCells,
    cellCount: count,
    showCellBorders: grid.showCellBorders,
    renderMs: Math.max(0, endMs - startMs),
  };
}

export const floydSteinbergEngine: RenderingEngine<'floyd-steinberg'> = {
  id: 'floyd-steinberg',
  name: 'Floyd-Steinberg',
  shortName: 'Floyd-Steinberg',
  family: 'dithering',
  familyLabel: 'Dithering',
  description:
    'Classic error-diffusion dithering distributing quantization error (7/16, 3/16, 5/16, 1/16) with optional serpentine scanning.',

  createDefaultConfig(): FloydSteinbergConfig {
    return {
      strength: 1.0,
      serpentine: true,
      levels: 2,
      brightness: 0,
      contrast: 8,
    };
  },

  validateConfig(config: FloydSteinbergConfig): FloydSteinbergConfig {
    return {
      strength: clamp(config.strength, 0, 1),
      serpentine: Boolean(config.serpentine),
      levels: Math.round(clamp(config.levels, 2, 8)),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: FloydSteinbergConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    if (structure.kind === 'adaptive') {
      return renderFloydAdaptive(structure, colorConfig, cfg, startMs);
    }
    return renderFloydRegular(structure, colorConfig, cfg, startMs);
  },
};
