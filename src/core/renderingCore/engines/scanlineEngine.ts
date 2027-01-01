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
  RenderVectorOutput,
  RenderingEngine,
  ScanlineConfig,
  ScanlineTint,
  VectorPrimitive,
} from '../types';
import { extractAdaptiveCellRects, extractPatternCells } from './patternHelpers';

const CRT_TINT_RGB: Record<Exclude<ScanlineTint, 'color-core'>, RgbTuple> = {
  'green-p31': [64, 255, 118],
  'amber-p3': [255, 178, 36],
  'ice-blue': [108, 212, 255],
};

export const scanlineEngine: RenderingEngine<'scanline'> = {
  id: 'scanline',
  name: 'Scanline Bitmap',
  shortName: 'Scanline',
  family: 'display',
  familyLabel: 'Display Simulation',
  description:
    'Horizontal CRT raster monitor simulation where local luminance modulates scanline beam thickness, inter-line gaps, and phosphor bloom.',

  createDefaultConfig(): ScanlineConfig {
    return {
      density: 0.7,
      beamModulation: 65,
      glow: 45,
      tint: 'color-core',
      contrast: 10,
    };
  },

  validateConfig(config: ScanlineConfig): ScanlineConfig {
    const validTints: ScanlineTint[] = ['color-core', 'green-p31', 'amber-p3', 'ice-blue'];
    return {
      density: clamp(config.density, 0.3, 0.95),
      beamModulation: clamp(Math.round(config.beamModulation), 0, 100),
      glow: clamp(Math.round(config.glow), 0, 100),
      tint: validTints.includes(config.tint) ? config.tint : 'color-core',
      contrast: clamp(Math.round(config.contrast), -100, 100),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: ScanlineConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);

    const monoDark = hexToRgb(colorConfig.monochrome.darkColor);
    const monoLight = hexToRgb(colorConfig.monochrome.lightColor);
    const matcher =
      colorConfig.mode === 'palette'
        ? createPaletteMatcher(
            resolveActivePaletteHex(colorConfig).map(hexToRgb),
            colorConfig.distanceMetric
          )
        : null;

    const crtBgHex =
      cfg.tint === 'green-p31'
        ? '#030a05'
        : cfg.tint === 'amber-p3'
          ? '#0b0702'
          : cfg.tint === 'ice-blue'
            ? '#040810'
            : '#050609';

    const cells = extractPatternCells(structure);
    const glowBars: VectorPrimitive[] = [];
    const beamBars: VectorPrimitive[] = [];

    const mod = cfg.beamModulation / 100;
    const glowFactor = cfg.glow / 100;

    // Reference raster line pitch on Adaptive Grid keeps CRT horizontal scanlines authentic across large cells
    const adaptivePitch =
      structure.kind === 'adaptive'
        ? Math.max(4, Math.round(structure.sourceHeight / 120))
        : 0;

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.a < 10) continue;

      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const rAdj = adjustChannelTone(sr, 0, cfg.contrast);
      const gAdj = adjustChannelTone(sg, 0, cfg.contrast);
      const bAdj = adjustChannelTone(sb, 0, cfg.contrast);
      const lumNorm = rgbLuminance255(rAdj, gAdj, bAdj) / 255;

      if (lumNorm < 0.03) continue;

      let beamHex: string;
      if (cfg.tint !== 'color-core' && !colorConfig.paletteLocked) {
        const tintRgb = CRT_TINT_RGB[cfg.tint];
        // Slight phosphor white core lift at peak luminance
        const lift = Math.max(0, (lumNorm - 0.78) / 0.22) * 0.45;
        beamHex = rgbToHex(
          Math.round(clamp(tintRgb[0] * lumNorm + 255 * lift, 0, 255)),
          Math.round(clamp(tintRgb[1] * lumNorm + 255 * lift, 0, 255)),
          Math.round(clamp(tintRgb[2] * lumNorm + 255 * lift, 0, 255))
        );
      } else if (colorConfig.mode === 'monochrome') {
        beamHex = rgbToHex(
          Math.round(monoDark[0] + (monoLight[0] - monoDark[0]) * lumNorm),
          Math.round(monoDark[1] + (monoLight[1] - monoDark[1]) * lumNorm),
          Math.round(monoDark[2] + (monoLight[2] - monoDark[2]) * lumNorm)
        );
      } else if (colorConfig.mode === 'palette' && matcher) {
        const [mr, mg, mb] = matcher.match(rAdj, gAdj, bAdj);
        beamHex = rgbToHex(mr, mg, mb);
      } else {
        beamHex = rgbToHex(rAdj, gAdj, bAdj);
      }

      const linesInCell =
        structure.kind === 'adaptive' ? Math.max(1, Math.round(c.height / adaptivePitch)) : 1;
      const linePitch = c.height / linesInCell;
      const thicknessFactor = 1 - mod + mod * (0.18 + 0.82 * lumNorm);
      const beamH = Math.max(0.55, linePitch * cfg.density * thicknessFactor);
      const x = Math.round(c.x * 100) / 100;
      const w = Math.round(c.width * 100) / 100;

      for (let lineIdx = 0; lineIdx < linesInCell; lineIdx++) {
        const cy = c.y + (lineIdx + 0.5) * linePitch;
        const y = Math.round((cy - beamH * 0.5) * 100) / 100;
        const h = Math.round(beamH * 100) / 100;

        if (glowFactor > 0.05 && lumNorm > 0.16) {
          const bloomH = Math.min(linePitch * 1.15, beamH * (1.28 + glowFactor * 0.55));
          glowBars.push({
            type: 'rect',
            x: Math.round((c.x - 0.5) * 100) / 100,
            y: Math.round((cy - bloomH * 0.5) * 100) / 100,
            width: Math.round((c.width + 1) * 100) / 100,
            height: Math.round(bloomH * 100) / 100,
            fill: beamHex,
            opacity: Math.round(glowFactor * 0.25 * lumNorm * 100) / 100,
          });
        }

        beamBars.push({
          type: 'rect',
          x,
          y,
          width: w,
          height: h,
          fill: beamHex,
        });
      }
    }

    const primitives: VectorPrimitive[] = [...glowBars, ...beamBars];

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
      backgroundColor: crtBgHex,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
