import {
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  hexToRgb,
  resolveActivePaletteHex,
  rgbLuminance255,
  rgbToHex,
  type ColorCoreConfig,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  PhosphorGridConfig,
  PhosphorMaskLayout,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import { extractAdaptiveCellRects, extractPatternCells } from './patternHelpers';

export const phosphorGridEngine: RenderingEngine<'phosphor-grid'> = {
  id: 'phosphor-grid',
  name: 'Phosphor Grid',
  shortName: 'Phosphor',
  family: 'display',
  familyLabel: 'Display Simulation',
  description:
    'RGB subpixel aperture-grille, shadow-mask, and slot-mask CRT simulation splitting every cell into individually driven Red, Green, and Blue phosphors.',

  createDefaultConfig(): PhosphorGridConfig {
    return {
      layout: 'aperture-grille',
      subpixelGap: 0.16,
      brightnessBoost: 1.45,
      blackMaskContrast: 78,
    };
  },

  validateConfig(config: PhosphorGridConfig): PhosphorGridConfig {
    const validLayouts: PhosphorMaskLayout[] = ['aperture-grille', 'shadow-mask', 'slot-mask'];
    return {
      layout: validLayouts.includes(config.layout) ? config.layout : 'aperture-grille',
      subpixelGap: clamp(config.subpixelGap, 0.05, 0.4),
      brightnessBoost: clamp(config.brightnessBoost, 1.0, 2.2),
      blackMaskContrast: clamp(Math.round(config.blackMaskContrast), 0, 100),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: PhosphorGridConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);

    // Mask backing darkness inversely follows blackMaskContrast
    const maskTone = Math.round(((100 - cfg.blackMaskContrast) / 100) * 34);
    const maskBgHex = rgbToHex(maskTone, maskTone, Math.min(255, maskTone + 3));

    const monoDark = hexToRgb(colorConfig.monochrome.darkColor);
    const monoLight = hexToRgb(colorConfig.monochrome.lightColor);
    const matcher =
      colorConfig.mode === 'palette'
        ? createPaletteMatcher(
            resolveActivePaletteHex(colorConfig).map(hexToRgb),
            colorConfig.distanceMetric
          )
        : null;

    const cells = extractPatternCells(structure);
    const primitives: VectorPrimitive[] = [];
    const MAX_PRIMITIVES = 64000;

    for (let i = 0; i < cells.length; i++) {
      if (primitives.length >= MAX_PRIMITIVES) break;
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      let rgb: RgbTuple;
      if (colorConfig.mode === 'monochrome') {
        const t = rgbLuminance255(sr, sg, sb) / 255;
        rgb = [
          Math.round(monoDark[0] + (monoLight[0] - monoDark[0]) * t),
          Math.round(monoDark[1] + (monoLight[1] - monoDark[1]) * t),
          Math.round(monoDark[2] + (monoLight[2] - monoDark[2]) * t),
        ];
      } else if (colorConfig.mode === 'palette' && matcher) {
        rgb = matcher.match(sr, sg, sb);
      } else {
        rgb = [sr, sg, sb];
      }

      const rVal = Math.round(clamp(rgb[0] * cfg.brightnessBoost, 0, 255));
      const gVal = Math.round(clamp(rgb[1] * cfg.brightnessBoost, 0, 255));
      const bVal = Math.round(clamp(rgb[2] * cfg.brightnessBoost, 0, 255));

      const rHex = rgbToHex(rVal, Math.round(rVal * 0.05), Math.round(rVal * 0.03));
      const gHex = rgbToHex(Math.round(gVal * 0.04), gVal, Math.round(gVal * 0.06));
      const bHex = rgbToHex(Math.round(bVal * 0.04), Math.round(bVal * 0.09), bVal);

      const gapX = c.width * cfg.subpixelGap;
      const gapY = c.height * cfg.subpixelGap;

      if (cfg.layout === 'aperture-grille') {
        // 3 vertical phosphor stripes side-by-side (Sony Trinitron style)
        const subW = Math.max(0.45, (c.width - gapX) / 3);
        const stripeGap = gapX / 3;
        const stripeH = Math.max(0.6, c.height - gapY * 0.55);
        const y = Math.round((c.y + (c.height - stripeH) * 0.5) * 100) / 100;
        const w = Math.round(subW * 100) / 100;
        const h = Math.round(stripeH * 100) / 100;

        if (rVal > 6) {
          primitives.push({
            type: 'rect',
            x: Math.round((c.x + stripeGap * 0.5) * 100) / 100,
            y,
            width: w,
            height: h,
            fill: rHex,
          });
        }
        if (gVal > 6) {
          primitives.push({
            type: 'rect',
            x: Math.round((c.x + stripeGap * 0.5 + subW + stripeGap) * 100) / 100,
            y,
            width: w,
            height: h,
            fill: gHex,
          });
        }
        if (bVal > 6) {
          primitives.push({
            type: 'rect',
            x: Math.round((c.x + stripeGap * 0.5 + (subW + stripeGap) * 2) * 100) / 100,
            y,
            width: w,
            height: h,
            fill: bHex,
          });
        }
      } else if (cfg.layout === 'shadow-mask') {
        // Delta triad of 3 circular phosphor dots (classic shadow-mask CRT)
        const span = Math.min(c.width, c.height);
        const dotR = Math.max(0.4, span * (0.24 - cfg.subpixelGap * 0.28));
        const rRounded = Math.round(dotR * 100) / 100;
        const stagger = (Math.floor(c.y / Math.max(1, c.height)) & 1) === 1 ? span * 0.06 : 0;

        if (rVal > 6) {
          primitives.push({
            type: 'circle',
            cx: Math.round((c.x + c.width * 0.28 + stagger) * 100) / 100,
            cy: Math.round((c.y + c.height * 0.30) * 100) / 100,
            r: rRounded,
            fill: rHex,
          });
        }
        if (gVal > 6) {
          primitives.push({
            type: 'circle',
            cx: Math.round((c.x + c.width * 0.72 + stagger) * 100) / 100,
            cy: Math.round((c.y + c.height * 0.30) * 100) / 100,
            r: rRounded,
            fill: gHex,
          });
        }
        if (bVal > 6) {
          primitives.push({
            type: 'circle',
            cx: Math.round((c.x + c.width * 0.50 + stagger) * 100) / 100,
            cy: Math.round((c.y + c.height * 0.72) * 100) / 100,
            r: rRounded,
            fill: bHex,
          });
        }
      } else {
        // Slot-mask: rounded vertical phosphor capsules with subtle brick stagger
        const subW = Math.max(0.45, (c.width - gapX) / 3);
        const stripeGap = gapX / 3;
        const capsuleH = Math.max(0.6, c.height - gapY * 1.15);
        const rx = Math.round(Math.min(subW, capsuleH) * 0.36 * 100) / 100;
        const colIdx = Math.floor(c.x / Math.max(1, c.width));
        const yStagger = (colIdx & 1) === 1 ? gapY * 0.28 : -gapY * 0.28;
        const baseY = c.y + (c.height - capsuleH) * 0.5 + yStagger;
        const w = Math.round(subW * 100) / 100;
        const h = Math.round(capsuleH * 100) / 100;

        const slots: Array<{ val: number; hex: string; slotIdx: number }> = [
          { val: rVal, hex: rHex, slotIdx: 0 },
          { val: gVal, hex: gHex, slotIdx: 1 },
          { val: bVal, hex: bHex, slotIdx: 2 },
        ];
        for (let s = 0; s < 3; s++) {
          if (slots[s].val <= 6) continue;
          primitives.push({
            type: 'rect',
            x: Math.round((c.x + stripeGap * 0.5 + (subW + stripeGap) * slots[s].slotIdx) * 100) / 100,
            y: Math.round(clamp(baseY, c.y, c.y + c.height - capsuleH) * 100) / 100,
            width: w,
            height: h,
            rx,
            fill: slots[s].hex,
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
      backgroundColor: maskBgHex,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
