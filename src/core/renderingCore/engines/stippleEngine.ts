import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  RenderVectorOutput,
  RenderingEngine,
  StippleConfig,
  VectorPrimitive,
} from '../types';
import { BLUE_NOISE_TILE_SIZE, getBlueNoiseMask64 } from './blueNoiseEngine';
import {
  deterministicHash01,
  extractAdaptiveCellRects,
  extractPatternCells,
  resolveMarkColorHex,
  resolvePatternColors,
} from './patternHelpers';

/**
 * Distributes `count` well-spaced stipple coordinates inside [x, x+w] x [y, y+h]
 * using stratified low-discrepancy sub-cells ordered by the Void-and-Cluster Blue Noise mask
 * plus a single-pass deterministic repulsion step to prevent clumping.
 */
function distributeStipplePoints(
  x: number,
  y: number,
  w: number,
  h: number,
  count: number,
  seed: number,
  bnMask: Float32Array
): Array<[number, number]> {
  if (count <= 0) return [];
  if (count === 1) {
    const jx = (deterministicHash01(seed, 11, 3) - 0.5) * 0.42;
    const jy = (deterministicHash01(seed, 17, 5) - 0.5) * 0.42;
    return [[x + (0.5 + jx) * w, y + (0.5 + jy) * h]];
  }

  const aspect = w / Math.max(1e-3, h);
  const gx = Math.max(1, Math.ceil(Math.sqrt(count * aspect)));
  const gy = Math.max(1, Math.ceil(count / gx));
  const totalSlots = gx * gy;

  // Rank sub-cells deterministically using the 64x64 blue-noise mask so partial fills stay isotropic
  const slotIndices = new Array<number>(totalSlots);
  const slotScores = new Float32Array(totalSlots);
  const baseTileX = Math.floor(x) & (BLUE_NOISE_TILE_SIZE - 1);
  const baseTileY = Math.floor(y) & (BLUE_NOISE_TILE_SIZE - 1);

  for (let sy = 0; sy < gy; sy++) {
    for (let sx = 0; sx < gx; sx++) {
      const idx = sy * gx + sx;
      slotIndices[idx] = idx;
      const mx = (baseTileX + sx * 7 + (seed & 31)) & (BLUE_NOISE_TILE_SIZE - 1);
      const my = (baseTileY + sy * 11 + ((seed >> 5) & 31)) & (BLUE_NOISE_TILE_SIZE - 1);
      slotScores[idx] = bnMask[my * BLUE_NOISE_TILE_SIZE + mx];
    }
  }

  if (count < totalSlots) {
    slotIndices.sort((a, b) => slotScores[a] - slotScores[b]);
  }

  const subW = w / gx;
  const subH = h / gy;
  const pts: Array<[number, number]> = new Array(count);

  for (let k = 0; k < count; k++) {
    const slot = slotIndices[k];
    const sx = slot % gx;
    const sy = Math.floor(slot / gx);
    // Bounded jitter (±0.28 sub-cell) guarantees minimum separation between neighbors
    const jx = (deterministicHash01(seed + k * 13, sx, sy + 1) - 0.5) * 0.56;
    const jy = (deterministicHash01(seed + k * 29, sx + 3, sy) - 0.5) * 0.56;
    pts[k] = [x + (sx + 0.5 + jx) * subW, y + (sy + 0.5 + jy) * subH];
  }

  // Lightweight single-pass pair repulsion for moderate cell populations to eliminate any close pairs
  if (count <= 20) {
    const minDist = Math.min(subW, subH) * 0.72;
    const minDistSq = minDist * minDist;
    const padX = Math.min(w * 0.12, subW * 0.2);
    const padY = Math.min(h * 0.12, subH * 0.2);

    for (let a = 0; a < count; a++) {
      let ax = pts[a][0];
      let ay = pts[a][1];
      for (let b = a + 1; b < count; b++) {
        const dx = ax - pts[b][0];
        const dy = ay - pts[b][1];
        const dSq = dx * dx + dy * dy;
        if (dSq > 1e-6 && dSq < minDistSq) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) * 0.35;
          const ux = dx / d;
          const uy = dy / d;
          ax = clamp(ax + ux * push, x + padX, x + w - padX);
          ay = clamp(ay + uy * push, y + padY, y + h - padY);
          pts[b][0] = clamp(pts[b][0] - ux * push, x + padX, x + w - padX);
          pts[b][1] = clamp(pts[b][1] - uy * push, y + padY, y + h - padY);
        }
      }
      pts[a][0] = ax;
      pts[a][1] = ay;
    }
  }

  return pts;
}

export const stippleEngine: RenderingEngine<'stipple'> = {
  id: 'stipple',
  name: 'Stipple',
  shortName: 'Stipple',
  family: 'pattern',
  familyLabel: 'Pattern Rendering',
  description:
    'Density-driven blue-noise stratified stippling with anti-clumping repulsion and fixed or tone-weighted ink dots.',

  createDefaultConfig(): StippleConfig {
    return {
      density: 5,
      dotRadius: 1.5,
      sizeVariation: 'tone-weighted',
      gamma: 1.15,
      contrast: 12,
      invert: false,
    };
  },

  validateConfig(config: StippleConfig): StippleConfig {
    return {
      density: clamp(Math.round(config.density), 1, 12),
      dotRadius: clamp(config.dotRadius, 0.6, 5.0),
      sizeVariation: config.sizeVariation === 'fixed' ? 'fixed' : 'tone-weighted',
      gamma: clamp(config.gamma, 0.4, 2.4),
      contrast: clamp(Math.round(config.contrast), -100, 100),
      invert: Boolean(config.invert),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: StippleConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    const colors = resolvePatternColors(colorConfig, cfg.invert, false);
    const bnMask = getBlueNoiseMask64();

    const cells = extractPatternCells(structure);
    const primitives: VectorPrimitive[] = [];

    // Reference area keeps ink density uniform across variable-size Adaptive Quadtree cells
    const refArea =
      structure.kind === 'regular'
        ? Math.max(
            4,
            (structure.sourceWidth / Math.max(1, structure.cols)) *
              (structure.sourceHeight / Math.max(1, structure.rows))
          )
        : Math.max(64, (structure.sourceWidth * structure.sourceHeight) / 3600);

    const MAX_PRIMITIVES = 48000;

    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const lum = adjustChannelTone(rgbLuminance255(sr, sg, sb), 0, cfg.contrast) / 255;
      const rawTone = colors.isDarkGround ? lum : 1 - lum;
      const shapedTone = Math.pow(clamp(rawTone, 0, 1), cfg.gamma);
      if (shapedTone < 0.025) continue;

      const areaScale =
        structure.kind === 'adaptive' ? clamp((c.width * c.height) / refArea, 0.25, 12) : 1;
      const expected = shapedTone * cfg.density * areaScale;

      // Blue-noise dithered fractional dot count prevents banding on smooth gradients
      const bnX = Math.floor(c.cx) & (BLUE_NOISE_TILE_SIZE - 1);
      const bnY = Math.floor(c.cy) & (BLUE_NOISE_TILE_SIZE - 1);
      const bnThreshold = bnMask[bnY * BLUE_NOISE_TILE_SIZE + bnX] + 0.5; // [0..1)

      const intCount = Math.floor(expected);
      const frac = expected - intCount;
      const count = Math.min(48, intCount + (frac > bnThreshold ? 1 : 0));
      if (count <= 0) continue;

      const fill = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);
      const baseR =
        cfg.sizeVariation === 'tone-weighted'
          ? cfg.dotRadius * (0.55 + 0.72 * shapedTone)
          : cfg.dotRadius;
      const safeR = Math.round(clamp(baseR, 0.35, Math.max(0.6, Math.min(c.width, c.height) * 0.48)) * 100) / 100;

      const pts = distributeStipplePoints(c.x, c.y, c.width, c.height, count, i * 19 + 7, bnMask);
      for (let k = 0; k < pts.length; k++) {
        if (primitives.length >= MAX_PRIMITIVES) break;
        primitives.push({
          type: 'circle',
          cx: Math.round(pts[k][0] * 100) / 100,
          cy: Math.round(pts[k][1] * 100) / 100,
          r: safeR,
          fill,
        });
      }
    }

    return {
      kind: 'vector',
      engineId: this.id,
      structureKind: structure.kind,
      sourceWidth: structure.sourceWidth,
      sourceHeight: structure.sourceHeight,
      cols: structure.kind === 'regular' ? structure.cols : undefined,
      rows: structure.kind === 'regular' ? structure.rows : undefined,
      cellCount: structure.kind === 'adaptive' ? structure.cellCount : undefined,
      adaptiveCellRects: extractAdaptiveCellRects(structure),
      showCellBorders: structure.kind === 'adaptive' ? structure.showCellBorders : undefined,
      backgroundColor: colors.backgroundColor,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
