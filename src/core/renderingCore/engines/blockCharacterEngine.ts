import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  rgbLuminance255,
  type ColorCoreConfig,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  BlockCharacterConfig,
  BlockCharacterSet,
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

/**
 * Computes 4 sub-quadrant luminance samples (TL, TR, BL, BR) inside a cell so
 * Quadrant 2x2 and Half-Block reconstructions capture crisp sub-cell geometry.
 */
function sampleSubQuadrants(
  structure: PixelStructureResult,
  x: number,
  y: number,
  w: number,
  h: number,
  fallbackLum: number,
  colorConfig: ColorCoreConfig,
  contrast: number
): [number, number, number, number] {
  if (structure.kind !== 'regular') {
    // On Adaptive Grid, derive gentle tonal quadrant activation from cell luminance
    const base = adjustChannelTone(fallbackLum, 0, contrast);
    return [base, base, base, base];
  }

  const pts: Array<[number, number]> = [
    [x + w * 0.25, y + h * 0.25],
    [x + w * 0.75, y + h * 0.25],
    [x + w * 0.25, y + h * 0.75],
    [x + w * 0.75, y + h * 0.75],
  ];

  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const [r, g, b] = sampleRegularGridBilinear(structure, pts[i][0], pts[i][1]);
    const [sr, sg, sb] = applyChannelSeparation(r, g, b, colorConfig.channel, colorConfig.mode);
    out[i] = adjustChannelTone(rgbLuminance255(sr, sg, sb), 0, contrast);
  }
  return out;
}

export const blockCharacterEngine: RenderingEngine<'block-character'> = {
  id: 'block-character',
  name: 'Block Character',
  shortName: 'Blocks',
  family: 'display',
  familyLabel: 'Display Simulation',
  description:
    'Retro Teletext / PETSCII / ANSI geometric block-element reconstruction using crisp 2×2 quadrant, half-block, and shade density tiles.',

  createDefaultConfig(): BlockCharacterConfig {
    return {
      blockSet: 'quadrant-2x2',
      subCellContrast: 22,
      threshold: 124,
      invert: false,
    };
  },

  validateConfig(config: BlockCharacterConfig): BlockCharacterConfig {
    const validSets: BlockCharacterSet[] = ['quadrant-2x2', 'half-blocks', 'shade-blocks'];
    return {
      blockSet: validSets.includes(config.blockSet) ? config.blockSet : 'quadrant-2x2',
      subCellContrast: clamp(Math.round(config.subCellContrast), -100, 100),
      threshold: clamp(Math.round(config.threshold), 20, 235),
      invert: Boolean(config.invert),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: BlockCharacterConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);
    // Terminal/teletext aesthetic defaults to dark ground with glowing/colored foreground blocks
    const colors = resolvePatternColors(colorConfig, cfg.invert, true);

    const cells = extractPatternCells(structure);
    const primitives: VectorPrimitive[] = [];
    const MAX_PRIMITIVES = 64000;

    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const cellLum = rgbLuminance255(sr, sg, sb);
      const fgHex = resolveMarkColorHex(c.r, c.g, c.b, colorConfig, colors, false);

      const x = c.x;
      const y = c.y;
      const w = c.width;
      const h = c.height;
      const hw = w * 0.5;
      const hh = h * 0.5;

      const pushRect = (rx: number, ry: number, rw: number, rh: number) => {
        primitives.push({
          type: 'rect',
          x: Math.round(rx * 100) / 100,
          y: Math.round(ry * 100) / 100,
          width: Math.round(rw * 100) / 100,
          height: Math.round(rh * 100) / 100,
          fill: fgHex,
        });
      };

      const isActive = (lum: number): boolean =>
        colors.isDarkGround ? lum >= cfg.threshold : lum <= cfg.threshold;

      if (cfg.blockSet === 'quadrant-2x2') {
        const [tl, tr, bl, br] = sampleSubQuadrants(
          structure,
          x,
          y,
          w,
          h,
          cellLum,
          colorConfig,
          cfg.subCellContrast
        );

        let bTL = isActive(tl);
        let bTR = isActive(tr);
        let bBL = isActive(bl);
        let bBR = isActive(br);

        // On Adaptive Grid cells where all 4 quadrants share cellLum, map intermediate tones to classic 2x2 sub-block patterns
        if (structure.kind === 'adaptive') {
          const adj = adjustChannelTone(cellLum, 0, cfg.subCellContrast);
          const norm = colors.isDarkGround ? adj / 255 : 1 - adj / 255;
          const threshNorm = cfg.threshold / 255;
          const delta = norm - (threshNorm - 0.35);
          if (delta < 0.16) {
            bTL = bTR = bBL = bBR = false;
          } else if (delta < 0.34) {
            bTL = true;
            bTR = bBL = bBR = false;
          } else if (delta < 0.52) {
            bTL = bBR = true;
            bTR = bBL = false;
          } else if (delta < 0.7) {
            bTL = bTR = bBL = true;
            bBR = false;
          } else {
            bTL = bTR = bBL = bBR = true;
          }
        }

        // Merge adjacent active quadrants cleanly into minimal vector rects
        if (bTL && bTR && bBL && bBR) {
          pushRect(x, y, w, h);
        } else if (bTL && bTR && !bBL && !bBR) {
          pushRect(x, y, w, hh);
        } else if (!bTL && !bTR && bBL && bBR) {
          pushRect(x, y + hh, w, hh);
        } else if (bTL && bBL && !bTR && !bBR) {
          pushRect(x, y, hw, h);
        } else if (!bTL && !bBL && bTR && bBR) {
          pushRect(x + hw, y, hw, h);
        } else {
          if (bTL) pushRect(x, y, hw, hh);
          if (bTR) pushRect(x + hw, y, hw, hh);
          if (bBL) pushRect(x, y + hh, hw, hh);
          if (bBR) pushRect(x + hw, y + hh, hw, hh);
        }
      } else if (cfg.blockSet === 'half-blocks') {
        const [tl, tr, bl, br] = sampleSubQuadrants(
          structure,
          x,
          y,
          w,
          h,
          cellLum,
          colorConfig,
          cfg.subCellContrast
        );
        const topAvg = (tl + tr) * 0.5;
        const botAvg = (bl + br) * 0.5;
        const leftAvg = (tl + bl) * 0.5;
        const rightAvg = (tr + br) * 0.5;

        const topOn = isActive(topAvg);
        const botOn = isActive(botAvg);
        const leftOn = isActive(leftAvg);
        const rightOn = isActive(rightAvg);

        if (topOn && botOn) {
          pushRect(x, y, w, h);
        } else if (topOn || botOn) {
          if (Math.abs(leftAvg - rightAvg) > Math.abs(topAvg - botAvg) * 1.15 && (leftOn !== rightOn)) {
            if (leftOn) pushRect(x, y, hw, h);
            else pushRect(x + hw, y, hw, h);
          } else {
            if (topOn) pushRect(x, y, w, hh);
            else pushRect(x, y + hh, w, hh);
          }
        } else if (leftOn !== rightOn) {
          if (leftOn) pushRect(x, y, hw, h);
          else pushRect(x + hw, y, hw, h);
        }
      } else {
        // Shade blocks (CP437 / ANSI 5-step: empty, ░ 25%, ▒ 50%, ▓ 75%, █ 100%)
        const adj = adjustChannelTone(cellLum, 0, cfg.subCellContrast);
        const biasShift = (128 - cfg.threshold) * 0.65;
        const eff = clamp(adj + (colors.isDarkGround ? biasShift : -biasShift), 0, 255);
        const norm = colors.isDarkGround ? eff / 255 : 1 - eff / 255;

        if (norm < 0.16) {
          continue; // Empty block
        } else if (norm >= 0.84) {
          pushRect(x, y, w, h); // Full block █
        } else if (norm < 0.38) {
          // Light shade ░ (25% geometric micro-dot pattern inside 2x2)
          pushRect(x, y, hw * 0.82, hh * 0.82);
        } else if (norm < 0.62) {
          // Medium shade ▒ (50% crisp 2x2 checkerboard)
          pushRect(x, y, hw, hh);
          pushRect(x + hw, y + hh, hw, hh);
        } else {
          // Dark shade ▓ (75% inverted micro-cutout)
          pushRect(x, y, w, hh);
          pushRect(x, y + hh, hw, hh);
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
