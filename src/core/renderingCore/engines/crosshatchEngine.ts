import {
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  CrosshatchConfig,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import {
  deterministicHash01,
  extractAdaptiveCellRects,
  extractPatternCells,
  resolveMarkColorHex,
  resolvePatternColors,
} from './patternHelpers';

/** Progressive engraving hatch layer angle offsets relative to baseAngle */
const LAYER_ANGLE_OFFSETS = [0, 90, -45, 45, 22.5] as const;

/**
 * Exact Liang-Barsky parametric line-segment vs AABB clipping.
 * Returns clipped [x1, y1, x2, y2] or null if segment misses the box.
 */
export function clipLineToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): [number, number, number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const xMin = rx;
  const xMax = rx + rw;
  const yMin = ry;
  const yMax = ry + rh;

  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - xMin, xMax - x1, y1 - yMin, yMax - y1];

  for (let i = 0; i < 4; i++) {
    const pi = p[i];
    const qi = q[i];
    if (Math.abs(pi) < 1e-9) {
      if (qi < 0) return null;
    } else {
      const t = qi / pi;
      if (pi < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }

  if (t0 >= t1) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

export const crosshatchEngine: RenderingEngine<'crosshatch'> = {
  id: 'crosshatch',
  name: 'Crosshatch',
  shortName: 'Crosshatch',
  family: 'pattern',
  familyLabel: 'Pattern Rendering',
  description:
    'Multi-layer engraving crosshatch that divides luminance into tonal bands and layers clipped parallel line sets at progressive angles.',

  createDefaultConfig(): CrosshatchConfig {
    return {
      levels: 4,
      baseAngle: 45,
      lineWeight: 1.15,
      spacing: 0.45,
      jitter: 18,
      invert: false,
    };
  },

  validateConfig(config: CrosshatchConfig): CrosshatchConfig {
    return {
      levels: clamp(Math.round(config.levels), 2, 5),
      baseAngle: clamp(Math.round(config.baseAngle), 0, 180),
      lineWeight: clamp(config.lineWeight, 0.5, 4.0),
      spacing: clamp(config.spacing, 0.2, 1.0),
      jitter: clamp(Math.round(config.jitter), 0, 100),
      invert: Boolean(config.invert),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: CrosshatchConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    const colors = resolvePatternColors(colorConfig, cfg.invert, false);

    const cells = extractPatternCells(structure);
    const primitives: VectorPrimitive[] = [];

    // Precompute layer direction & normal vectors
    const layerAxes = Array.from({ length: cfg.levels }, (_, idx) => {
      const deg = (cfg.baseAngle + LAYER_ANGLE_OFFSETS[idx]) % 180;
      const rad = (deg * Math.PI) / 180;
      const tx = Math.cos(rad);
      const ty = Math.sin(rad);
      // Unit normal perpendicular to stroke direction
      const nx = -ty;
      const ny = tx;
      return { tx, ty, nx, ny };
    });

    // Global base hatch pitch keeps adjacent cells aligned cleanly like continuous engraving
    const baseCellSpan =
      structure.kind === 'regular'
        ? Math.min(
            structure.sourceWidth / Math.max(1, structure.cols),
            structure.sourceHeight / Math.max(1, structure.rows)
          )
        : Math.max(6, Math.min(structure.sourceWidth, structure.sourceHeight) / 48);

    const globalStepPx = Math.max(2.4, baseCellSpan * cfg.spacing);
    const jitterScale = (cfg.jitter / 100) * Math.min(globalStepPx * 0.35, 2.2);
    const MAX_PRIMITIVES = 55000;

    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const lum = rgbLuminance255(sr, sg, sb) / 255;
      const density = colors.isDarkGround ? lum : 1 - lum;

      // Divide [0..1] into (levels + 1) tonal bands: band 0 stays unhatched negative space
      const activeLayers = Math.min(cfg.levels, Math.floor(density * (cfg.levels + 0.65)));
      if (activeLayers <= 0) continue;

      const stroke = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);
      const diag = Math.hypot(c.width, c.height);

      // On Adaptive Grid, allow tiny cells to tighten pitch gracefully while keeping large cells structured
      const cellStep =
        structure.kind === 'adaptive'
          ? Math.max(2.2, Math.min(globalStepPx, Math.min(c.width, c.height) * Math.max(0.32, cfg.spacing)))
          : globalStepPx;

      const x0 = c.x;
      const y0 = c.y;
      const x1 = c.x + c.width;
      const y1 = c.y + c.height;

      for (let layer = 0; layer < activeLayers; layer++) {
        if (primitives.length >= MAX_PRIMITIVES) break;
        const { tx, ty, nx, ny } = layerAxes[layer];

        // Project 4 cell corners onto normal to find exact parallel hatch line indices
        const p00 = x0 * nx + y0 * ny;
        const p10 = x1 * nx + y0 * ny;
        const p01 = x0 * nx + y1 * ny;
        const p11 = x1 * nx + y1 * ny;
        const minP = Math.min(p00, p10, p01, p11);
        const maxP = Math.max(p00, p10, p01, p11);

        // Project center onto tangent to anchor segment endpoints cleanly outside cell before clipping
        const centerT = c.cx * tx + c.cy * ty;
        const kMin = Math.ceil(minP / cellStep);
        const kMax = Math.floor(maxP / cellStep);

        // Ensure at least one central hatch stroke when cell is narrower than global pitch
        const startK = kMin <= kMax ? kMin : Math.round(((minP + maxP) * 0.5) / cellStep);
        const endK = kMin <= kMax ? kMax : startK;

        for (let k = startK; k <= endK; k++) {
          const offset = k * cellStep;
          const ox = offset * nx + centerT * tx;
          const oy = offset * ny + centerT * ty;

          const clipped = clipLineToRect(
            ox - tx * diag,
            oy - ty * diag,
            ox + tx * diag,
            oy + ty * diag,
            x0,
            y0,
            c.width,
            c.height
          );
          if (!clipped) continue;

          let [lx1, ly1, lx2, ly2] = clipped;
          if (jitterScale > 0.01) {
            const j1 = (deterministicHash01(k, layer * 31 + i, 1) - 0.5) * 2 * jitterScale;
            const j2 = (deterministicHash01(k, layer * 31 + i, 2) - 0.5) * 2 * jitterScale;
            lx1 += nx * j1;
            ly1 += ny * j1;
            lx2 += nx * j2;
            ly2 += ny * j2;
          }

          const segLenSq = (lx2 - lx1) * (lx2 - lx1) + (ly2 - ly1) * (ly2 - ly1);
          if (segLenSq < 0.36) continue;

          primitives.push({
            type: 'line',
            x1: Math.round(lx1 * 100) / 100,
            y1: Math.round(ly1 * 100) / 100,
            x2: Math.round(lx2 * 100) / 100,
            y2: Math.round(ly2 * 100) / 100,
            strokeWidth: cfg.lineWeight,
            stroke,
          });
        }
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
