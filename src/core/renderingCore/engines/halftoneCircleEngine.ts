import {
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  HalftoneCircleConfig,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import {
  extractAdaptiveCellRects,
  extractPatternCells,
  resolveMarkColorHex,
  resolvePatternColors,
  sampleRegularGridBilinear,
} from './patternHelpers';

export const halftoneCircleEngine: RenderingEngine<'halftone-circle'> = {
  id: 'halftone-circle',
  name: 'Circular Halftone',
  shortName: 'Circle HT',
  family: 'pattern',
  familyLabel: 'Pattern Rendering',
  description:
    'Print halftone screen rendering area-proportional circular dots across rotated regular lattices or adaptive quadtree cells.',

  createDefaultConfig(): HalftoneCircleConfig {
    return {
      angle: 45,
      dotScale: 1.15,
      minRadiusRatio: 0.04,
      maxRadiusRatio: 0.96,
      invert: false,
      colorMode: 'ink-on-paper',
    };
  },

  validateConfig(config: HalftoneCircleConfig): HalftoneCircleConfig {
    const minRatio = clamp(config.minRadiusRatio, 0, 0.45);
    const maxRatio = clamp(config.maxRadiusRatio, Math.max(0.25, minRatio + 0.05), 1.05);
    return {
      angle: clamp(Math.round(config.angle), 0, 90),
      dotScale: clamp(config.dotScale, 0.4, 1.8),
      minRadiusRatio: minRatio,
      maxRadiusRatio: maxRatio,
      invert: Boolean(config.invert),
      colorMode: config.colorMode === 'color-core' ? 'color-core' : 'ink-on-paper',
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: HalftoneCircleConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    const forceMono = cfg.colorMode === 'ink-on-paper';
    const preferDarkGround = !forceMono && colorConfig.mode !== 'monochrome';
    const colors = resolvePatternColors(colorConfig, cfg.invert, preferDarkGround);

    const primitives: VectorPrimitive[] = [];
    const srcW = structure.sourceWidth;
    const srcH = structure.sourceHeight;

    const emitDot = (
      cx: number,
      cy: number,
      halfPitch: number,
      r: number,
      g: number,
      b: number,
      a: number
    ) => {
      if (a < 10) return;
      const [sr, sg, sb] = applyChannelSeparation(r, g, b, colorConfig.channel, colorConfig.mode);
      const lum = rgbLuminance255(sr, sg, sb) / 255;
      // On light ground, darker image regions produce larger dots; on dark ground, brighter regions produce larger dots
      const tone = colors.isDarkGround ? lum : 1 - lum;

      const rawRadius = Math.sqrt(clamp(tone, 0, 1)) * halfPitch * cfg.dotScale;
      const minR = halfPitch * cfg.minRadiusRatio;
      const maxR = halfPitch * cfg.maxRadiusRatio;
      const radius = clamp(rawRadius, minR, maxR);
      if (radius < 0.25) return;

      const fill = resolveMarkColorHex(r, g, b, colorConfig, colors, forceMono);
      primitives.push({
        type: 'circle',
        cx: Math.round(cx * 100) / 100,
        cy: Math.round(cy * 100) / 100,
        r: Math.round(radius * 100) / 100,
        fill,
      });
    };

    if (structure.kind === 'adaptive') {
      const cells = extractPatternCells(structure);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const halfPitch = Math.min(c.width, c.height) * 0.5;
        emitDot(c.cx, c.cy, halfPitch, c.r, c.g, c.b, c.a);
      }
      return {
        kind: 'vector',
        engineId: this.id,
        structureKind: 'adaptive',
        sourceWidth: srcW,
        sourceHeight: srcH,
        cellCount: structure.cellCount,
        adaptiveCellRects: extractAdaptiveCellRects(structure),
        showCellBorders: structure.showCellBorders,
        backgroundColor: colors.backgroundColor,
        primitives,
        primitiveCount: primitives.length,
        renderMs: performance.now() - t0,
      };
    }

    // Regular Grid: support genuine rotated print halftone screen angle (0..90 deg)
    const cellW = srcW / Math.max(1, structure.cols);
    const cellH = srcH / Math.max(1, structure.rows);
    const pitch = Math.max(2, (cellW + cellH) * 0.5);
    const halfPitch = pitch * 0.5;

    if (cfg.angle === 0 || cfg.angle === 90) {
      const cells = extractPatternCells(structure);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        emitDot(c.cx, c.cy, Math.min(c.width, c.height) * 0.5, c.r, c.g, c.b, c.a);
      }
    } else {
      const rad = (cfg.angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const midX = srcW * 0.5;
      const midY = srcH * 0.5;
      const diag = Math.hypot(srcW, srcH) * 0.5 + pitch;
      const steps = Math.ceil(diag / pitch);

      for (let gy = -steps; gy <= steps; gy++) {
        const ly = gy * pitch;
        for (let gx = -steps; gx <= steps; gx++) {
          const lx = gx * pitch;
          const px = midX + lx * cos - ly * sin;
          const py = midY + lx * sin + ly * cos;
          if (px < -halfPitch || px > srcW + halfPitch || py < -halfPitch || py > srcH + halfPitch) {
            continue;
          }
          const clampedX = clamp(px, 0, srcW - 0.001);
          const clampedY = clamp(py, 0, srcH - 0.001);
          const [r, g, b, a] = sampleRegularGridBilinear(structure, clampedX, clampedY);
          emitDot(px, py, halfPitch, r, g, b, a);
        }
      }
    }

    return {
      kind: 'vector',
      engineId: this.id,
      structureKind: 'regular',
      sourceWidth: srcW,
      sourceHeight: srcH,
      cols: structure.cols,
      rows: structure.rows,
      backgroundColor: colors.backgroundColor,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
