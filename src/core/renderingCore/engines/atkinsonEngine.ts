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
  type ColorCoreConfig,
} from '../../colorCore';
import type { AdaptivePixelGrid, PixelGrid, PixelStructureResult } from '../../pixelStructureCore';
import type {
  AtkinsonConfig,
  RenderAdaptiveOutput,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderRegularOutput,
  RenderingEngine,
} from '../types';

/**
 * Bill Atkinson's error-diffusion kernel distributes 1/8 of quantization error to 6 neighbors
 * (total 6/8 = 75%), intentionally discarding 2/8 for crisp Macintosh-style highlights and shadows.
 */
const ATKINSON_WEIGHT = 1 / 8;

function renderAtkinsonRegular(
  grid: PixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: AtkinsonConfig,
  startMs: number
): RenderRegularOutput {
  const { cols, rows, rgba } = grid;
  const total = cols * rows;
  const out = new Uint8ClampedArray(total * 4);
  const weight = ATKINSON_WEIGHT * cfg.strength;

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
      const r = adjustChannelTone(sr, cfg.bias, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.bias, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.bias, cfg.contrast);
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
        const share = (oldVal - newVal) * weight;

        const rgb = lerpRgb(darkRgb, lightRgb, newVal / 255);
        const outIdx = i * 4;
        out[outIdx] = rgb[0];
        out[outIdx + 1] = rgb[1];
        out[outIdx + 2] = rgb[2];
        out[outIdx + 3] = rgba[outIdx + 3];

        // 6 Atkinson neighbors: (x+1,y), (x+2,y), (x-1,y+1), (x,y+1), (x+1,y+1), (x,y+2)
        const x1 = x + step;
        const x2 = x + step * 2;
        if (x1 >= 0 && x1 < cols) lumaBuf[y * cols + x1] += share;
        if (x2 >= 0 && x2 < cols) lumaBuf[y * cols + x2] += share;
        if (y + 1 < rows) {
          const r1 = (y + 1) * cols;
          const xm1 = x - step;
          if (xm1 >= 0 && xm1 < cols) lumaBuf[r1 + xm1] += share;
          lumaBuf[r1 + x] += share;
          if (x1 >= 0 && x1 < cols) lumaBuf[r1 + x1] += share;
        }
        if (y + 2 < rows) {
          lumaBuf[(y + 2) * cols + x] += share;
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
      rBuf[i] = adjustChannelTone(sr, cfg.bias, cfg.contrast);
      gBuf[i] = adjustChannelTone(sg, cfg.bias, cfg.contrast);
      bBuf[i] = adjustChannelTone(sb, cfg.bias, cfg.contrast);
    }

    const paletteRgb =
      colorConfig.mode === 'palette' ? resolveActivePaletteRgb(colorConfig) : null;
    const matcher = paletteRgb
      ? createPaletteMatcher(paletteRgb, colorConfig.distanceMetric)
      : null;
    const levels = cfg.levels;

    const addErr = (idx: number, er: number, eg: number, eb: number) => {
      rBuf[idx] += er;
      gBuf[idx] += eg;
      bBuf[idx] += eb;
    };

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

        const er = (oldR - newR) * weight;
        const eg = (oldG - newG) * weight;
        const eb = (oldB - newB) * weight;

        const x1 = x + step;
        const x2 = x + step * 2;
        if (x1 >= 0 && x1 < cols) addErr(y * cols + x1, er, eg, eb);
        if (x2 >= 0 && x2 < cols) addErr(y * cols + x2, er, eg, eb);
        if (y + 1 < rows) {
          const r1 = (y + 1) * cols;
          const xm1 = x - step;
          if (xm1 >= 0 && xm1 < cols) addErr(r1 + xm1, er, eg, eb);
          addErr(r1 + x, er, eg, eb);
          if (x1 >= 0 && x1 < cols) addErr(r1 + x1, er, eg, eb);
        }
        if (y + 2 < rows) {
          addErr((y + 2) * cols + x, er, eg, eb);
        }
      }
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'regular',
    engineId: 'atkinson',
    cols,
    rows,
    rgba: out,
    renderMs: Math.max(0, endMs - startMs),
  };
}

/**
 * Spatial 6-probe Atkinson error diffusion across variable-size Adaptive Quadtree cells.
 * Intentionally caps total diffused energy to 6/8 (75%) to preserve Atkinson's crisp tonal signature.
 */
function renderAtkinsonAdaptive(
  grid: AdaptivePixelGrid,
  colorConfig: ColorCoreConfig,
  cfg: AtkinsonConfig,
  startMs: number
): RenderAdaptiveOutput {
  const { cells, sourceWidth, sourceHeight, minCellSize } = grid;
  const count = cells.length;
  const weight = ATKINSON_WEIGHT * cfg.strength;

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
    return cellMap[Math.min(mapH - 1, Math.floor(py / mapStep)) * mapW + Math.min(mapW - 1, Math.floor(px / mapStep))];
  };

  const visited = new Uint8Array(count);
  const renderedCells: RenderedAdaptiveCell[] = new Array(count);
  const neighborIds = new Int32Array(6);
  const neighborMults = new Float32Array(6);

  const gatherAtkinsonNeighbors = (cellIdx: number, reverse: boolean): number => {
    const c = cells[cellIdx];
    const dir = reverse ? -1 : 1;
    const p1 = Math.max(1, Math.floor(mapStep * 0.75));
    const p2 = p1 + Math.max(minCellSize, Math.floor(c.width * 0.75));
    const right1 = dir > 0 ? c.x + c.width + p1 : c.x - p1;
    const right2 = dir > 0 ? c.x + c.width + p2 : c.x - p2;
    const left1 = dir > 0 ? c.x - p1 : c.x + c.width + p1;
    const midX = c.x + c.width * 0.5;
    const midY = c.y + c.height * 0.5;
    const below1 = c.y + c.height + p1;
    const below2 = c.y + c.height + p1 + Math.max(minCellSize, Math.floor(c.height * 0.75));

    const candidates = [
      lookupCell(right1, midY),
      lookupCell(right2, midY),
      lookupCell(left1, below1),
      lookupCell(midX, below1),
      lookupCell(right1, below1),
      lookupCell(midX, below2),
    ];

    let uniqueCount = 0;
    for (let k = 0; k < 6; k++) {
      const nid = candidates[k];
      if (nid < 0 || nid === cellIdx || visited[nid]) continue;
      let found = -1;
      for (let u = 0; u < uniqueCount; u++) {
        if (neighborIds[u] === nid) {
          found = u;
          break;
        }
      }
      if (found >= 0) {
        neighborMults[found] += 1;
      } else {
        neighborIds[uniqueCount] = nid;
        neighborMults[uniqueCount] = 1;
        uniqueCount++;
      }
    }
    return uniqueCount;
  };

  if (colorConfig.mode === 'monochrome') {
    const lumaBuf = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const r = adjustChannelTone(sr, cfg.bias, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.bias, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.bias, cfg.contrast);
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
      const share = (oldVal - newVal) * weight;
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

      const reverse = cfg.serpentine && (Math.floor(c.y / bandHeight) & 1) === 1;
      const nCount = gatherAtkinsonNeighbors(idx, reverse);
      const srcArea = c.width * c.height;
      for (let u = 0; u < nCount; u++) {
        const nid = neighborIds[u];
        const nc = cells[nid];
        const areaScale = Math.min(1, srcArea / Math.max(1, nc.width * nc.height));
        lumaBuf[nid] += share * neighborMults[u] * areaScale;
      }
    }
  } else {
    const rBuf = new Float32Array(count);
    const gBuf = new Float32Array(count);
    const bBuf = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      rBuf[i] = adjustChannelTone(sr, cfg.bias, cfg.contrast);
      gBuf[i] = adjustChannelTone(sg, cfg.bias, cfg.contrast);
      bBuf[i] = adjustChannelTone(sb, cfg.bias, cfg.contrast);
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

      const er = (oldR - newR) * weight;
      const eg = (oldG - newG) * weight;
      const eb = (oldB - newB) * weight;

      const reverse = cfg.serpentine && (Math.floor(c.y / bandHeight) & 1) === 1;
      const nCount = gatherAtkinsonNeighbors(idx, reverse);
      const srcArea = c.width * c.height;
      for (let u = 0; u < nCount; u++) {
        const nid = neighborIds[u];
        const nc = cells[nid];
        const areaScale = Math.min(1, srcArea / Math.max(1, nc.width * nc.height));
        const mult = neighborMults[u] * areaScale;
        rBuf[nid] += er * mult;
        gBuf[nid] += eg * mult;
        bBuf[nid] += eb * mult;
      }
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: 'adaptive',
    engineId: 'atkinson',
    sourceWidth,
    sourceHeight,
    cells: renderedCells,
    cellCount: count,
    showCellBorders: grid.showCellBorders,
    renderMs: Math.max(0, endMs - startMs),
  };
}

export const atkinsonEngine: RenderingEngine<'atkinson'> = {
  id: 'atkinson',
  name: 'Atkinson Dithering',
  shortName: 'Atkinson',
  family: 'dithering',
  familyLabel: 'Dithering',
  description:
    'Bill Atkinson error diffusion distributing 6/8 of quantization error across 6 neighbors for crisp Macintosh-era contrast.',

  createDefaultConfig(): AtkinsonConfig {
    return {
      strength: 1.0,
      serpentine: false,
      levels: 2,
      contrast: 10,
      bias: 0,
    };
  },

  validateConfig(config: AtkinsonConfig): AtkinsonConfig {
    return {
      strength: clamp(config.strength, 0, 1),
      serpentine: Boolean(config.serpentine),
      levels: Math.round(clamp(config.levels, 2, 8)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
      bias: Math.round(clamp(config.bias, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: AtkinsonConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    if (structure.kind === 'adaptive') {
      return renderAtkinsonAdaptive(structure, colorConfig, cfg, startMs);
    }
    return renderAtkinsonRegular(structure, colorConfig, cfg, startMs);
  },
};
