import {
  adjustChannelTone,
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
  LedMatrixConfig,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import { extractAdaptiveCellRects, extractPatternCells } from './patternHelpers';

function blendRgb(a: RgbTuple, b: RgbTuple, t: number): string {
  const k = clamp(t, 0, 1);
  return rgbToHex(
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k)
  );
}

export const ledMatrixEngine: RenderingEngine<'led-matrix'> = {
  id: 'led-matrix',
  name: 'LED Matrix',
  shortName: 'LED Matrix',
  family: 'display',
  familyLabel: 'Display Simulation',
  description:
    'Dark-housing LED display panel rendering recessed circular or rounded-square diodes with bezel pitch and phosphor glow falloff.',

  createDefaultConfig(): LedMatrixConfig {
    return {
      gap: 0.24,
      shape: 'circle',
      glow: 55,
      panelBrightness: 6,
      contrast: 12,
    };
  },

  validateConfig(config: LedMatrixConfig): LedMatrixConfig {
    return {
      gap: clamp(config.gap, 0.08, 0.55),
      shape: config.shape === 'rounded-square' ? 'rounded-square' : 'circle',
      glow: clamp(Math.round(config.glow), 0, 100),
      panelBrightness: clamp(Math.round(config.panelBrightness), 0, 25),
      contrast: clamp(Math.round(config.contrast), -100, 100),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: LedMatrixConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);

    // Physical dark LED panel bezel tone
    const pVal = Math.round(cfg.panelBrightness * 1.45);
    const panelBgHex = rgbToHex(pVal, Math.min(255, pVal + 1), Math.min(255, pVal + 4));
    const socketHex = rgbToHex(
      Math.min(255, pVal + 9),
      Math.min(255, pVal + 11),
      Math.min(255, pVal + 16)
    );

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
    const glowPrimitives: VectorPrimitive[] = [];
    const bodyPrimitives: VectorPrimitive[] = [];
    const corePrimitives: VectorPrimitive[] = [];
    const glowFactor = cfg.glow / 100;

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const rAdj = adjustChannelTone(sr, 0, cfg.contrast);
      const gAdj = adjustChannelTone(sg, 0, cfg.contrast);
      const bAdj = adjustChannelTone(sb, 0, cfg.contrast);

      let diodeRgb: RgbTuple;
      if (colorConfig.mode === 'monochrome') {
        const t = rgbLuminance255(rAdj, gAdj, bAdj) / 255;
        diodeRgb = [
          Math.round(monoDark[0] + (monoLight[0] - monoDark[0]) * t),
          Math.round(monoDark[1] + (monoLight[1] - monoDark[1]) * t),
          Math.round(monoDark[2] + (monoLight[2] - monoDark[2]) * t),
        ];
      } else if (colorConfig.mode === 'palette' && matcher) {
        diodeRgb = matcher.match(rAdj, gAdj, bAdj);
      } else {
        diodeRgb = [rAdj, gAdj, bAdj];
      }

      const lumNorm = rgbLuminance255(diodeRgb[0], diodeRgb[1], diodeRgb[2]) / 255;
      const fillHex = lumNorm < 0.05 ? socketHex : rgbToHex(diodeRgb[0], diodeRgb[1], diodeRgb[2]);

      const padX = c.width * cfg.gap * 0.5;
      const padY = c.height * cfg.gap * 0.5;
      const diodeW = Math.max(0.8, c.width - padX * 2);
      const diodeH = Math.max(0.8, c.height - padY * 2);

      if (cfg.shape === 'circle') {
        const radius = Math.max(0.5, Math.min(diodeW, diodeH) * 0.5);
        const cx = Math.round(c.cx * 100) / 100;
        const cy = Math.round(c.cy * 100) / 100;

        if (glowFactor > 0.04 && lumNorm > 0.14) {
          const bloomR = Math.round(radius * (1.12 + glowFactor * 0.45) * 100) / 100;
          glowPrimitives.push({
            type: 'circle',
            cx,
            cy,
            r: bloomR,
            fill: fillHex,
            opacity: Math.round(glowFactor * 0.30 * lumNorm * 100) / 100,
          });
        }

        bodyPrimitives.push({
          type: 'circle',
          cx,
          cy,
          r: Math.round(radius * 100) / 100,
          fill: fillHex,
        });

        if (lumNorm > 0.35 && radius >= 1.6) {
          const coreHex = blendRgb(diodeRgb, [255, 255, 255], 0.55);
          corePrimitives.push({
            type: 'circle',
            cx: Math.round((cx - radius * 0.14) * 100) / 100,
            cy: Math.round((cy - radius * 0.14) * 100) / 100,
            r: Math.round(radius * 0.34 * 100) / 100,
            fill: coreHex,
            opacity: Math.round((0.18 + lumNorm * 0.28) * 100) / 100,
          });
        }
      } else {
        const rx = Math.round(Math.min(diodeW, diodeH) * 0.28 * 100) / 100;
        const x = Math.round((c.cx - diodeW * 0.5) * 100) / 100;
        const y = Math.round((c.cy - diodeH * 0.5) * 100) / 100;
        const w = Math.round(diodeW * 100) / 100;
        const h = Math.round(diodeH * 100) / 100;

        if (glowFactor > 0.04 && lumNorm > 0.14) {
          const expand = Math.min(diodeW, diodeH) * (0.08 + glowFactor * 0.22);
          glowPrimitives.push({
            type: 'rect',
            x: Math.round((x - expand) * 100) / 100,
            y: Math.round((y - expand) * 100) / 100,
            width: Math.round((w + expand * 2) * 100) / 100,
            height: Math.round((h + expand * 2) * 100) / 100,
            rx: Math.round((rx + expand * 0.5) * 100) / 100,
            fill: fillHex,
            opacity: Math.round(glowFactor * 0.28 * lumNorm * 100) / 100,
          });
        }

        bodyPrimitives.push({
          type: 'rect',
          x,
          y,
          width: w,
          height: h,
          rx,
          fill: fillHex,
        });

        if (lumNorm > 0.35 && Math.min(w, h) >= 3.0) {
          const coreHex = blendRgb(diodeRgb, [255, 255, 255], 0.48);
          const cw = Math.round(w * 0.44 * 100) / 100;
          const ch = Math.round(h * 0.44 * 100) / 100;
          corePrimitives.push({
            type: 'rect',
            x: Math.round((c.cx - cw * 0.5) * 100) / 100,
            y: Math.round((c.cy - ch * 0.5) * 100) / 100,
            width: cw,
            height: ch,
            rx: Math.round(Math.min(cw, ch) * 0.3 * 100) / 100,
            fill: coreHex,
            opacity: Math.round((0.16 + lumNorm * 0.24) * 100) / 100,
          });
        }
      }
    }

    // Layered draw order: outer glow -> diode bodies -> hot specular cores
    const primitives: VectorPrimitive[] = [...glowPrimitives, ...bodyPrimitives, ...corePrimitives];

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
      backgroundColor: panelBgHex,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
