import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  HalftoneSquareConfig,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import {
  extractAdaptiveCellRects,
  extractPatternCells,
  resolveMarkColorHex,
  resolvePatternColors,
} from './patternHelpers';

export const halftoneSquareEngine: RenderingEngine<'halftone-square'> = {
  id: 'halftone-square',
  name: 'Square Halftone',
  shortName: 'Square HT',
  family: 'pattern',
  familyLabel: 'Pattern Rendering',
  description:
    'Geometric square-to-diamond halftone screen sizing rotated square tiles proportionally to cell tonal density.',

  createDefaultConfig(): HalftoneSquareConfig {
    return {
      rotationAngle: 45,
      fillScale: 1.05,
      contrast: 10,
      invert: false,
    };
  },

  validateConfig(config: HalftoneSquareConfig): HalftoneSquareConfig {
    return {
      rotationAngle: clamp(Math.round(config.rotationAngle), 0, 90),
      fillScale: clamp(config.fillScale, 0.4, 1.6),
      contrast: clamp(Math.round(config.contrast), -100, 100),
      invert: Boolean(config.invert),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: HalftoneSquareConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    const preferDarkGround = colorConfig.mode !== 'monochrome';
    const colors = resolvePatternColors(colorConfig, cfg.invert, preferDarkGround);

    const cells = extractPatternCells(structure);
    const primitives: VectorPrimitive[] = [];

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const rawLum = rgbLuminance255(sr, sg, sb);
      const adjLum = adjustChannelTone(rawLum, 0, cfg.contrast) / 255;
      const tone = colors.isDarkGround ? adjLum : 1 - adjLum;

      const span = Math.min(c.width, c.height);
      const side = Math.sqrt(clamp(tone, 0, 1)) * span * cfg.fillScale;
      if (side < 0.4) continue;

      const fill = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);
      const roundedSide = Math.round(side * 100) / 100;
      primitives.push({
        type: 'rect',
        x: Math.round((c.cx - roundedSide * 0.5) * 100) / 100,
        y: Math.round((c.cy - roundedSide * 0.5) * 100) / 100,
        width: roundedSide,
        height: roundedSide,
        rotationDeg: cfg.rotationAngle,
        fill,
      });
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
